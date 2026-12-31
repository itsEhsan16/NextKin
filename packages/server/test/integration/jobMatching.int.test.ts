import { randomUUID } from 'node:crypto';

import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createMemoryKv } from '../../src/cache/kv';
import { loadConfig } from '../../src/config';
import { createDatabase, type Database } from '../../src/db/database';
import { createBreaker } from '../../src/jobs/breaker';
import { applyUrlHashOf, jobIdOf } from '../../src/jobs/ids';
import { MATCH_REQUIREMENTS_VERSION } from '../../src/jobs/matchScore';
import { KEEP_PER_USER } from '../../src/jobs/matching/candidates';
import { runJobMatchingDetailed } from '../../src/jobs/matching/run';
import type { ProviderRegistry } from '../../src/jobs/registry';
import * as boards from '../../src/services/admin/jobBoards';
import type { Staff } from '../../src/services/admin/permissions';
import { runMatchAlerts } from '../../src/services/jobAlerts';
import { getJob, listPicks, type JobsDeps } from '../../src/services/jobs';
import { createUser, deleteUsers, log } from './fixtures/pipeline';

/**
 * Per-user matching on Postgres (toreview §290): the run reads each board job once, scores the open
 * jobs in a user's categories against their profile and stores the best; a later run scores only
 * new jobs, a profile change rescores everything; picks, the job page and alerts read the stored
 * matches; a user sees only their own; and the rows go with the account.
 */

const config = loadConfig();
let db: Database;
const users: string[] = [];
const run = randomUUID().replace(/-/g, '').slice(0, 8);
const token = `nkttest-match-${run}`;
const meta = { ip: '127.0.0.1', requestId: 'req-job-matching-test' };
let companyId = '';
let otherCompanyId = '';
let slug = '';
let deps: JobsDeps;
const T0 = new Date();
const at = (hours: number) => new Date(T0.getTime() + hours * 3_600_000);

const DESCRIPTIONS = {
  strong: 'Requirements:\n- React\n- TypeScript\n- CSS\n- HTML\n- 3+ years building web interfaces',
  weak: 'Requirements:\n- Java\n- Spring Boot\n- Kafka\n- PostgreSQL',
  other: 'Requirements:\n- React\n- TypeScript',
};

async function addJob(id: string, title: string, description: string, categories: string[], company = companyId): Promise<{ id: string; hash: string }> {
  const applyUrl = `https://boards.greenhouse.io/${token}/jobs/${id}`;
  const hash = applyUrlHashOf(applyUrl);
  const row = await db.withSystem('test: add a board job', (tx) =>
    tx
      .insertInto('board_jobs')
      .values({ company_id: company, source_job_id: id, apply_url: applyUrl, apply_url_hash: hash, title: `${title} ${run}`, location: 'Remote', country: 'US', remote: true, description, categories })
      .returning('id')
      .executeTakeFirstOrThrow(),
  );
  return { id: row.id, hash };
}

async function candidate(skills: string[]): Promise<string> {
  const userId = await createUser(db, users);
  await db.withUser({ userId, role: 'user' }, async (tx) => {
    await tx.updateTable('profiles').set({ preferences: JSON.stringify({ desiredRoles: [`Senior Zorbl${run} Developer`] }) }).where('user_id', '=', userId).execute();
    await tx.insertInto('profile_skills').values(skills.map((raw_name, i) => ({ user_id: userId, raw_name, sort_order: i }))).execute();
    await tx.insertInto('activity').values({ user_id: userId, kind: 'test', title: 'signed in' }).execute();
  });
  return userId;
}

const matchesOf = (userId: string) =>
  db.withSystem('test: read stored matches', (tx) =>
    tx.selectFrom('user_job_matches').select(['board_job_id', 'sort_key', 'band', 'computed_at']).where('user_id', '=', userId).orderBy('sort_key', 'desc').execute(),
  );
const makeDue = (userId: string) => db.withSystem('test: make a user due', (tx) => tx.updateTable('user_match_state').set({ due_at: at(-1) }).where('user_id', '=', userId).execute());
const matchNow = (userIds: string[], now: Date) => runJobMatchingDetailed({ db, log, now, userIds, budgetMs: 120_000 });

