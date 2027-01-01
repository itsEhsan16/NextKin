import { TAXONOMY } from '@nextkin/engines/datasets/taxonomy';
import { resolveSkill } from '@nextkin/engines/normalizer';
import { CURRENT_RUBRIC_ID } from '@nextkin/engines/provenance';
import { INSIGHTS_RANGE_DAYS, type CareerInsights, type InsightsRange } from '@nextkin/shared/models/insights';
import { sql } from 'kysely';

import type { Database, Identity } from '../db/database';

/**
 * The Insights page (audit C2, M1; toreview §324): counts of what the account did, nothing guessed.
 *
 * A window is the last N times 24 hours, so its points need no time zone. An application's place is
 * where it stands now: no history of its moves is kept.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const TOP = 5;
/** Far above what one person reads in 90 days; it bounds the work, not the answer. */
const MAX_JOBS = 1000;

const STAGE: Record<string, keyof CareerInsights['stages']> = {
  applied: 'waiting',
  viewed: 'inReview',
  in_review: 'inReview',
  interview: 'interview',
  offer: 'offer',
  not_selected: 'closed',
  withdrawn: 'closed',
};

const textList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.trim() !== '') : []);

/** The jobs whose reading is under each skill, most asked for first; two spellings are one skill. */
function askedSkills(jobs: readonly { required: unknown; preferred: unknown }[], profileSkills: readonly string[]): { skills: CareerInsights['skills']; skillJobs: number } {
  const mine = new Set(profileSkills.map((name) => resolveSkill(TAXONOMY, name).id));
  const found = new Map<string, { label: string; jobs: number }>();
  let skillJobs = 0;
  for (const job of jobs) {
    const names = new Map([...textList(job.required), ...textList(job.preferred)].map((name) => resolveSkill(TAXONOMY, name)).map((ref) => [ref.id, ref.name]));
    if (names.size > 0) skillJobs += 1;
    for (const [id, name] of names) {
      const entry = found.get(id);
      if (entry) entry.jobs += 1;
      else found.set(id, { label: name.slice(0, 200), jobs: 1 });
    }
  }
  const skills = [...found]
    .sort(([, a], [, b]) => b.jobs - a.jobs || a.label.localeCompare(b.label))
    .slice(0, TOP)
    .map(([id, entry]) => ({ ...entry, onProfile: mine.has(id) }));
  return { skills, skillJobs };
}

/** Titles as applied to, grouped whatever their capitals; the newest spelling is shown. */
function appliedRoles(titles: readonly string[]): CareerInsights['roles'] {
  const roles = new Map<string, { label: string; applications: number }>();
  for (const title of titles) {
    const label = title.trim().replace(/\s+/g, ' ').slice(0, 300);
    if (!label) continue;
    const entry = roles.get(label.toLowerCase());
    if (entry) entry.applications += 1;
    else roles.set(label.toLowerCase(), { label, applications: 1 });
  }
  return [...roles.values()].sort((a, b) => b.applications - a.applications || a.label.localeCompare(b.label)).slice(0, TOP);
}

