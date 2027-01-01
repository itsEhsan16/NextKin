import { JOB_COMPARATORS, JOBS_PAGE_SIZE, matchesFilters, SAVED_JOB_COMPARATORS, similarJobs } from '@nextkin/shared/jobs/filters';
import type { JdDraft } from '@nextkin/shared/models/jd';
import type { Job, JobFilters, JobSort, SavedJobsSort } from '@nextkin/shared/models/job';
import { splitPicks, type HiddenPicks } from '@nextkin/shared/models/jobFit';
import { jobSchema } from '@nextkin/shared/schemas/job';
import type { Page } from '@nextkin/shared/repos/types';
import { sql } from 'kysely';

import type { Database, Identity, Tx } from '../db/database';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { AppError, errors } from '../http/errors';
import { mergedListings, type AggregateDeps, type CachedListing } from '../jobs/aggregate';
import { applyUrlHashOf } from '../jobs/ids';
import { matchCategories, type Category } from '../jobs/boards/rules';
import { boardJobsAt, boardSearchReady, countBoardJobs, searchBoardJobs, type BoardSearch } from '../jobs/boards/search';
import { enabledCategories } from '../jobs/boards/settings';
import { capPerCompany, categoriesFor, dedupeBy } from '../jobs/matching/candidates';
import { boardListingById, storedBoardMatches } from '../jobs/matching/serve';
import { matchContext, scoreMatch, type JobMatch } from '../jobs/matchScore';
import { snapshotOf, toClientJob, type UserDecoration } from '../jobs/toJob';
import { normalizedJobSchema, type NormalizedJob } from '../jobs/types';
import { loadFacts } from '../pipeline/facts';
import { COLUMNS, toDraft, type Row } from './jdDraft';
import { planOf } from './plan';
import { jobPreferences } from './profileRead';

/**
 * Jobs for the apps (ImBackendImplementationPlan P11-03…P11-05; V2 §7.13). Search, counts and
 * picks read the merged provider result; every listing is decorated per user (saved state, match)
 * on the way out. Saved jobs are the user's own rows: idempotent, capped at 10 open listings on
 * Free (an 11th answers PLAN_LOCKED), and a listing its source has closed is flagged, never deleted.
 */

/** What a job with no company in its text is called. */
export const UNNAMED_COMPANY = 'Company not named';

export interface JobsDeps {
  db: Database;
  aggregate: AggregateDeps;
  cursorSecret: string;
}

interface Listed {
  normalized: NormalizedJob;
  rank: number;
}

const toListed = (l: CachedListing): Listed => ({ normalized: l.normalized, rank: l.rank });
const isOpen = (n: NormalizedJob, now: number) => !n.closingAt || new Date(n.closingAt).getTime() >= now;

/** Saved state and match for a set of listings, in one transaction as the user. */
async function decorate(tx: Tx, userId: string, listed: Listed[], extra: Pick<UserDecoration, 'isPick' | 'isTodaysPick'> = {}): Promise<{ job: Job; match: JobMatch | null }[]> {
  const ctx = await matchContext(tx, userId);
  const hashes = listed.map((l) => l.normalized.applyUrlHash);
  const saved = hashes.length
    ? await tx.selectFrom('saved_jobs').select(['apply_url_hash', 'saved_at', 'expired_at']).where('user_id', '=', userId).where('apply_url_hash', 'in', hashes).execute()
    : [];
  const savedBy = new Map(saved.map((s) => [s.apply_url_hash, s]));
  return listed.map((l) => {
    const s = savedBy.get(l.normalized.applyUrlHash);
    const match = scoreMatch(l.normalized, ctx);
    return { job: toClientJob(l.normalized, l.rank, { ...(s ? { saved: { savedAt: s.saved_at, unavailable: s.expired_at !== null } } : {}), match, ...extra }), match };
  });
}

const offsetOf = (cursor: string | undefined, secret: string) => (cursor ? Math.max(0, Number(decodeCursor(cursor, secret).k) || 0) : 0);

interface Wanted {
  slugs: ReadonlySet<string>;
  categories: readonly Category[];
}