beforeAll(async () => {
  db = createDatabase({ appUrl: config.DATABASE_URL, maintenanceUrl: config.DATABASE_MAINTENANCE_URL, readonlyUrl: config.DATABASE_READONLY_URL, poolMax: 4 });
  const staffId = randomUUID();
  await db.withUser({ userId: staffId, role: 'user' }, (tx) => tx.insertInto('users').values({ id: staffId, identity_sub: `local|staff-${staffId}`, email: `staff-${staffId.slice(0, 8)}@nkt.test`, role: 'admin' }).execute());
  users.push(staffId);
  const staff: Staff = { identity: { userId: staffId, role: 'admin' }, level: 'admin' };
  slug = (await boards.createCategory(db, staff, { label: `Zorbl ${run} Developer`, role: `Zorbl${run} Developer` }, meta)).slug;
  const ids = await db.withSystem('test: add two boards', (tx) =>
    tx
      .insertInto('job_board_companies')
      .values([
        { source: 'greenhouse', token, name: `Acme ${run}`, origin: 'seed' },
        { source: 'greenhouse', token: `${token}-b`, name: `Globex ${run}`, origin: 'seed' },
      ])
      .returning(['id', 'token'])
      .execute(),
  );
  companyId = ids.find((r) => r.token === token)!.id;
  otherCompanyId = ids.find((r) => r.token !== token)!.id;
  const kv = createMemoryKv();
  const registry: ProviderRegistry = { active: async () => ({ providers: [], version: `none-${run}` }), refresh: () => undefined };
  deps = { db, aggregate: { db, kv, registry, breaker: createBreaker(kv), log }, cursorSecret: 'test-cursor-secret-0123456789abcdef' };
});

afterAll(async () => {
  await db.withUser({ userId: randomUUID(), role: 'admin' }, async (tx) => {
    await tx.deleteFrom('job_board_companies').where('token', 'like', `${token}%`).execute();
    await tx.deleteFrom('job_categories').where('slug', '=', slug).execute();
  });
  await deleteUsers(db, users);
  await db.destroy();
});

