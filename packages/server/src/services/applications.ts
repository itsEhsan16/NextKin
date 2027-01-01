import { createHash } from 'node:crypto';

import { FOLLOW_UP_DAYS, OPEN_APPLICATION_STATUSES } from '@nextkin/shared/models/applicationProgress';
import type { JdDraft } from '@nextkin/shared/models/jd';
import type { Application, ApplicationStatus, ApplicationWithJob, Job } from '@nextkin/shared/models/job';
import { jobSchema } from '@nextkin/shared/schemas/job';
import { sql } from 'kysely';

import type { Database, Identity, Tx } from '../db/database';
import { errors } from '../http/errors';
import { jobIdOf } from '../jobs/ids';
import { toClientJob } from '../jobs/toJob';
import { findListing, UNNAMED_COMPANY } from './jobs';
import { notify } from './notifications';

/**
 * Applications (owner, 2026-10-31; changes D-05). NextKin never submits an application, so a row
 * records what the candidate told us, and nothing an employer does ever moves it.
 *
 * "Did you apply?" is gone (owner, 2026-12-31; toreview §317): nothing asks. Rows it left as
 * 'asking' or 'declined' stay, unread, and `recordApplied` still turns one into an application.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** A daily job reminds about an interview in exactly one run: the one 12 to 36 hours before it. */
const REMINDER_FROM_HOURS = 12;
const REMINDER_TO_HOURS = 36;
const MAX_DUE_ROWS = 5000;

interface ApplicationRow {
  id: string;
  job_id: string;
  resume_id: string | null;
  status: string;
  job: unknown;
  applied_at: Date | null;
  interview_at: Date | null;
  checked_at: Date | null;
}

const ROW = ['id', 'job_id', 'resume_id', 'status', 'job', 'applied_at', 'interview_at', 'checked_at'] as const;

const toApplication = (row: ApplicationRow): Application => ({
  id: row.id,
  jobId: row.job_id,
  status: row.status as ApplicationStatus,
  appliedAt: row.applied_at!.toISOString(),
  ...(row.interview_at ? { interviewAt: row.interview_at.toISOString() } : {}),
  ...(row.checked_at ? { checkedAt: row.checked_at.toISOString() } : {}),
  ...(row.resume_id ? { resumeId: row.resume_id } : {}),
});

const storedJob = (row: Pick<ApplicationRow, 'job'>): Job => jobSchema.parse(row.job) as Job;

/** The id of a job with no listing: stable for the description it came from. */
export const jobIdOfJd = (jdId: string): string => jobIdOf(createHash('sha256').update(`jd:${jdId}`).digest('hex'));

/** A job as the apps model it, from a job description the candidate gave us. */
export function jobFromDraft(draft: JdDraft, id: string): Job {
  return {
    id,
    title: draft.title,
    company: draft.company ?? UNNAMED_COMPANY,
    companyIndustry: draft.domain ?? '',
    companySize: '',
    companyWebsite: '',
    location: draft.location ?? '',
    remote: draft.reading?.workArrangement ?? 'onsite',
    ...(draft.reading?.workArrangement ? {} : { workplaceUnstated: true }),
    employmentType: draft.employmentType ?? 'full_time',
    experienceLevel: draft.experienceLevel ?? 'mid',
    postedAt: draft.createdAt,
    source: 'manual',
    description: draft.rawText,
    responsibilities: draft.responsibilities.slice(0, 60),
    requirements: [],
    tags: [],
    isSaved: false,
    isPick: false,
    isTodaysPick: false,
    relevanceRank: 0,
  };
}

interface Target {
  jobId: string;
  job: Job;
}

/** A listing the candidate can reach, or the job an earlier ask already kept. */
async function targetOfJob(tx: Tx, userId: string, jobId: string): Promise<Target | null> {
  const found = await findListing(tx, userId, jobId);
  if (found) return { jobId, job: toClientJob(found.normalized, 0) };
  const kept = await tx.selectFrom('applications').select('job').where('user_id', '=', userId).where('job_id', '=', jobId).executeTakeFirst();
  return kept ? { jobId, job: storedJob(kept) } : null;
}

