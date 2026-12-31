import type { JdDraft, JdDraftPatch, JdFailureReason } from '@nextkin/shared/models/jd';
import { readJdSections } from '@nextkin/shared/jobs/jdSections';
import type { JdCreate } from '@nextkin/shared/schemas/jd';
import { JD_TEXT_MAX } from '@nextkin/shared/schemas/limits';
import { sql } from 'kysely';

import type { AiGateway } from '../ai/gateway';
import { LlmError } from '../ai/types';
import type { KvCache } from '../cache/kv';
import type { Database, Identity } from '../db/database';
import { AppError, errors } from '../http/errors';
import { applyUrlHashOf, jobIdOf } from '../jobs/ids';
import { offerBoardFromLink } from '../jobs/boards/fromLink';
import { LinkError, parseLink, type LinkFailure } from '../links/address';
import { LinkReaderUnavailableError, type LinkReader, type LinkReading } from '../links/client';
import type { Logger } from '../observability/logger';
import { enqueue } from '../outbox/outbox';
import { JD_DOCUMENT_KINDS } from '../parsing/analyzer';
import { analyzeIsolated, type IsolationLimits } from '../parsing/pool';
import { UnreadableError, type Analysis } from '../parsing/types';
import { contentHash, extractJd, repairText, verify, type JdExtraction, type VerifiedJd } from '../pipeline/stages/extractJd';
import { JD_SECTIONS_TEMPLATE, structureJd } from '../pipeline/stages/jdSections';
import type { OcrPort } from '../ocr/tesseract';
import { toGrayPng } from '../ocr/png';
import type { StoragePort } from '../storage/storage';
import { findListing } from './jobs';
import { activePrompt, type PromptVersion } from './prompts';
import { hasAiConsent, requireAiConsent } from './consent';
import { chargeDaily, tryChargeDaily } from './quotas';
import { looksLikeAResume } from './resumeLike';
import { COLUMNS, findRow, toDraft, type Row } from './jdDraft';

export { toDraft } from './jdDraft';

/**
 * Job descriptions (spec §11 `/api/v1/jd`; ImBackendImplementationPlan P9-01; V2 §7.5).
 *
 * - **create** takes a paste or a scanned upload and starts the extraction as a job; the client
 *   awaits it by polling `get` until the draft is `ready` (near-synchronous, under 30 s).
 * - **update** stores the user's corrections beside the extraction; generation reads the merge, so
 *   what the user confirmed is what the run uses.
 * - **create** also takes a link. The link reader service reads the page, and this process never
 *   touches the URL (toreview §144.3). A site that refuses is taken at its word: the draft fails with
 *   a plain reason, and nothing is made up to fill the gap.
 */

export const JD_TEMPLATE = 'jd.extract';
/** The second pass that lists what the first reading missed (toreview §212). */
export const JD_RECALL_TEMPLATE = 'jd.recall';
/**
 * How a stored JD was read, in `structure_version`: null before the structured reading, 1 while a
 * re-read is queued, 2 the structured reading (§153), 3 with the second pass and code's own sweep
 * for known skills (§212). A row read an older way is read again once from the text it holds.
 */
export const JD_READING_VERSION = 3;
const QUEUED_FOR_REREAD = 1;
const MAX_TEXT = JD_TEXT_MAX;

export const JD_FAILURE = {
  unreadable: 'We couldn’t read text in this file. Paste the description instead.',
  provider: 'We couldn’t read this job description right now. Try again in a moment.',
  busy: 'Our reading service is busy right now. Wait a minute, then try again.',
  service_down: 'Reading job descriptions isn’t working on our side right now. It’s our problem to fix, not yours: try again later, or choose a saved job.',
  too_long: 'This description is too long to read in one go. Remove the company introduction and the benefits, then try again.',
  unclear: 'We couldn’t make sense of this as one job’s description. Check that it is a single job’s full description, then try again.',
  internal: 'Something went wrong on our side while reading this. Try again; if it happens again, tell us.',
} as const;

/**
 * Why a reading failed, from what the model call or our code threw (owner, 2026-11-23). Every model
 * failure used to be "Try again in a moment", which was wrong advice for most of them: a refused
 * key does not come right in a moment, and an answer that cannot be used will not either.
 */
