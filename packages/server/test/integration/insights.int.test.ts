import { randomUUID } from 'node:crypto';

import { CURRENT_RUBRIC_ID } from '@nextkin/engines/provenance';
import { careerInsightsSchema } from '@nextkin/shared/schemas/insights';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadConfig } from '../../src/config';
import { createDatabase, type Database } from '../../src/db/database';
import { getInsights } from '../../src/services/insights';
import { backendUser } from './fixtures/documents';
import { deleteUsers } from './fixtures/pipeline';

/** Insights count what the account did (audit C2): nothing sampled, nothing of anyone else's. */
const config = loadConfig();
let db: Database;
const users: string[] = [];
const as = (userId: string) => ({ userId, role: 'user' as const });
const DAY = 24 * 60 * 60 * 1000;
const now = new Date();
const ago = (days: number) => new Date(now.getTime() - days * DAY);

beforeAll(() => {
  db = createDatabase({ appUrl: config.DATABASE_URL, maintenanceUrl: config.DATABASE_MAINTENANCE_URL, poolMax: 6 });
});
afterAll(async () => {
  await deleteUsers(db, users);
  await db.destroy();
});

const apply = (userId: string, title: string, status: string, days: number) =>
  db.withUser(as(userId), (tx) => tx.insertInto('applications').values({ user_id: userId, job_id: randomUUID(), job: JSON.stringify({ title }), status, applied_at: ago(days), asks_left: 0 }).execute());

const readJob = (userId: string, requiredSkills: string[], days: number, jobId: string = randomUUID(), status = 'ready') =>
  db.withUser(as(userId), (tx) =>
    tx.insertInto('job_descriptions').values({ user_id: userId, source: 'paste', raw_text: 'text', job_id: jobId, status, extracted: JSON.stringify({ requiredSkills, preferredSkills: [] }), created_at: ago(days) }).execute(),
  );

const score = (userId: string, scores: { bps: number; days: number; rubric?: string }[], trashed = false) =>
  db.withUser(as(userId), async (tx) => {
    const resume = await tx.insertInto('resumes').values({ user_id: userId, title: 'Mine', doc_type: 'resume', source: 'uploaded', ...(trashed ? { trashed_at: now } : {}) }).returning('id').executeTakeFirstOrThrow();
    const version = await tx.insertInto('resume_versions').values({ user_id: userId, resume_id: resume.id, version_number: 1, content: '{}', created_by: 'user', content_hash: randomUUID() }).returning('id').executeTakeFirstOrThrow();
    const rubric = await tx.selectFrom('rubric_versions').select('id').limit(1).executeTakeFirstOrThrow();
    for (const s of scores) {
      await tx
        .insertInto('ats_reports')
        .values({ user_id: userId, resume_version_id: version.id, rubric_version_id: rubric.id, has_jd: true, total_bps: s.bps, jd_match_bps: s.bps, components: '{}', provenance: '{}', reason: 'content_change', basis: JSON.stringify({ report: { provenance: { rubric: s.rubric ?? CURRENT_RUBRIC_ID } } }), created_at: ago(s.days) })
        .execute();
    }
  });

describe('insights', () => {
  it('a new account has nothing but true zeros', async () => {
    const userId = await backendUser(db, users);
    const found = careerInsightsSchema.parse(await getInsights(db, as(userId), '7d', now));
    expect(found).toMatchObject({ jobsAnalyzed: { value: 0, previous: 0 }, applicationsSent: { value: 0, previous: 0 }, interviewsNow: 0, atsScore: { average: null, basedOn: 0 }, skills: [], skillJobs: 0, roles: [] });
    expect(found.progress).toHaveLength(7);
    expect(found.progress.every((p) => p.total === 0)).toBe(true);
  });

  it('counts applications by window, by day and by where they stand today', async () => {
    const userId = await backendUser(db, users);
    const other = await backendUser(db, users);
    await apply(userId, 'Backend Engineer', 'applied', 1);
    await apply(userId, 'backend  engineer', 'interview', 2.5);
    await apply(userId, 'Data Engineer', 'in_review', 5);
    await apply(userId, 'Platform Engineer', 'not_selected', 10);
    await apply(userId, 'Platform Engineer', 'interview', 200);
    await apply(other, 'Backend Engineer', 'offer', 1);

    const week = careerInsightsSchema.parse(await getInsights(db, as(userId), '7d', now));
    expect(week.applicationsSent).toEqual({ value: 3, previous: 1 });
    expect(week.stages).toEqual({ waiting: 1, inReview: 1, interview: 1, offer: 0, closed: 0 });
    // From any time, since it says where things stand now.
    expect(week.interviewsNow).toBe(2);
    expect(week.progress.map((p) => p.total)).toEqual([0, 1, 1, 1, 2, 3, 3]);
    expect(week.roles).toEqual([{ label: 'Backend Engineer', applications: 2 }, { label: 'Data Engineer', applications: 1 }]);

    const month = await getInsights(db, as(userId), '30d', now);
    expect(month.applicationsSent.value).toBe(4);
    expect(Object.values(month.stages).reduce((a, b) => a + b, 0)).toBe(4);
    expect(month.progress).toHaveLength(30);
    expect(month.progress.at(-1)!.total).toBe(4);
  });

  it('counts a job once, and names a skill once whatever its spelling', async () => {
    const userId = await backendUser(db, users);
    const same = randomUUID();
    await readJob(userId, ['PostgreSQL', 'Terraform'], 3, same);
    await readJob(userId, ['PostgreSQL', 'Terraform'], 2, same);
    await readJob(userId, ['Postgres', 'Go'], 1);
    await readJob(userId, [], 1);
    await readJob(userId, ['Rust'], 1, undefined, 'failed');
    await readJob(userId, ['Rust'], 9);

    const found = await getInsights(db, as(userId), '7d', now);
    expect(found.jobsAnalyzed).toEqual({ value: 3, previous: 1 });
    expect(found.skillJobs).toBe(2);
    expect(found.skills[0]).toEqual({ label: 'PostgreSQL', jobs: 2, onProfile: true });
    expect(found.skills).toContainEqual({ label: 'Terraform', jobs: 1, onProfile: false });
    expect(found.skills.some((s) => s.label === 'Rust')).toBe(false);
  });

  it('averages each resume’s latest score by the method in use, and no one else’s', async () => {
    const userId = await backendUser(db, users);
    const other = await backendUser(db, users);
    await score(userId, [{ bps: 4000, days: 3 }, { bps: 8000, days: 1 }, { bps: 9900, days: 0.5, rubric: 'rubric-1' }]);
    await score(userId, [{ bps: 7000, days: 2 }]);
    await score(userId, [{ bps: 1000, days: 2 }], true);
    await score(userId, [{ bps: 1000, days: 20 }]);
    await score(other, [{ bps: 1000, days: 1 }]);
    expect((await getInsights(db, as(userId), '7d', now)).atsScore).toEqual({ average: 75, basedOn: 2 });
  });
});