/** The Applied list, newest first. Rows the old question left behind are not applications. */
export const listApplications = (db: Database, identity: Identity): Promise<ApplicationWithJob[]> =>
  db.withUser(identity, async (tx) => {
    const rows = await tx.selectFrom('applications').select(ROW).where('user_id', '=', identity.userId).where('applied_at', 'is not', null).orderBy('applied_at', 'desc').limit(500).execute();
    if (rows.length === 0) return [];
    const saved = await tx
      .selectFrom('saved_jobs')
      .select(sql<string>`app.job_id_of(apply_url_hash)`.as('job_id'))
      .where('user_id', '=', identity.userId)
      .execute();
    const savedIds = new Set(saved.map((s) => s.job_id));
    return rows.map((row) => ({ application: toApplication(row as ApplicationRow), job: { ...storedJob(row), isSaved: savedIds.has(row.job_id) } }));
  });

/** "I applied", said directly. Idempotent: an application keeps its first date and status. */
export async function recordApplied(db: Database, identity: Identity, jobId: string): Promise<Application> {
  return db.withUser(identity, async (tx) => {
    const target = await targetOfJob(tx, identity.userId, jobId);
    if (!target) throw errors.notFound('job');
    // The job is kept as it stood, so the row outlives its listing.
    await tx
      .insertInto('applications')
      .values({ user_id: identity.userId, job_id: jobId, job: JSON.stringify(target.job), status: 'applied', applied_at: sql`now()`, asks_left: 0 })
      .onConflict((oc) => oc.columns(['user_id', 'job_id']).doNothing())
      .execute();
    await tx
      .updateTable('applications')
      .set({ status: 'applied', applied_at: sql`now()`, ask_after: null, asks_left: 0 })
      .where('user_id', '=', identity.userId)
      .where('job_id', '=', jobId)
      .where('applied_at', 'is', null)
      .execute();
    const row = await tx.selectFrom('applications').select(ROW).where('user_id', '=', identity.userId).where('job_id', '=', jobId).executeTakeFirstOrThrow();
    return toApplication(row as ApplicationRow);
  });
}

/**
 * Saying where an application stands answers any follow-up. A day only belongs to an interview, so
 * another status clears it; `interviewAt` left out keeps the day already there.
 */
export async function setStatus(db: Database, identity: Identity, id: string, status: ApplicationStatus, interviewAt?: string | null): Promise<Application> {
  return db.withUser(identity, async (tx) => {
    const day = status !== 'interview' ? { interview_at: null } : interviewAt === undefined ? {} : { interview_at: interviewAt ? new Date(interviewAt) : null };
    const row = await tx.updateTable('applications').set({ status, checked_at: sql`now()`, ...day }).where('id', '=', id).where('applied_at', 'is not', null).returning(ROW).executeTakeFirst();
    if (!row) throw errors.notFound('application');
    return toApplication(row as ApplicationRow);
  });
}

/**
 * Which resume went with it, as the candidate says (audit M6). NextKin never sends one, so nothing
 * fills this in on its own; the web suggests the resume made for that job. It is not news from the
 * employer, so it answers no follow-up.
 */
export async function setResume(db: Database, identity: Identity, id: string, resumeId: string | null): Promise<Application> {
  return db.withUser(identity, async (tx) => {
    if (resumeId) {
      const resume = await tx.selectFrom('resumes').select('id').where('id', '=', resumeId).where('doc_type', '!=', 'cover_letter').where('trashed_at', 'is', null).executeTakeFirst();
      if (!resume) throw errors.notFound('resume');
    }
    const row = await tx.updateTable('applications').set({ resume_id: resumeId }).where('id', '=', id).where('applied_at', 'is not', null).returning(ROW).executeTakeFirst();
    if (!row) throw errors.notFound('application');
    return toApplication(row as ApplicationRow);
  });
}