export function readingFailureOf(error: unknown): { reason: JdFailureReason; text: string } {
  if (error instanceof LlmError) {
    switch (error.failure) {
      case 'overloaded':
      case 'timeout':
      case 'unavailable':
      case 'rate_limited':
        return { reason: 'busy', text: JD_FAILURE.busy };
      case 'bad_request':
        return { reason: 'too_long', text: JD_FAILURE.too_long };
      case 'invalid_output':
      case 'refusal':
        return { reason: 'unclear', text: JD_FAILURE.unclear };
      default:
        // auth, capped, a 402 balance, anything else the provider refuses us for.
        return { reason: 'service_down', text: JD_FAILURE.service_down };
    }
  }
  return { reason: 'internal', text: JD_FAILURE.internal };
}

const CHECK_LINK = 'We can’t read that address. Check the link, or paste the description instead.';
const SITE_REFUSED = 'This site doesn’t let us read its pages. Open the job and paste its description here.';
const NO_ANSWER = 'We couldn’t reach that page. Try again, or paste the description instead.';
const LINK_READER_DOWN = 'Reading links isn’t working on our side right now. Paste the job description instead.';
const NOT_A_JOB = 'We couldn’t find a job on that page. It may be behind a sign-in. Paste the description instead.';
/** The posting is not there to read (toreview §206). Said plainly: nothing is read in its place. */
const POSTING_GONE = 'This posting is no longer available. If you saved its description, paste it here.';
const JOB_LIST = 'This link opens a list of jobs, not one posting. The original may have closed. Open the job itself and paste its link or description.';
const SEVERAL_JOBS = 'This looks like a list of several jobs, not one posting. Paste the description of the job you want.';
const NO_JOB_HERE = 'We couldn’t find a job description in this. Paste the full description of one job.';
/** A resume given as the job (owner, 2026-12-13): said plainly, with where a resume goes instead. */
const A_RESUME = 'This looks like a resume, not a job description. Add the description of the job you’re applying for.';

/** What the candidate is told about a link we could not read. Each says what they can do next. */
export const LINK_FAILURE: Record<LinkFailure, string> = {
  invalid: CHECK_LINK,
  private: CHECK_LINK,
  robots: SITE_REFUSED,
  refused: SITE_REFUSED,
  gone: POSTING_GONE,
  unsupported: 'That link opens a file. Download it and upload it here instead.',
  too_large: NO_ANSWER,
  timeout: NO_ANSWER,
  unreachable: NO_ANSWER,
  empty: NOT_A_JOB,
  listing: JOB_LIST,
  removed: POSTING_GONE,
};

/** A stored reading that says its posting has closed, or whose closing date has since passed. */
function hasClosed(extracted: unknown, today: string): boolean {
  const x = (extracted ?? {}) as { closesAt?: string; structured?: { issues?: { kind?: string }[] } };
  return Boolean(x.structured?.issues?.some((issue) => issue.kind === 'expired')) || (typeof x.closesAt === 'string' && x.closesAt.slice(0, 10) < today);
}

/** Links one candidate may have read in an hour: the reader must not become a free fetch service. */
export const LINKS_PER_HOUR = 30;
/** A link read this recently is answered from the draft we already hold. */
const LINK_REUSE_DAYS = 7;

export async function createJd(db: Database, identity: Identity, input: JdCreate, correlationId: string | null): Promise<JdDraft> {
  if (input.source === 'job') return jdForListing(db, identity, input.jobId, input.details, correlationId);
  if (input.source === 'link') return jdFromLink(db, identity, input.url, input.details, correlationId);
  return db.withUser(identity, async (tx) => {
    // P12-12: reading a JD from text or a file is AI work. A listing is read by code without consent.
    await requireAiConsent(tx, identity.userId);
    let s3Key: string | null = null;
    if (input.source === 'file') {
      const upload = await tx.selectFrom('uploads').select(['object_key', 'status', 'purpose']).where('id', '=', input.uploadId).executeTakeFirst();
      if (!upload || upload.purpose !== 'jd') throw errors.notFound('upload');
      if (upload.status === 'infected' || upload.status === 'failed') throw new AppError('UNREADABLE_FILE', 'This file can’t be read. Paste the description instead.');
      s3Key = upload.object_key;
    }
    await chargeDaily(tx, identity.userId, 'jd_read');
    const row = await tx
      .insertInto('job_descriptions')
      .values({
        user_id: identity.userId,
        source: input.source,
        raw_text: input.source === 'paste' ? repairText(input.text).slice(0, MAX_TEXT) : '',
        s3_key: s3Key,
        upload_id: input.source === 'file' ? input.uploadId : null,
        status: 'extracting',
        edited: input.details ? JSON.stringify(input.details) : null,
      })
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    await enqueue(tx, {
      queue: 'generation-standard',
      groupId: `${identity.userId}#jd`,
      type: 'jd.extract',
      payload: { jdId: row.id, userId: identity.userId },
      correlationId,
    });
    return toDraft(row as Row);
  });
}