export async function getInsights(db: Database, identity: Identity, range: InsightsRange, now: Date = new Date()): Promise<CareerInsights> {
  const days = INSIGHTS_RANGE_DAYS[range];
  const from = new Date(now.getTime() - days * DAY_MS);
  const before = new Date(from.getTime() - days * DAY_MS);
  const { userId } = identity;

  return db.withUser(identity, async (tx) => {
    // One listing opened twice, or one description pasted twice, is one job.
    const job = sql`coalesce(job_id::text, jobs_cache_id::text, content_hash, id::text)`;
    const readJobs = tx.selectFrom('job_descriptions').where('user_id', '=', userId).where('status', '=', 'ready');
    const [jobs, earlierJobs, applications, earlierApplications, interviews, score, profileSkills, roleSkills] = await Promise.all([
      readJobs
        .distinctOn(job)
        .select([sql<unknown>`extracted->'requiredSkills'`.as('required'), sql<unknown>`extracted->'preferredSkills'`.as('preferred')])
        .where('created_at', '>', from)
        .where('created_at', '<=', now)
        .orderBy(job)
        .orderBy('created_at', 'desc')
        .limit(MAX_JOBS)
        .execute(),
      readJobs.select(sql<string>`count(distinct ${job})`.as('n')).where('created_at', '>', before).where('created_at', '<=', from).executeTakeFirstOrThrow(),
      tx
        .selectFrom('applications')
        .select(['applied_at', 'status', sql<string | null>`job->>'title'`.as('title')])
        .where('user_id', '=', userId)
        .where('applied_at', '>', from)
        .where('applied_at', '<=', now)
        .orderBy('applied_at', 'desc')
        .execute(),
      tx.selectFrom('applications').select(sql<string>`count(*)`.as('n')).where('user_id', '=', userId).where('applied_at', '>', before).where('applied_at', '<=', from).executeTakeFirstOrThrow(),
      tx.selectFrom('applications').select(sql<string>`count(*)`.as('n')).where('user_id', '=', userId).where('applied_at', 'is not', null).where('status', '=', 'interview').executeTakeFirstOrThrow(),
      // Each resume's latest score, by the method in use now, as the profile's own average does.
      tx
        .selectFrom(
          tx
            .selectFrom('resumes as r')
            .innerJoin('resume_versions as v', (join) => join.onRef('v.resume_id', '=', 'r.id').onRef('v.user_id', '=', 'r.user_id'))
            .innerJoin('ats_reports as a', (join) => join.onRef('a.resume_version_id', '=', 'v.id').onRef('a.user_id', '=', 'v.user_id'))
            .distinctOn('r.id')
            .select(['r.id', 'a.total_bps'])
            .where('r.user_id', '=', userId)
            .where('r.trashed_at', 'is', null)
            .where('a.has_jd', '=', true)
            .where('a.total_bps', 'is not', null)
            .where(sql<string>`a.basis->'report'->'provenance'->>'rubric'`, '=', CURRENT_RUBRIC_ID)
            .where('a.created_at', '>', from)
            .where('a.created_at', '<=', now)
            .orderBy('r.id')
            .orderBy('a.created_at', 'desc')
            .as('latest'),
        )
        .select([sql<string | null>`avg(latest.total_bps)`.as('avg'), sql<string>`count(*)`.as('n')])
        .executeTakeFirstOrThrow(),
      tx.selectFrom('profile_skills').select('raw_name').where('user_id', '=', userId).execute(),
      tx.selectFrom('experience_skills').select('raw_name').where('user_id', '=', userId).execute(),
    ]);

    const stages: CareerInsights['stages'] = { waiting: 0, inReview: 0, interview: 0, offer: 0, closed: 0 };
    for (const { status } of applications) stages[STAGE[status] ?? 'waiting'] += 1;

    const sentAt = applications.map((a) => new Date(a.applied_at!).getTime());
    const progress = Array.from({ length: days }, (_, index) => {
      const by = now.getTime() - (days - 1 - index) * DAY_MS;
      return { date: new Date(by).toISOString(), total: sentAt.filter((at) => at <= by).length };
    });

    return {
      range,
      jobsAnalyzed: { value: jobs.length, previous: Number(earlierJobs.n) },
      applicationsSent: { value: applications.length, previous: Number(earlierApplications.n) },
      interviewsNow: Number(interviews.n),
      atsScore: { average: score.avg === null ? null : Math.round(Number(score.avg) / 100), basedOn: Number(score.n) },
      progress,
      stages,
      ...askedSkills(jobs, [...profileSkills, ...roleSkills].map((s) => s.raw_name)),
      roles: appliedRoles(applications.map((a) => a.title ?? '')),
    };
  });
}