/**
 * The job categories a person wants (toreview §294): the same reading the matching run uses, their
 * wanted roles, else their latest role. Null when there is nothing to go on, and nothing is narrowed.
 */
async function wantedOf(tx: Tx, userId: string): Promise<Wanted | null> {
  const [snapshot, profile, categories] = await Promise.all([
    loadFacts(tx, userId),
    tx.selectFrom('profiles').select('preferences').where('user_id', '=', userId).executeTakeFirst(),
    enabledCategories(tx),
  ]);
  const slugs = categoriesFor(jobPreferences(profile?.preferences).desiredRoles, snapshot.facts, categories);
  return slugs.length ? { slugs: new Set(slugs), categories } : null;
}

/**
 * Only the listings in the wanted categories. A board job keeps the categories it was filed under
 * (its title rules and the AI sort); any other listing is read by the same title rules.
 */
async function inWanted(tx: Tx, listed: readonly Listed[], wanted: Wanted | null): Promise<Listed[]> {
  if (!wanted || listed.length === 0) return [...listed];
  const hashes = [...new Set(listed.map((l) => l.normalized.applyUrlHash))];
  const filed = await tx.selectFrom('board_jobs').select(['apply_url_hash', 'categories']).where('apply_url_hash', 'in', hashes).execute();
  const byHash = new Map(filed.map((row) => [row.apply_url_hash, row.categories]));
  return listed.filter((l) => {
    const slugs = byHash.get(l.normalized.applyUrlHash) ?? matchCategories({ title: l.normalized.title, description: l.normalized.description }, wanted.categories);
    return slugs.some((slug) => wanted.slugs.has(slug));
  });
}

/**
 * The jobs in a person's roles: their stored board matches (toreview §290), which cover every open
 * board job in their categories, best first, then the live result narrowed to the same categories,
 * one copy of each job.
 */
async function rolePool(tx: Tx, userId: string, live: readonly Listed[], stored: number, since?: Date): Promise<Listed[]> {
  const narrowed = await inWanted(tx, live, await wantedOf(tx, userId));
  return dedupeBy<Listed>([await storedBoardMatches(tx, userId, stored, since), narrowed], (l) => l.normalized.applyUrlHash);
}

/** Browsing reads every stored match a person has; the matching run keeps their best 300. */
const BROWSE_POOL = 300;

/**
 * Browsing with no search words shows the roles the person wants; a search looks everywhere. The
 * live result alone was the provider's first page, the newest board jobs whatever their role, so
 * browsing came up empty when none of those was in the person's roles (toreview §296). Stored
 * matches are read by the same filters, and the list is renumbered so "Most relevant" keeps the
 * best matches first.
 */
async function scoped(tx: Tx, userId: string, filters: JobFilters, listed: Listed[]): Promise<Listed[]> {
  if (filters.query?.trim()) return listed;
  const now = Date.now();
  return (await rolePool(tx, userId, listed, BROWSE_POOL))
    .filter((l) => matchesFilters(toClientJob(l.normalized, l.rank), filters, now))
    .map((l, rank) => ({ normalized: l.normalized, rank }));
}

async function searched(deps: JobsDeps, filters: JobFilters) {
  const merged = await mergedListings(deps.aggregate, { ...(filters.query ? { query: filters.query } : {}), ...(filters.locations[0] ? { location: filters.locations[0] } : {}), page: 1 });
  const now = Date.now();
  return merged.listings.map(toListed).filter((l) => matchesFilters(toClientJob(l.normalized, l.rank), filters, now));
}

/**
 * Our own job boards are the only source: the whole store is searched in the database (audit H11).
 * With another provider on, or while the worker still reads older jobs, search merges what each
 * source returned, as below. Null: that path.
 */
async function boardSearch(deps: JobsDeps, tx: Tx, userId: string, filters: JobFilters): Promise<BoardSearch | null> {
  const { providers } = await deps.aggregate.registry.active();
  if (providers.length !== 1 || providers[0]!.provider.name !== 'boards' || !(await boardSearchReady(tx))) return null;
  const wanted = filters.query?.trim() ? null : await wantedOf(tx, userId);
  return { userId, filters, categories: wanted ? [...wanted.slugs] : null };
}