/** Starts reading a link. The address is checked here, so a bad one is refused before any work. */
async function jdFromLink(db: Database, identity: Identity, raw: string, details: JdDraftPatch | undefined, correlationId: string | null): Promise<JdDraft> {
  let url: URL;
  try {
    url = parseLink(raw);
  } catch (error) {
    if (error instanceof LinkError) throw new AppError('UNREADABLE_LINK', LINK_FAILURE[error.reason]);
    throw error;
  }
  const jobId = jobIdOf(applyUrlHashOf(url.href));
  // A link on a company job board adds that board to the ones we fetch; it never blocks the read.
  await offerBoardFromLink(db, url).catch(() => false);
  return db.withUser(identity, async (tx) => {
    await requireAiConsent(tx, identity.userId);
    const known = await tx
      .selectFrom('job_descriptions')
      .select(COLUMNS)
      .where('user_id', '=', identity.userId)
      .where('source', '=', 'link')
      .where('job_id', '=', jobId)
      .where('status', '=', 'ready')
      .where('created_at', '>', sql<Date>`now() - make_interval(days => ${LINK_REUSE_DAYS})`)
      .orderBy('created_at', 'desc')
      .executeTakeFirst();
    // A posting that had closed is read again: it may have been taken down since (toreview §206).
    if (known && !details && !hasClosed(known.extracted, new Date().toISOString().slice(0, 10))) return toDraft(known as Row);
    const recent = await tx
      .selectFrom('job_descriptions')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('user_id', '=', identity.userId)
      .where('source', '=', 'link')
      .where('created_at', '>', sql<Date>`now() - interval '1 hour'`)
      .executeTakeFirstOrThrow();
    if (Number(recent.n) >= LINKS_PER_HOUR) throw errors.rateLimited(3600);
    await chargeDaily(tx, identity.userId, 'jd_read');
    const row = await tx
      .insertInto('job_descriptions')
      .values({ user_id: identity.userId, source: 'link', raw_text: '', source_url: url.href, job_id: jobId, status: 'extracting', edited: details ? JSON.stringify(details) : null })
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    await enqueue(tx, { queue: 'generation-standard', groupId: `${identity.userId}#jd`, type: 'jd.extract', payload: { jdId: row.id, userId: identity.userId }, correlationId });
    return toDraft(row as Row);
  });
}

/**
 * A JD read before the structured reading (toreview §153) is read again once, in the background,
 * from the text it already holds: no page or file is fetched twice. `structure_version = 1` marks it
 * queued, so it is asked for once however often the page is opened.
 */
export const getJd = (db: Database, identity: Identity, id: string): Promise<JdDraft> =>
  db.withUser(identity, async (tx) => {
    const row = await findRow(tx, id);
    const readBefore = row.structure_version === null || (row.structure_version > QUEUED_FOR_REREAD && row.structure_version < JD_READING_VERSION);
    if (row.status === 'ready' && row.source !== 'job' && readBefore && row.raw_text.trim()) {
      const marked = await tx
        .updateTable('job_descriptions')
        .set({ structure_version: QUEUED_FOR_REREAD })
        .where('id', '=', id)
        .where((eb) => (row.structure_version === null ? eb('structure_version', 'is', null) : eb('structure_version', '=', row.structure_version)))
        .executeTakeFirst();
      if (Number(marked.numUpdatedRows) > 0) {
        await enqueue(tx, { queue: 'generation-standard', groupId: `${identity.userId}#jd`, type: 'jd.extract', payload: { jdId: id, userId: identity.userId, upgrade: true }, correlationId: null });
      }
    }
    return toDraft(row);
  });

/**
 * V2 §7.5: "extraction failures return a clear message and allow manual entry of the structured
 * fields". A JD whose reading failed becomes usable once the user has entered a title and at least
 * one skill or responsibility themselves; what they typed is then what generation reads.
 */
const enteredByHand = (e: JdDraftPatch) => Boolean(e.title?.trim()) && Boolean(e.requiredSkills?.length || e.preferredSkills?.length || e.responsibilities?.length);

export async function updateJd(db: Database, identity: Identity, id: string, patch: JdDraftPatch): Promise<JdDraft> {
  return db.withUser(identity, async (tx) => {
    const row = await findRow(tx, id);
    const edited = { ...((row.edited ?? {}) as JdDraftPatch), ...patch };
    const manual = row.status === 'failed' && enteredByHand(edited);
    const updated = await tx
      .updateTable('job_descriptions')
      .set({ edited: JSON.stringify(edited), ...(manual ? { status: 'ready', error_message: null, failure_reason: null } : {}) })
      .where('id', '=', id)
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    return toDraft(updated as Row);
  });
}

