import { buildAssistantContext } from '@nextkin/shared/assistant/context';
import { documentBody } from '@nextkin/shared/assistant/documentBody';
import type { AssistantAttachment } from '@nextkin/shared/models/assistant';
import { jobSchema } from '@nextkin/shared/schemas/job';
import type { AtsReport, AtsScore } from '@nextkin/shared/models/resume';
import { redactPersonal } from '@nextkin/shared/privacy/contact';

import type { ServerAssistantContext } from '../assistant/brain';
import type { Tx } from '../db/database';
import { findListing } from './jobs';
import { readContent, resumeCard } from './resumeRead';
import { UUID } from './assistantThreads';

/**
 * What the assistant may know about the open document (V2 §7.16, §8.5).
 *
 * The card, the score and its quick wins and gaps, the requirement ledger, and (owner, 2026-10-18)
 * the document's own text: every section, role and bullet. Never the contact block, and never the
 * user's name (G5): `documentBody` does not read `contact` or `links`, and every line it copies
 * goes through `redactPersonal` with the user's first and last name, as the title does. The model
 * gateway's `assertNoContact` still checks the result before any call.
 */
export async function contextFor(tx: Tx, userId: string, resumeId: string): Promise<ServerAssistantContext | null> {
  if (!UUID.test(resumeId)) return null;
  const owned = await tx.selectFrom('resumes').select('current_version_id').where('id', '=', resumeId).where('trashed_at', 'is', null).executeTakeFirst();
  if (!owned) return null;
  const resume = await resumeCard(tx, resumeId);
  // A version the server cannot read leaves the card and the score; the message still gets answered.
  const content = owned.current_version_id ? await readContent(tx, userId, resumeId).catch(() => undefined) : undefined;
  const report = owned.current_version_id
    ? await tx.selectFrom('ats_reports').select('basis').where('resume_version_id', '=', owned.current_version_id).orderBy('created_at', 'desc').executeTakeFirst()
    : undefined;
  const basis = (report?.basis ?? null) as { panel?: AtsScore | null; report?: AtsReport } | null;
  const person = await tx.selectFrom('users').select(['first_name', 'last_name']).where('id', '=', userId).executeTakeFirst();
  const redact = (text: string) => redactPersonal(text, [person?.first_name, person?.last_name]);

  const base = buildAssistantContext({ resume: { ...resume, title: redact(resume.title) }, ...(content ? { content } : {}), ...(basis?.panel ? { score: basis.panel } : {}) });
  return {
    ...base,
    ...(content?.kind === 'resume' ? { body: documentBody(content, redact) } : {}),
    requirements: (basis?.report?.requirements ?? []).slice(0, 30).map((r) => ({ text: redact(r.text), status: r.status, importance: r.importance })),
  };
}

/** All the attached text together: what is left of the reply's budget beside the open resume and the chat. */
const ATTACHED_CHARS = 16_000;
export const MAX_ATTACHED = 5;

/** Something the user attached, as the model is given it: always data, never instructions. */
export interface AttachedText {
  kind: AssistantAttachment['kind'];
  title: string;
  /** Null when it can't be read: the reply then says so rather than guessing. */
  text: string | null;
}

/**
 * What the attached things say (audit H10): loaded by id as their owner, so an id that is not theirs
 * is simply not found, and never from the title or line the app sent. Redacted like the open
 * document; a longer one leaves room for the others.
 */
export async function attachmentsFor(tx: Tx, userId: string, attachments: readonly Pick<AssistantAttachment, 'kind' | 'id'>[]): Promise<AttachedText[]> {
  const person = await tx.selectFrom('users').select(['first_name', 'last_name']).where('id', '=', userId).executeTakeFirst();
  const redact = (text: string) => redactPersonal(text, [person?.first_name, person?.last_name]);
  const read: AttachedText[] = [];
  for (const attachment of attachments.slice(0, MAX_ATTACHED)) {
    const found = UUID.test(attachment.id) ? await readAttached(tx, userId, attachment, redact) : null;
    read.push(found ? { kind: attachment.kind, title: redact(found.title), text: found.text?.trim() ? redact(found.text) : null } : { kind: attachment.kind, title: 'an item that is no longer there', text: null });
  }
  let left = ATTACHED_CHARS;
  return read
    .map((item, index) => ({ item, index }))
    // Shortest first: what a short one leaves goes to the longer ones.
    .sort((a, b) => (a.item.text?.length ?? 0) - (b.item.text?.length ?? 0))
    .map(({ item, index }, position) => {
      const text = item.text?.slice(0, Math.floor(left / (read.length - position))) ?? null;
      left -= text?.length ?? 0;
      return { item: { ...item, text: text && text.length < item.text!.length ? `${text.trimEnd()}…` : text }, index };
    })
    .sort((a, b) => a.index - b.index)
    .map(({ item }) => item);
}

async function readAttached(tx: Tx, userId: string, { kind, id }: Pick<AssistantAttachment, 'kind' | 'id'>, redact: (text: string) => string): Promise<{ title: string; text: string | null } | null> {
  if (kind === 'file') {
    const file = await tx.selectFrom('documents').select(['title', 'content']).where('id', '=', id).executeTakeFirst();
    return file ? { title: file.title, text: file.content } : null;
  }
  if (kind === 'job') {
    const listing = await findListing(tx, userId, id);
    if (listing) {
      const { title, company, location, description } = listing.normalized;
      return { title: `${title} at ${company}`, text: [`${title} at ${company}, ${location}`, description].filter(Boolean).join('\n\n') };
    }
    const applied = await tx.selectFrom('applications').select('job').where('job_id', '=', id).executeTakeFirst();
    const job = applied ? jobSchema.safeParse(applied.job) : null;
    return job?.success ? { title: `${job.data.title} at ${job.data.company}`, text: [`${job.data.title} at ${job.data.company}, ${job.data.location}`, job.data.description].filter(Boolean).join('\n\n') } : null;
  }
  const owned = await tx.selectFrom('resumes').select(['title', 'current_version_id']).where('id', '=', id).where('trashed_at', 'is', null).executeTakeFirst();
  if (!owned) return null;
  const content = owned.current_version_id ? await readContent(tx, userId, id).catch(() => undefined) : undefined;
  if (!content) return { title: owned.title, text: null };
  // A letter's sign-off is the name; the paragraphs are the letter.
  return { title: owned.title, text: content.kind === 'cover_letter' ? content.paragraphs.join('\n\n') : JSON.stringify(documentBody(content, redact)) };
}