describe('per-user matching (toreview §290)', () => {
  type Added = { id: string; hash: string };
  const jobs = {} as Record<'strong' | 'weak' | 'other' | 'elsewhere' | 'later', Added>;

  it('reads each job once and stores the best matches in the user\'s categories only', async () => {
    jobs.strong = await addJob('1', 'Zorbl Developer', DESCRIPTIONS.strong, [slug]);
    jobs.weak = await addJob('2', 'Zorbl Developer, Payments', DESCRIPTIONS.weak, [slug]);
    jobs.other = await addJob('3', 'Zorbl Developer', DESCRIPTIONS.other, [slug], otherCompanyId);
    jobs.elsewhere = await addJob('4', 'Java Full Stack Developer', DESCRIPTIONS.strong, ['java-full-stack']);
    const userId = await candidate(['React', 'TypeScript', 'CSS', 'HTML']);

    const result = await matchNow([userId], T0);
    expect(result).toMatchObject({ users: 1, full: 1, failed: 0 });
    const read = await db.withSystem('test: read the job readings', (tx) => tx.selectFrom('board_jobs').select(['id', 'match_requirements_version']).where('company_id', 'in', [companyId, otherCompanyId]).execute());
    expect(read.every((r) => r.match_requirements_version === MATCH_REQUIREMENTS_VERSION)).toBe(true);

    const rows = await matchesOf(userId);
    const ids = rows.map((r) => r.board_job_id);
    expect(ids).toEqual(expect.arrayContaining([jobs.strong.id, jobs.weak.id, jobs.other.id]));
    expect(ids).not.toContain(jobs.elsewhere.id);
    const key = (id: string) => rows.find((r) => r.board_job_id === id)!.sort_key;
    expect(key(jobs.strong.id)).toBeGreaterThan(key(jobs.weak.id));
    expect(rows.find((r) => r.board_job_id === jobs.strong.id)!.band).toMatch(/strong|good/);

    const state = await db.withSystem('test: read the state', (tx) => tx.selectFrom('user_match_state').selectAll().where('user_id', '=', userId).executeTakeFirstOrThrow());
    expect(state.categories).toEqual([slug]);
    expect(state.due_at.getTime()).toBe(at(1).getTime());
  });

  it('scores only new jobs next time, and everything again when the profile changes', async () => {
    const userId = users.at(-1)!;
    jobs.later = await addJob('5', 'Zorbl Developer, Growth', DESCRIPTIONS.strong, [slug]);
    await makeDue(userId);
    expect(await matchNow([userId], at(2))).toMatchObject({ users: 1, incremental: 1, full: 0 });
    let rows = await matchesOf(userId);
    const computed = (id: string) => rows.find((r) => r.board_job_id === id)!.computed_at.getTime();
    expect(computed(jobs.later.id)).toBe(at(2).getTime());
    expect(computed(jobs.strong.id)).toBe(T0.getTime());

    const before = rows.find((r) => r.board_job_id === jobs.weak.id)!.sort_key;
    await db.withUser({ userId, role: 'user' }, (tx) => tx.insertInto('profile_skills').values(['Java', 'Spring Boot', 'Kafka'].map((raw_name, i) => ({ user_id: userId, raw_name, sort_order: 10 + i }))).execute());
    await makeDue(userId);
    expect(await matchNow([userId], at(4))).toMatchObject({ users: 1, full: 1 });
    rows = await matchesOf(userId);
    expect(rows.find((r) => r.board_job_id === jobs.weak.id)!.sort_key).toBeGreaterThan(before);
    expect(computed(jobs.strong.id)).toBe(at(4).getTime());
  });

  it('serves picks from stored matches, two per company, and opens a job nobody searched for', async () => {
    const userId = users.at(-1)!;
    const identity = { userId, role: 'user' as const };
    const picks = await listPicks(deps, identity);
    const ours = picks.filter((p) => p.title.endsWith(run));
    expect(ours.length).toBeGreaterThan(0);
    expect(ours.filter((p) => p.company === `Acme ${run}`).length).toBeLessThanOrEqual(2);
    expect(ours.some((p) => p.company === `Globex ${run}`)).toBe(true);

    const opened = await getJob(deps, identity, jobIdOf(jobs.strong.hash));
    expect(opened.title).toBe(`Zorbl Developer ${run}`);
    expect(opened.matchBasis?.method).toBe('jobmatch-3');
  });

  it('tells the user of a new strong match in the daily alert', async () => {
    const userId = users.at(-1)!;
    await runMatchAlerts(db, log);
    const feed = await db.withSystem('test: read the feed', (tx) => tx.selectFrom('notifications').select(['category', 'description']).where('user_id', '=', userId).execute());
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ category: 'matches' });
    expect(feed[0]!.description).toContain(run);
  });

  it("shows a user only their own matches, and they can't write them", async () => {
    const owner = users.at(-1)!;
    const stranger = await createUser(db, users);
    const seen = await db.withUser({ userId: stranger, role: 'user' }, (tx) => tx.selectFrom('user_job_matches').select('board_job_id').where('user_id', '=', owner).execute());
    expect(seen).toEqual([]);
    const own = await db.withUser({ userId: owner, role: 'user' }, (tx) => tx.selectFrom('user_job_matches').select('board_job_id').execute());
    expect(own.length).toBeGreaterThan(0);
    await expect(db.withUser({ userId: owner, role: 'user' }, (tx) => tx.updateTable('user_job_matches').set({ sort_key: 1 }).where('user_id', '=', owner).execute())).rejects.toThrow(/permission denied/);
  });

  it(`keeps the best ${KEEP_PER_USER} per user and drops closed jobs`, async () => {
    const userId = users.at(-2)!;
    const many = Array.from({ length: KEEP_PER_USER + 5 }, (_, i) => i);
    await db.withSystem('test: a big board', (tx) =>
      tx
        .insertInto('board_jobs')
        .values(
          many.map((i) => {
            const applyUrl = `https://boards.greenhouse.io/${token}/jobs/bulk-${i}`;
            return { company_id: companyId, source_job_id: `bulk-${i}`, apply_url: applyUrl, apply_url_hash: applyUrlHashOf(applyUrl), title: `Zorbl Developer ${i} ${run}`, description: DESCRIPTIONS.other, categories: [slug] };
          }),
        )
        .execute(),
    );
    await db.withSystem('test: close one', (tx) => tx.updateTable('board_jobs').set({ closed_at: new Date() }).where('id', '=', jobs.strong.id).execute());
    await makeDue(userId);
    await matchNow([userId], at(6));
    const rows = await matchesOf(userId);
    expect(rows).toHaveLength(KEEP_PER_USER);
    expect(rows.map((r) => r.board_job_id)).not.toContain(jobs.strong.id);
  });

  it('shows staff how many users have matches', async () => {
    const staff: Staff = { identity: { userId: users[0]!, role: 'admin' }, level: 'admin' };
    const summary = await boards.summary(db, staff);
    expect(summary.matching.usersMatched).toBeGreaterThanOrEqual(1);
    expect(summary.matching.matches).toBeGreaterThanOrEqual(KEEP_PER_USER);
  });

  it('deletes the matches with the account', async () => {
    const userId = users.at(-2)!;
    await deleteUsers(db, [userId]);
    users.splice(users.indexOf(userId), 1);
    const left = await db.withSystem('test: count left', (tx) => tx.selectFrom('user_job_matches').select(sql<number>`count(*)::int`.as('n')).where('user_id', '=', userId).executeTakeFirstOrThrow());
    expect(left.n).toBe(0);
  });
});