export interface JdExtractDeps {
  db: Database;
  gateway: AiGateway;
  cache: KvCache;
  log: Logger;
  /** Links (toreview §144.3): the reader service. Absent, a link fails with a plain message. */
  links?: LinkReader;
  /** File JDs (P7): read the scanned upload. Absent where only pastes are served. */
  files?: { storage: StoragePort; maxBytes: number; limits?: Partial<IsolationLimits>; ocr?: () => Promise<OcrPort> };
}

/**
 * The JD's sections by a model, only when the rules can't read them (toreview §129). Best effort:
 * a failure, or a grouping that is still weak, leaves the page to the rules' reading, and never
 * fails the extraction.
 */
async function sectionsByModel(deps: JdExtractDeps, text: string, title: string | null, message: { userId: string; correlationId: string | null }) {
  if (readJdSections(text, title ?? undefined).confidence === 'strong') return undefined;
  try {
    const prompt = await deps.db.withSystem('jd: read the sections prompt', (tx) => activePrompt(tx, JD_SECTIONS_TEMPLATE));
    const { reading, dropped, cached } = await structureJd({ gateway: deps.gateway, cache: deps.cache, prompt, text, context: { userId: message.userId, correlationId: message.correlationId, promptVersionId: prompt.id } });
    deps.log.info({ event: 'jd.sections', cached, sections: reading.sections.length, dropped, confidence: reading.confidence }, 'job description grouped into sections');
    return reading.confidence === 'strong' ? reading : undefined;
  } catch (error) {
    deps.log.warn({ event: 'jd.sections_failed', err: error instanceof Error ? error.message : String(error) }, 'job description sections left to the rules');
    return undefined;
  }
}

/** The second pass's prompt, when it is installed: a stack seeded before §212 reads without it. */
async function recallPrompt(deps: JdExtractDeps): Promise<PromptVersion | undefined> {
  try {
    return await deps.db.withSystem('jd: read the recall prompt', (tx) => activePrompt(tx, JD_RECALL_TEMPLATE));
  } catch {
    deps.log.warn({ event: 'jd.recall_skipped' }, 'no active jd.recall prompt; the job description is read in one pass');
    return undefined;
  }
}

/** A job description names some of what the job asks. A page with none of it is something else. */
const looksLikeAJob = (jd: VerifiedJd): boolean => jd.requiredSkills.length + jd.preferredSkills.length + jd.tools.length + jd.responsibilities.length >= 2;

/** Scanned pages, read by OCR (toreview §153), as the resume upload does. */
async function withOcr(deps: JdExtractDeps, analysis: Pick<Analysis, 'text' | 'images'>): Promise<string> {
  if (analysis.images.length === 0 || !deps.files?.ocr) return analysis.text;
  const ocr = await deps.files.ocr();
  const pages: string[] = [];
  for (const image of analysis.images) pages.push((await ocr.recognise(toGrayPng(image))).text);
  return [analysis.text, ...pages].filter(Boolean).join('\n\n');
}

/**
 * Reading a JD again from its stored text (toreview §153). The row stays ready and usable
 * throughout; success adds the structure, and a failure leaves the old reading as it was.
 */
async function upgradeJd(deps: JdExtractDeps, message: { jdId: string; userId: string; correlationId: string | null }, lastAttempt: boolean): Promise<'ready' | 'failed' | 'skipped'> {
  const identity: Identity = { userId: message.userId, role: 'user' };
  const found = await deps.db.withUser(identity, (tx) => tx.selectFrom('job_descriptions').select(['status', 'raw_text', 'structure_version', 'extracted']).where('id', '=', message.jdId).executeTakeFirst());
  if (!found || found.status !== 'ready' || found.structure_version !== 1 || !found.raw_text.trim()) return 'skipped';
  try {
    const prompt = await deps.db.withSystem('jd: read the extraction prompt', (tx) => activePrompt(tx, JD_TEMPLATE));
    const closesAt = (found.extracted as { closesAt?: string } | null)?.closesAt;
    const recall = await recallPrompt(deps);
    const { jd } = await extractJd({ gateway: deps.gateway, cache: deps.cache, prompt, ...(recall ? { recall } : {}), text: found.raw_text, context: { userId: message.userId, correlationId: message.correlationId, promptVersionId: prompt.id }, ...(closesAt ? { closesAt } : {}) });
    await deps.db.withUser(identity, (tx) =>
      tx.updateTable('job_descriptions').set({ extracted: JSON.stringify({ ...jd, ...(closesAt ? { closesAt } : {}) }), stats: JSON.stringify(jd.stats), structure_version: JD_READING_VERSION }).where('id', '=', message.jdId).where('structure_version', '=', 1).execute(),
    );
    deps.log.info({ event: 'jd.upgraded', kept: jd.stats.kept, dropped: jd.stats.dropped }, 'job description read again into the structure');
    return 'ready';
  } catch (error) {
    const transient = error instanceof LlmError ? error.retryable : true;
    if (transient && !lastAttempt) throw error;
    deps.log.warn({ event: 'jd.upgrade_failed', err: error instanceof Error ? error.message : String(error) }, 'job description left as it was read');
    return 'failed';
  }
}