export async function searchJobs(deps: JobsDeps, identity: Identity, filters: JobFilters, sort: JobSort, cursor?: string): Promise<Page<Job>> {
  const stored = await deps.db.withUser(identity, async (tx): Promise<Page<Job> | null> => {
    const search = await boardSearch(deps, tx, identity.userId, filters);
    if (!search) return null;
    const offset = offsetOf(cursor, deps.cursorSecret);
    // One more than the page says whether another follows.
    const rows = await searchBoardJobs(tx, search, sort, offset, JOBS_PAGE_SIZE + 1);
    const page = rows.slice(0, JOBS_PAGE_SIZE).map((normalized) => ({ normalized, rank: normalized.rank }));
    const items = (await decorate(tx, identity.userId, page)).map((d) => d.job);
    return { items, ...(rows.length > JOBS_PAGE_SIZE ? { nextCursor: encodeCursor({ k: String(offset + JOBS_PAGE_SIZE), i: 'jobs' }, deps.cursorSecret) } : {}) };
  });
  if (stored) return stored;
  const found = await searched(deps, filters);
  const matching = await deps.db.withUser(identity, (tx) => scoped(tx, identity.userId, filters, found));
  matching.sort((a, b) => JOB_COMPARATORS[sort](toClientJob(a.normalized, a.rank), toClientJob(b.normalized, b.rank)));
  const offset = offsetOf(cursor, deps.cursorSecret);
  const page = matching.slice(offset, offset + JOBS_PAGE_SIZE);
  const items = (await deps.db.withUser(identity, (tx) => decorate(tx, identity.userId, page))).map((d) => d.job);
  const end = offset + page.length;
  return { items, ...(end < matching.length ? { nextCursor: encodeCursor({ k: String(end), i: 'jobs' }, deps.cursorSecret) } : {}) };
}

export async function countJobs(deps: JobsDeps, identity: Identity, filters: JobFilters): Promise<number> {
  const stored = await deps.db.withUser(identity, async (tx) => {
    const search = await boardSearch(deps, tx, identity.userId, filters);
    return search ? await countBoardJobs(tx, search) : null;
  });
  if (stored !== null) return stored;
  const found = await searched(deps, filters);
  return (await deps.db.withUser(identity, (tx) => scoped(tx, identity.userId, filters, found))).length;
}

async function openListings(deps: JobsDeps): Promise<Listed[]> {
  const now = Date.now();
  return (await mergedListings(deps.aggregate, { page: 1 })).listings.map(toListed).filter((l) => isOpen(l.normalized, now));
}

const bestFirst = (a: { job: Job; match: JobMatch | null }, b: { job: Job; match: JobMatch | null }) =>
  (b.match?.sortKey ?? -1) - (a.match?.sortKey ?? -1) || b.job.postedAt.localeCompare(a.job.postedAt);

const PICKS = 10;
/** Stored board matches read back per page view; the rest of the pool is today's provider result. */
const STORED_PICKS = 60;

/** The candidates picks choose from: the person's roles, as browsing reads them. */
const pickPool = (tx: Tx, userId: string, open: readonly Listed[], since?: Date): Promise<Listed[]> => rolePool(tx, userId, open, STORED_PICKS, since);

const byCompany = (d: { job: Job }) => d.job.company;

/** The best matches that fit, and what was passed over because a stated fact clashed. */
async function picksOf(deps: JobsDeps, identity: Identity): Promise<{ kept: Job[]; hidden: HiddenPicks }> {
  // Providers are asked before the transaction opens: no connection held across a network call.
  const open = await openListings(deps);
  return deps.db.withUser(identity, async (tx) => {
    const decorated = await decorate(tx, identity.userId, await pickPool(tx, identity.userId, open), { isPick: true });
    const ranked = capPerCompany(decorated.filter((d) => (d.match?.sortKey ?? -1) >= 0).sort(bestFirst), byCompany).map((d) => d.job);
    const profile = await tx.selectFrom('profiles').select('preferences').where('user_id', '=', identity.userId).executeTakeFirst();
    return splitPicks(ranked, jobPreferences(profile?.preferences), PICKS);
  });
}

