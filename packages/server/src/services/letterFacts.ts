import { factsOfDocument } from '@nextkin/shared/scoring/documentFacts';
import { canonicalResumeSchema, type CanonicalResumeJson } from '@nextkin/shared/schemas/resumeContent';

import { redactContact } from '../ai/pii';
import type { Tx } from '../db/database';
import { loadFacts, type FactsSnapshot } from '../pipeline/facts';

/**
 * The facts a cover letter about a resume is checked against (owner's phone test, 2026-12-11;
 * toreview §278). A letter cites the ids its source resume cites, so the snapshot must be the one
 * those ids were made from:
 * - a **tailored** resume cites its base's lines (`factsOfDocument(base)`, `upload-r0#r3`), so the
 *   letter reads the tailor run's own snapshot;
 * - an **uploaded** resume's ids are the file's (`upload-r{k}`), so the letter reads that document's
 *   own lines;
 * - anything else was built from the profile, and reads the profile, as before.
 * The claim check itself is unchanged: a paragraph still has to be backed by the lines it cites.
 */
export function letterSnapshot(args: { profile: FactsSnapshot; tailored?: FactsSnapshot | undefined; uploaded?: CanonicalResumeJson | undefined }): FactsSnapshot {
  if (args.tailored) return args.tailored;
  if (args.uploaded) return { facts: factsOfDocument(args.uploaded, { redact: redactContact }), contact: args.profile.contact };
  return args.profile;
}

const isSnapshot = (value: unknown): value is FactsSnapshot => typeof value === 'object' && value !== null && 'facts' in value && 'contact' in value;

export async function letterFacts(tx: Tx, userId: string, sourceResumeId: string): Promise<FactsSnapshot> {
  const profile = await loadFacts(tx, userId);
  // The run that made this resume (one resume, one run), when it was a tailored one.
  const made = await tx
    .selectFrom('generations')
    .select('input')
    .where('resume_id', '=', sourceResumeId)
    .where('kind', '=', 'resume')
    .orderBy('created_at', 'desc')
    .executeTakeFirst();
  const input = (made?.input ?? null) as { tailor?: unknown; snapshot?: unknown } | null;
  if (input?.tailor && isSnapshot(input.snapshot)) return letterSnapshot({ profile, tailored: input.snapshot });

  const resume = await tx
    .selectFrom('resumes as r')
    .leftJoin('resume_versions as v', 'v.id', 'r.current_version_id')
    .select(['r.source', 'v.content'])
    .where('r.id', '=', sourceResumeId)
    .executeTakeFirst();
  if (resume?.source === 'uploaded') {
    const doc = canonicalResumeSchema.safeParse(resume.content);
    if (doc.success) return letterSnapshot({ profile, uploaded: doc.data });
  }
  return profile;
}