/** The extraction job. Idempotent: a JD that is no longer extracting is left alone. */
export async function runJdExtract(deps: JdExtractDeps, message: { jdId: string; userId: string; correlationId: string | null; upgrade?: boolean }, lastAttempt: boolean): Promise<'ready' | 'failed' | 'skipped'> {
  if (message.upgrade) return upgradeJd(deps, message, lastAttempt);
  const identity: Identity = { userId: message.userId, role: 'user' };
  const found = await deps.db.withUser(identity, (tx) =>
    tx
      .selectFrom('job_descriptions as j')
      .leftJoin('uploads as u', 'u.id', 'j.upload_id')
      .select(['j.id', 'j.status', 'j.source', 'j.raw_text', 'j.source_url', 'j.job_id', 'u.bucket', 'u.object_key', 'u.status as upload_status'])
      .where('j.id', '=', message.jdId)
      .executeTakeFirst(),
  );
  if (!found || found.status !== 'extracting') return 'skipped';

  const finish = (set: Record<string, unknown>) =>
    deps.db.withUser(identity, (tx) => tx.updateTable('job_descriptions').set(set).where('id', '=', message.jdId).where('status', '=', 'extracting').execute());
  // A job-board listing (toreview §320): read as a paste is, and never left failed while the
  // listing can still be read by code.
  const isListing = found.source === 'job';
  let listing: Listing | null | undefined;
  const listingOf = async (): Promise<Listing | null> => {
    if (listing === undefined) {
      const jobId = found.job_id;
      listing = jobId ? ((await deps.db.withUser(identity, (tx) => findListing(tx, message.userId, jobId)))?.normalized ?? null) : null;
    }
    return listing;
  };
  const fail = async (text: string, reason: JdFailureReason) => {
    const n = isListing ? await listingOf().catch(() => null) : null;
    if (n) {
      await finish({ ...fallbackColumns(n), stage: null });
      deps.log.warn({ event: 'jd.listing_fallback', jdId: message.jdId, reason }, 'the listing could not be read by the model; code read it instead');
      return 'ready' as const;
    }
    await finish({ status: 'failed', error_message: text, failure_reason: reason, stage: null });
    return 'failed' as const;
  };
  const stage = (to: 'reading' | 'understanding' | 'checking') => finish({ stage: to });

  // Only a clean scan releases a file (P7-03). Still scanning: let the message come back.
  if (found.source === 'file' && found.upload_status !== 'clean') {
    if (found.upload_status === 'pending' || found.upload_status === 'scanning') {
      if (lastAttempt) return fail(JD_FAILURE.unreadable, 'unreadable');
      throw new Error('the upload is still being scanned');
    }
    return fail(JD_FAILURE.unreadable, 'unreadable');
  }

  try {
    let text = found.raw_text;
    let closesAt: string | undefined;
    let closedNote: string | undefined;
    let pageKind: LinkReading['pageKind'];
    if (found.source !== 'paste' && !isListing) await stage('reading');
    if (found.source === 'link') {
      if (!deps.links || !found.source_url) return fail(NO_ANSWER, 'unreachable');
      const reading = await deps.links.read(found.source_url);
      // The reader refuses these itself; one a release behind may still hand them over.
      if (reading.pageKind === 'listing' || reading.pageKind === 'removed') return fail(LINK_FAILURE[reading.pageKind], reading.pageKind);
      text = repairText(reading.text).slice(0, MAX_TEXT);
      closesAt = reading.closesAt;
      pageKind = reading.pageKind;
      if (reading.pageKind === 'closed_job') closedNote = reading.closedNote;
    }
    if (found.source === 'file') {
      if (!deps.files || !found.bucket || !found.object_key) return fail(JD_FAILURE.unreadable, 'unreadable');
      const bytes = await deps.files.storage.read(found.bucket, found.object_key, deps.files.maxBytes);
      const analysis = await analyzeIsolated(bytes, { allowed: JD_DOCUMENT_KINDS, limits: deps.files.limits });
      // Hidden text never reaches the model (G9): the analyzer returns visible text only.
      text = repairText(await withOcr(deps, analysis)).slice(0, MAX_TEXT);
      if (text.replace(/\s+/g, '').length < 40) return fail(JD_FAILURE.unreadable, 'unreadable');
    }
    // A resume given as the job would be read as one and tailored against itself; stop first.
    if (found.source !== 'link' && !isListing && looksLikeAResume(text)) return fail(A_RESUME, 'not_a_job');
    await stage('understanding');
    const prompt = await deps.db.withSystem('jd: read the extraction prompt', (tx) => activePrompt(tx, JD_TEMPLATE));
    const recall = await recallPrompt(deps);
    const { jd, cached, recalled, recallError } = await extractJd({ gateway: deps.gateway, cache: deps.cache, prompt, ...(recall ? { recall } : {}), text, context: { userId: message.userId, correlationId: message.correlationId, promptVersionId: prompt.id }, ...(closesAt ? { closesAt } : {}), ...(closedNote ? { closedNote } : {}) });
    // What the text is comes before what it says (toreview §206). The page's own data is believed
    // first: one JobPosting block is one job, whatever else the page lists beside it.
    const link = found.source === 'link';
    // A board listing is one job whatever the model makes of its text.
    if (!isListing && jd.page?.kind === 'several_jobs' && pageKind !== 'job' && pageKind !== 'closed_job') return fail(link ? JOB_LIST : SEVERAL_JOBS, 'listing');
    // The model is the last check: a sign-in page or a taken-down posting has text, not a job.
    if (!looksLikeAJob(jd)) {
      // A listing read to nothing falls back to the code reading (`fail` does that).
      if (isListing) return fail(NO_JOB_HERE, 'not_a_job');
      if (jd.page?.kind === 'closed') return fail(POSTING_GONE, 'removed');
      if (link) return fail(NOT_A_JOB, 'not_a_job');
      if (jd.page?.kind === 'not_a_job') return fail(NO_JOB_HERE, 'not_a_job');
    }
    await stage('checking');
    // The structure places every line, so the separate section grouping (§129) runs only for a
    // reading without one.
    const reading = jd.structured ? undefined : await sectionsByModel(deps, text, jd.title, message);
    // The board's own title, company, place and level are kept: they are data, not a reading.
    const n = isListing ? await listingOf().catch(() => null) : null;
    const listed: Partial<VerifiedJd> = isListing
      ? {
          listingReading: 'ai',
          ...(n ? { title: n.title, company: n.company, location: n.location || jd.location, experienceLevel: n.experienceLevel ?? jd.experienceLevel, employmentType: n.employmentType ?? jd.employmentType } : {}),
        }
      : {};
    await finish({
      status: 'ready',
      stage: null,
      structure_version: jd.structured ? JD_READING_VERSION : null,
      raw_text: text,
      extracted: JSON.stringify({ ...jd, ...listed, ...(reading ? { reading } : {}), ...(closesAt ? { closesAt } : {}) }),
      stats: JSON.stringify(jd.stats),
      language: jd.language === 'other' ? null : jd.language,
      content_hash: contentHash(text),
    });
    if (recallError) deps.log.warn({ event: 'jd.recall_failed', err: recallError }, 'the second pass failed; the first reading stands');
    deps.log.info({ event: 'jd.extracted', cached, kept: jd.stats.kept, dropped: jd.stats.dropped, ...(recalled !== undefined ? { recalled } : {}) }, 'job description extracted');
    return 'ready';
  } catch (error) {
    if (error instanceof UnreadableError) return fail(JD_FAILURE.unreadable, 'unreadable');
    if (error instanceof LinkError) return fail(LINK_FAILURE[error.reason] ?? NO_ANSWER, error.reason in LINK_FAILURE ? error.reason : 'unreachable');
    if (error instanceof LinkReaderUnavailableError) {
      // Our link reader is down, not the candidate's link: said as ours (toreview §260).
      if (lastAttempt) {
        deps.log.error({ event: 'jd.read_failed', jdId: message.jdId, reason: 'service_down', failure: 'link_reader' }, 'the link reader is unavailable');
        return fail(LINK_READER_DOWN, 'service_down');
      }
      throw error;
    }
    // A model error says whether another try may pass; our own bugs (a TypeError, a bad shape) will
    // not, so they fail at once instead of five redeliveries.
    const bug = error instanceof TypeError || error instanceof RangeError || (error instanceof Error && error.name === 'ZodError');
    const transient = error instanceof LlmError ? error.retryable : !bug;
    const failure = error instanceof LlmError ? error.failure : error instanceof Error ? error.name : typeof error;
    // A listing does not wait on retries: the candidate is waiting, and the code reading is usable
    // now. It is read by the model again when the draft is next asked for after an hour.
    if (transient && !lastAttempt && !isListing) {
      deps.log.warn({ event: 'jd.read_retry', jdId: message.jdId, failure }, 'job description reading failed; it will be retried');
      throw error;
    }
    const { reason, text } = readingFailureOf(error);
    const line = { event: 'jd.read_failed', jdId: message.jdId, reason, failure, errorName: error instanceof Error ? error.name : typeof error };
    if (reason === 'service_down' || reason === 'internal') deps.log.error(line, 'job description reading failed');
    else deps.log.warn(line, 'job description reading failed');
    return fail(text, reason);
  }
}