/** Home's "Top Job Matches": the ten open listings that best match the profile and fit. */
export const listPicks = async (deps: JobsDeps, identity: Identity): Promise<Job[]> => (await picksOf(deps, identity)).kept;

export const hiddenPicks = async (deps: JobsDeps, identity: Identity): Promise<HiddenPicks> => (await picksOf(deps, identity)).hidden;

/** The Jobs tab's carousel: the best matches posted in the last two days, else the freshest. */
export async function listTodaysPicks(deps: JobsDeps, identity: Identity): Promise<Job[]> {
  const since = Date.now() - 48 * 3_600_000;
  const open = await openListings(deps);
  const decorated = await deps.db.withUser(identity, async (tx) => decorate(tx, identity.userId, await pickPool(tx, identity.userId, open, new Date(since)), { isTodaysPick: true }));
  const fresh = capPerCompany(decorated.filter((d) => new Date(d.job.postedAt).getTime() >= since).sort(bestFirst), byCompany);
  const picks = fresh.length > 0 ? fresh : [...decorated].sort((a, b) => b.job.postedAt.localeCompare(a.job.postedAt));
  return picks.slice(0, 3).map((d) => d.job);
}

/** A listing by id: the live cache first, then the user's saved copy; else gone. */
export async function findListing(tx: Tx, userId: string, id: string): Promise<{ normalized: NormalizedJob; cacheId: string | null } | null> {
  const live = await tx
    .selectFrom('jobs_cache')
    .select(['id', 'normalized'])
    .where((eb) => eb(sql`app.job_id_of(apply_url_hash)`, '=', id))
    .where('expires_at', '>', new Date())
    .executeTakeFirst();
  const parsedLive = live ? normalizedJobSchema.safeParse(live.normalized) : null;
  if (live && parsedLive?.success) return { normalized: parsedLive.data, cacheId: live.id };
  // A board job shown in someone's matches but never searched for isn't cached (toreview §290).
  const board = await boardListingById(tx, id);
  if (board) return { normalized: board, cacheId: null };
  const saved = await tx
    .selectFrom('saved_jobs')
    .select(['snapshot'])
    .where('user_id', '=', userId)
    .where((eb) => eb(sql`app.job_id_of(apply_url_hash)`, '=', id))
    .executeTakeFirst();
  const parsedSaved = saved ? normalizedJobSchema.safeParse(saved.snapshot) : null;
  return parsedSaved?.success ? { normalized: parsedSaved.data, cacheId: null } : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getJob(deps: JobsDeps, identity: Identity, id: string): Promise<Job> {
  if (!UUID.test(id)) throw errors.notFound('job');
  return deps.db.withUser(identity, async (tx) => {
    const found = await findListing(tx, identity.userId, id);
    if (found) {
      const [decorated] = await decorate(tx, identity.userId, [{ normalized: found.normalized, rank: 0 }]);
      return decorated!.job;
    }
    // A job only an application still holds: a description with no listing, or one since closed.
    const applied = await tx.selectFrom('applications').select('job').where('user_id', '=', identity.userId).where('job_id', '=', id).executeTakeFirst();
    if (!applied) throw errors.notFound('job');
    return jobSchema.parse(applied.job) as Job;
  });
}

/** "Similar jobs": same tags, another company, best match first (the mock's rule, shared). */
export async function listSimilar(deps: JobsDeps, identity: Identity, id: string, limit = 3): Promise<Job[]> {
  const target = await getJob(deps, identity, id);
  const candidates = (await mergedListings(deps.aggregate, { page: 1 })).listings.map(toListed);
  const decorated = await deps.db.withUser(identity, (tx) => decorate(tx, identity.userId, candidates));
  return similarJobs(target, decorated.map((d) => d.job), Math.min(10, Math.max(1, limit)));
}

/** Every open role at one employer, newest first: our own boards' and what the cache holds. */
export async function listByCompany(deps: JobsDeps, identity: Identity, company: string): Promise<Job[]> {
  return deps.db.withUser(identity, async (tx) => {
    const rows = await tx
      .selectFrom('jobs_cache')
      .select(['normalized'])
      .where(sql`lower(company)`, '=', company.trim().toLowerCase())
      .where('expires_at', '>', new Date())
      .limit(100)
      .execute();
    const cached = rows.map((r) => normalizedJobSchema.safeParse(r.normalized)).filter((p) => p.success).map((p) => p.data!);
    const listed = dedupeBy([await boardJobsAt(tx, company, 100), cached], (n) => n.applyUrlHash).map((normalized, rank) => ({ normalized, rank }));
    return (await decorate(tx, identity.userId, listed)).map((d) => d.job).sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  });
}

/**
 * The user's saved jobs, each from its live listing when cached, else from the copy kept at save.
 * Refresh on view: a listing past its closing date is flagged `expired_at` and stays (P11-04).
 */
export async function listSaved(deps: JobsDeps, identity: Identity, sort: SavedJobsSort = 'recent'): Promise<Job[]> {
  return deps.db.withUser(identity, async (tx) => {
    const rows = await tx.selectFrom('saved_jobs').select(['id', 'apply_url_hash', 'snapshot', 'saved_at', 'expired_at']).where('user_id', '=', identity.userId).orderBy('saved_at', 'desc').limit(500).execute();
    if (rows.length === 0) return [];
    const live = await tx.selectFrom('jobs_cache').select(['apply_url_hash', 'normalized']).where('apply_url_hash', 'in', rows.map((r) => r.apply_url_hash)).where('expires_at', '>', new Date()).execute();
    const liveBy = new Map(live.map((l) => [l.apply_url_hash, l.normalized]));
    const ctx = await matchContext(tx, identity.userId);
    const now = Date.now();
    const jobs: Job[] = [];
    for (const [index, row] of rows.entries()) {
      const parsed = normalizedJobSchema.safeParse(liveBy.get(row.apply_url_hash) ?? row.snapshot);
      if (!parsed.success) continue;
      let expired = row.expired_at !== null;
      if (!expired && !isOpen(parsed.data, now)) {
        await tx.updateTable('saved_jobs').set({ expired_at: new Date() }).where('id', '=', row.id).execute();
        expired = true;
      }
      jobs.push(toClientJob(parsed.data, index, { saved: { savedAt: row.saved_at, unavailable: expired }, match: scoreMatch(parsed.data, ctx) }));
    }
    return jobs.sort(SAVED_JOB_COMPARATORS[sort]);
  });
}

/**
 * Saves or unsaves (P11-04). Idempotent on (user, listing). Saving is serialized per user with an
 * advisory lock, so two concurrent saves at 9 cannot both pass the cap; saves already above it stay.
 */
export async function setSaved(deps: JobsDeps, identity: Identity, id: string, saved: boolean): Promise<Job> {
  if (!UUID.test(id)) throw errors.notFound('job');
  return deps.db.withUser(identity, async (tx) => {
    const found = await findListing(tx, identity.userId, id);
    if (!found) throw errors.notFound('job');
    const hash = found.normalized.applyUrlHash;
    if (saved) await keepSaved(tx, identity.userId, found.normalized, found.cacheId);
    else await tx.deleteFrom('saved_jobs').where('user_id', '=', identity.userId).where('apply_url_hash', '=', hash).execute();
    const [decorated] = await decorate(tx, identity.userId, [{ normalized: found.normalized, rank: 0 }]);
    return decorated!.job;
  });
}

/** Adds to Saved jobs, under the plan's cap. Serialized per user, so two saves at 9 can't both pass. */
async function keepSaved(tx: Tx, userId: string, listing: NormalizedJob, cacheId: string | null): Promise<void> {
  const hash = listing.applyUrlHash;
  await sql`SELECT pg_advisory_xact_lock(hashtext(${`saved_jobs:${userId}`}))`.execute(tx);
  const already = await tx.selectFrom('saved_jobs').select('id').where('user_id', '=', userId).where('apply_url_hash', '=', hash).executeTakeFirst();
  if (already) return;
  const plan = await planOf(tx, userId);
  if (plan.savedJobs !== null) {
    const open = await tx.selectFrom('saved_jobs').select((eb) => eb.fn.countAll<string>().as('n')).where('user_id', '=', userId).where('expired_at', 'is', null).executeTakeFirstOrThrow();
    if (Number(open.n) >= plan.savedJobs) throw new AppError('PLAN_LOCKED', `Free saves up to ${plan.savedJobs} jobs. Upgrade to save more.`, { reason: 'saved_jobs', limit: plan.savedJobs });
  }
  await tx
    .insertInto('saved_jobs')
    .values({ user_id: userId, apply_url_hash: hash, jobs_cache_id: cacheId, snapshot: JSON.stringify(snapshotOf(listing)) })
    .onConflict((oc) => oc.columns(['user_id', 'apply_url_hash']).doNothing())
    .execute();
}

/** A job added from a link, as a listing. What the page did not say stays empty or a plain default. */
function listingFromLink(draft: JdDraft, url: string, closesAt: string | undefined): NormalizedJob {
  const host = new URL(url).hostname.replace(/^www\./, '');
  return {
    provider: 'link',
    providerJobId: draft.id,
    applyUrl: url,
    applyUrlHash: applyUrlHashOf(url),
    title: draft.title,
    company: draft.company ?? UNNAMED_COMPANY,
    location: draft.location ?? '',
    country: 'ZZ',
    remote: draft.reading?.workArrangement ?? 'onsite',
    employmentType: draft.employmentType ?? 'full_time',
    experienceLevel: draft.experienceLevel ?? 'mid',
    postedAt: draft.createdAt,
    ...(closesAt ? { closingAt: closesAt } : {}),
    descriptionKind: 'full',
    description: draft.rawText.slice(0, 20000),
    responsibilities: draft.responsibilities.slice(0, 60),
    requirements: [...draft.requiredSkills, ...draft.preferredSkills].slice(0, 60),
    tags: draft.requiredSkills.slice(0, 60),
    requiredSkills: draft.requiredSkills.slice(0, 60),
    preferredSkills: draft.preferredSkills.slice(0, 60),
    companyProfile: { industry: draft.domain ?? '', size: '', website: new URL(url).origin },
    attribution: { label: host.slice(0, 80) },
    rank: 0,
  };
}

/** Adds the job a link was read into to Saved jobs. Idempotent, and under the same cap. */
export async function saveLinkJob(db: Database, identity: Identity, jdId: string): Promise<Job> {
  return db.withUser(identity, async (tx) => {
    const row = await tx.selectFrom('job_descriptions').select(COLUMNS).where('id', '=', jdId).executeTakeFirst();
    if (!row || row.source !== 'link' || row.status !== 'ready' || !row.source_url) throw errors.notFound('job description');
    const closesAt = (row.extracted as { closesAt?: string } | null)?.closesAt;
    const listing = listingFromLink(toDraft(row as Row), row.source_url, closesAt);
    await keepSaved(tx, identity.userId, listing, null);
    const [decorated] = await decorate(tx, identity.userId, [{ normalized: listing, rank: 0 }]);
    return decorated!.job;
  });
}

export async function setSavedNotes(deps: JobsDeps, identity: Identity, id: string, notes: string): Promise<void> {
  if (!UUID.test(id)) throw errors.notFound('job');
  const done = await deps.db.withUser(identity, (tx) =>
    tx
      .updateTable('saved_jobs')
      .set({ notes: notes.trim() || null })
      .where('user_id', '=', identity.userId)
      .where((eb) => eb(sql`app.job_id_of(apply_url_hash)`, '=', id))
      .returning('id')
      .executeTakeFirst(),
  );
  if (!done) throw errors.notFound('saved job');
}