/** "No news yet": a follow-up answered, with the application left where it was. */
export async function checkIn(db: Database, identity: Identity, id: string): Promise<Application> {
  return db.withUser(identity, async (tx) => {
    const row = await tx.updateTable('applications').set({ checked_at: sql`now()` }).where('id', '=', id).where('applied_at', 'is not', null).returning(ROW).executeTakeFirst();
    if (!row) throw errors.notFound('application');
    return toApplication(row as ApplicationRow);
  });
}

/**
 * The follow-ups (owner, 2026-11-01): "Any news from Stripe?" at 7 and 21 days, then it stops. A
 * word from the candidate since the point passed counts as the answer, and uses that follow-up up.
 * Found as the system, filed as each owner, and safe to run twice: `follow_ups_sent` moves in the
 * same transaction as the row it files.
 */
export async function runFollowUps(db: Database, now = new Date()): Promise<number> {
  const open = await db.withSystem('applications: open ones with a follow-up due', (tx) =>
    tx
      .selectFrom('applications')
      .select(['id', 'user_id', 'job', 'applied_at', 'checked_at', 'follow_ups_sent'])
      .where('status', 'in', [...OPEN_APPLICATION_STATUSES])
      .where('follow_ups_sent', '<', FOLLOW_UP_DAYS.length)
      .where('applied_at', '<=', new Date(now.getTime() - FOLLOW_UP_DAYS[0] * DAY_MS))
      .limit(MAX_DUE_ROWS)
      .execute(),
  );
  let filed = 0;
  for (const row of open) {
    const days = FOLLOW_UP_DAYS[row.follow_ups_sent];
    if (days === undefined || !row.applied_at) continue;
    const dueAt = row.applied_at.getTime() + days * DAY_MS;
    if (dueAt > now.getTime()) continue;
    const answered = row.checked_at !== null && row.checked_at.getTime() >= dueAt;
    const job = storedJob(row);
    await db.withUser({ userId: row.user_id, role: 'user' }, async (tx) => {
      const moved = await tx.updateTable('applications').set({ follow_ups_sent: row.follow_ups_sent + 1 }).where('id', '=', row.id).where('follow_ups_sent', '=', row.follow_ups_sent).executeTakeFirst();
      if (answered || Number(moved.numUpdatedRows) === 0) return;
      await notify(tx, row.user_id, {
        category: 'applications',
        body: `**Any news from ${job.company}?**`,
        description: `You applied for ${job.title} ${days} days ago. Tell us where it stands.`,
        deepLink: `/applications/${row.id}`,
        visual: { kind: 'logo', company: job.company },
        dedupeKey: `follow-up:${row.id}:${days}`,
        pushRank: 2,
      });
      filed++;
    });
  }
  return filed;
}

/** The day before an interview the candidate has dated, once for that date. */
export async function runInterviewReminders(db: Database, now = new Date()): Promise<number> {
  const due = await db.withSystem('applications: interviews coming up', (tx) =>
    tx
      .selectFrom('applications')
      .select(['id', 'user_id', 'job', 'interview_at'])
      .where('status', '=', 'interview')
      .where('interview_at', '>', new Date(now.getTime() + REMINDER_FROM_HOURS * HOUR_MS))
      .where('interview_at', '<=', new Date(now.getTime() + REMINDER_TO_HOURS * HOUR_MS))
      .limit(MAX_DUE_ROWS)
      .execute(),
  );
  for (const row of due) {
    if (!row.interview_at) continue;
    const job = storedJob(row);
    await db.withUser({ userId: row.user_id, role: 'user' }, (tx) =>
      notify(tx, row.user_id, {
        category: 'applications',
        body: `**Your ${job.company} interview is coming up**`,
        description: `Open it to practice for ${job.title}.`,
        deepLink: `/applications/${row.id}`,
        visual: { kind: 'logo', company: job.company },
        dedupeKey: `interview:${row.id}:${row.interview_at!.toISOString()}`,
        pushRank: 0,
      }),
    );
  }
  return due.length;
}