type Listing = NonNullable<Awaited<ReturnType<typeof findListing>>>['normalized'];

/**
 * A listing as the extraction would read it: each field quotes the line the stored text gives it.
 * Requirement lines that state years are experience; the rest are kept as extras, never lost.
 */
function listingReading(n: Listing): JdExtraction {
  const said = (text: string | null | undefined) => (text?.trim() ? { text: text.trim(), quote: text.trim() } : null);
  const skills = (names: readonly string[], importance: 'required' | 'preferred', line: string) =>
    names.map((name) => ({ name, quote: line, category: 'other' as const, importance }));
  const years = (line: string) => /\b\d{1,2}\s*\+?\s*(?:-|to|–)?\s*\d{0,2}\s*(?:years?|yrs?)\b|\bfreshers?\b/i.test(line);
  return {
    language: 'en',
    title: said(n.title),
    company: said(n.company),
    department: null,
    industry: null,
    employmentType: null,
    seniority: n.experienceLevel ? { value: n.experienceLevel, quote: null } : null,
    openings: null,
    referenceId: null,
    summary: null,
    locations: n.location?.trim() ? [{ text: n.location.trim(), quote: n.location.trim(), city: null, region: null, country: null }] : [],
    workModes: [],
    schedule: [],
    pay: [],
    negotiable: null,
    experience: n.requirements.filter(years).map((line) => ({ text: line, quote: line })),
    responsibilities: n.responsibilities.slice(0, 30).map((line) => ({ text: line, quote: line, group: null })),
    skills: [
      ...skills(n.requiredSkills, 'required', `Skills: ${n.requiredSkills.join(', ')}`),
      ...skills(n.preferredSkills, 'preferred', `Nice to have: ${n.preferredSkills.join(', ')}`),
    ],
    education: [],
    languages: [],
    benefits: [],
    eligibility: [],
    companyAbout: [],
    website: null,
    application: [],
    extras: [...(n.description?.trim() ? [n.description.trim()] : []), ...n.requirements.filter((l) => !years(l))].slice(0, 20).map((line) => ({ text: line.slice(0, 200), quote: line.slice(0, 400) })),
    issues: [],
  };
}

