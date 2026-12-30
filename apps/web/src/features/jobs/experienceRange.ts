import { yearsAskedIn } from '@nextkin/shared/jobs/posting';
import { EXPERIENCE_LEVEL_LABEL, REMOTE_TYPE_LABEL, type Job } from '@nextkin/shared/models';

import { formatSalaryBand } from '@/lib/format';

/**
 * What a listing states about itself, and nothing it doesn't (toreview §314): each of these is
 * undefined when the posting is silent, and the page leaves the fact out. A level's year band
 * ("0–2 years") used to stand in for years nobody had stated.
 */

/** "3–5 years", "5+ years": the listing's own range, else what its requirements ask. */
export function experienceLabel(
  job: Pick<Job, 'experienceYears'> & Partial<Pick<Job, 'requirements'>>,
): string | undefined {
  const years = job.experienceYears;
  return years ? `${years.min}–${years.max} years` : yearsAskedIn(job.requirements ?? []);
}

export const workplaceLabel = (job: Pick<Job, 'remote' | 'workplaceUnstated'>) =>
  job.workplaceUnstated ? undefined : REMOTE_TYPE_LABEL[job.remote];

/** The pay as the posting writes it, else its figures. */
export const payLabel = (job: Pick<Job, 'payText' | 'salary'>) =>
  job.payText ?? (job.salary ? formatSalaryBand(job.salary) : undefined);

/** A board job's level comes from its title; "mid" there means the title named none. */
export const levelLabel = (job: Pick<Job, 'experienceLevel' | 'source'>) =>
  job.source === 'boards' && job.experienceLevel === 'mid'
    ? undefined
    : `${EXPERIENCE_LEVEL_LABEL[job.experienceLevel]} level`;