/** The listing in the structure; a listing that won't validate is shown the old way, never blocked. */
function listingStructure(rawText: string, n: Listing) {
  try {
    return verify(rawText, listingReading(n)).structured;
  } catch {
    return undefined;
  }
}

/**
 * A listing read by code alone: its own title, company, place, level, skill lists and
 * responsibilities, with no model call. The text carries a skills line, so each requirement still
 * quotes its source (P9-01). The skill lists are only what the skill taxonomy knows by name, so this
 * is the fallback (toreview §320): used without AI consent, and when the model's reading fails.
 */
export function listingFallback(n: Listing): { rawText: string; extracted: VerifiedJd } {
  const rawText = [
    `${n.title} at ${n.company}`,
    n.location,
    n.description,
    ...n.responsibilities,
    ...n.requirements,
    n.requiredSkills.length ? `Skills: ${n.requiredSkills.join(', ')}` : '',
    n.preferredSkills.length ? `Nice to have: ${n.preferredSkills.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_TEXT);
  const extracted: VerifiedJd = {
    title: n.title,
    company: n.company,
    location: n.location || null,
    experienceLevel: n.experienceLevel,
    employmentType: n.employmentType,
    domain: null,
    language: 'en',
    requiredSkills: n.requiredSkills,
    preferredSkills: n.preferredSkills,
    tools: [],
    responsibilities: n.responsibilities.slice(0, 30),
    stats: { kept: n.requiredSkills.length + n.preferredSkills.length, dropped: 0, droppedItems: [] },
    // The listing's own fields, placed in the structure by code (toreview §153): no model call.
    structured: listingStructure(rawText, n),
    listingReading: 'code',
  };
  return { rawText, extracted };
}

/** The columns a code-read listing fills, for a new row or one whose model reading failed. */
const fallbackColumns = (n: Listing) => {
  const { rawText, extracted } = listingFallback(n);
  return {
    raw_text: rawText,
    status: 'ready',
    extracted: JSON.stringify(extracted),
    stats: JSON.stringify(extracted.stats),
    content_hash: contentHash(rawText),
    language: 'en',
    structure_version: extracted.structured ? JD_READING_VERSION : null,
  };
};

/**
 * What the model reads of a listing: the posting as the board gave it. The listing's split-out
 * lines and skill lists are left out, since they repeat the description and would be counted twice.
 */
export const listingText = (n: Listing): string =>
  repairText([`${n.title} at ${n.company}`, n.location, n.description].filter(Boolean).join('\n')).slice(0, MAX_TEXT);

/** A description shorter than this (a saved job's 600-character copy, cut further) is not worth a model call. */
const MIN_LISTING_TEXT = 200;
/** A code-read draft is kept this long before the model is asked again, so an outage isn't hammered. */
const FALLBACK_REUSE_MS = 3_600_000;
/** A reading still running after this is taken as lost, and a new one is started. */
const IN_FLIGHT_MS = 120_000;

/** Whether a stored draft for a listing can be handed back as it is. */
export function listingDraftReusable(row: Pick<Row, 'status' | 'source' | 'extracted' | 'created_at'>, now: number): boolean {
  const age = now - row.created_at.getTime();
  if (row.status === 'extracting') return row.source === 'job' && age < IN_FLIGHT_MS;
  if (row.status !== 'ready') return false;
  // A link that resolved to this listing was read by the model already.
  if (row.source !== 'job') return true;
  const how = (row.extracted as { listingReading?: string } | null)?.listingReading;
  // A draft with no mark was read by code before §320: it is read again, once.
  return how === 'ai' || (how === 'code' && age < FALLBACK_REUSE_MS);
}

/**
 * A JD read from a listing on NextKin (P11; `jd.forJob`, `extract({source: 'job'})`). The posting is
 * read by the model, as a pasted description is, so it asks for the same keywords (toreview §320);
 * the draft comes back `extracting` and the client awaits it. Without AI consent, with too little
 * text, or past the day's readings, code reads it at once (`listingFallback`). One draft per user and listing is reused,
 * so the comparison and the run that follows read the same JD.
 */
export async function jdForListing(db: Database, identity: Identity, jobId: string, details?: JdDraftPatch, correlationId: string | null = null): Promise<JdDraft> {
  return db.withUser(identity, async (tx) => {
    if (!details) {
      const recent = await tx
        .selectFrom('job_descriptions')
        .select(COLUMNS)
        .where('user_id', '=', identity.userId)
        .where('job_id', '=', jobId)
        .where('status', 'in', ['ready', 'extracting'])
        .orderBy('created_at', 'desc')
        .limit(5)
        .execute();
      const now = Date.now();
      const known = (recent as Row[]).find((row) => listingDraftReusable(row, now));
      if (known) return toDraft(known);
    }
    const found = await findListing(tx, identity.userId, jobId);
    if (!found) throw errors.notFound('job');
    const n = found.normalized;
    const shared = { user_id: identity.userId, source: 'job', edited: details ? JSON.stringify(details) : null, job_id: jobId, jobs_cache_id: found.cacheId };
    const text = listingText(n);
    if ((n.description ?? '').trim().length < MIN_LISTING_TEXT || !(await hasAiConsent(tx, identity.userId)) || !(await tryChargeDaily(tx, identity.userId, 'jd_read'))) {
      const row = await tx
        .insertInto('job_descriptions')
        .values({ ...shared, ...fallbackColumns(n) })
        .returning(COLUMNS)
        .executeTakeFirstOrThrow();
      return toDraft(row as Row);
    }
    const row = await tx
      .insertInto('job_descriptions')
      .values({ ...shared, raw_text: text, status: 'extracting' })
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    await enqueue(tx, { queue: 'generation-standard', groupId: `${identity.userId}#jd`, type: 'jd.extract', payload: { jdId: row.id, userId: identity.userId }, correlationId });
    return toDraft(row as Row);
  });
}
