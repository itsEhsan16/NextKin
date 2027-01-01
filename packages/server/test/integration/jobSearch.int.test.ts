import { randomUUID } from 'node:crypto';

import { EMPTY_JOB_FILTERS, type JobFilters, type JobSort } from '@nextkin/shared/models/job';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createMemoryKv } from '../../src/cache/kv';
import { loadConfig } from '../../src/config';
import { createDatabase, type Database } from '../../src/db/database';
import { createBoardsProvider } from '../../src/jobs/boards/provider';
import { runBoardFetch } from '../../src/jobs/boards/fetchRun';
import type { BoardJob } from '../../src/jobs/boards/sources';
import { createBreaker } from '../../src/jobs/breaker';
import { applyUrlHashOf } from '../../src/jobs/ids';
import { readJobRequirements } from '../../src/jobs/matching/run';
import type { ProviderRegistry } from '../../src/jobs/registry';
import { countJobs, listByCompany, searchJobs, type JobsDeps } from '../../src/services/jobs';
import { createUser, deleteUsers, log } from './fixtures/pipeline';

/**
 * Searching every stored job in the database (audit H11): words match title, company, skills and
 * category in any order, each filter reaches jobs older than the newest 200, the count is the list's
 * own, and pages follow on without a gap or a repeat.
 */
const config = loadConfig();
let db: Database;
let deps: JobsDeps;
let userId = '';
const users: string[] = [];
const run = `q${randomUUID().replace(/-/g, '').slice(0, 7)}`;
const token = `nkttest-search-${run}`;
let acme = '';
let globex = '';
const OLD_JOBS = 230;

interface Row {
  id: string;
  title: string;
  company?: string;
  location?: string;
  country?: string | null;
  remote?: boolean | null;
  type?: string;
  description?: string;
  daysOld?: number;
  categories?: string[];
}
const add = (rows: Row[]) =>
  db.withSystem('test: add board jobs', (tx) =>
    tx
      .insertInto('board_jobs')
      .values(
        rows.map((r) => {
          const url = `https://boards.greenhouse.io/${token}/jobs/${r.id}`;
          return {
            company_id: r.company ?? acme, source_job_id: r.id, apply_url: url, apply_url_hash: applyUrlHashOf(url), title: r.title, location: r.location ?? 'Berlin, Germany', country: r.country ?? 'DE',
            remote: r.remote ?? false, employment_type: r.type ?? 'full_time', description: r.description ?? 'Requirements\n- Teamwork', categories: r.categories ?? [`cat-${run}`], posted_at: new Date(Date.now() - (r.daysOld ?? 1) * 86_400_000),
          };
        }),
      )
      .execute(),
  );
const identity = () => ({ userId, role: 'user' as const });
const find = async (over: Partial<JobFilters>, sort: JobSort = 'relevance') => {
  const filters = { ...EMPTY_JOB_FILTERS, ...over };
  const titles: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await searchJobs(deps, identity(), filters, sort, cursor);
    titles.push(...page.items.map((j) => j.title));
    cursor = page.nextCursor;
  } while (cursor);
  expect(await countJobs(deps, identity(), filters)).toBe(titles.length);
  return titles;
};

beforeAll(async () => {
  db = createDatabase({ appUrl: config.DATABASE_URL, maintenanceUrl: config.DATABASE_MAINTENANCE_URL, readonlyUrl: config.DATABASE_READONLY_URL, poolMax: 4 });
  userId = await createUser(db, users);
  const ids = await db.withSystem('test: add two boards', (tx) =>
    tx.insertInto('job_board_companies').values([{ source: 'greenhouse', token, name: `Acme ${run}`, origin: 'seed' }, { source: 'greenhouse', token: `${token}-b`, name: `Globex ${run}`, origin: 'seed' }]).returning(['id', 'token']).execute(),
  );
  acme = ids.find((r) => r.token === token)!.id;
  globex = ids.find((r) => r.token !== token)!.id;
  await add([
    { id: 'design', title: `Product Designer ${run}`, company: globex, daysOld: 3 },
    { id: 'designus', title: `Senior Designer ${run}`, location: 'Austin, TX', country: 'US', remote: true, daysOld: 2, description: 'Pay: $120,000 - $150,000 per year\n\nRequirements\n- Figma' },
    { id: 'cpp', title: `C++ Engineer ${run}`, daysOld: 1, description: 'Requirements\n- React\n- TypeScript' },
    { id: 'intern', title: `Design Intern ${run}`, type: 'internship', daysOld: 60 },
    ...Array.from({ length: OLD_JOBS }, (_, i) => ({ id: `old${i}`, title: `Clerk ${run}`, daysOld: 5 })),
  ]);
  while ((await readJobRequirements(db, 500)) > 0);
  const kv = createMemoryKv();
  const registry: ProviderRegistry = { active: async () => ({ providers: [{ provider: createBoardsProvider(db), setting: { provider: 'boards', priority: 1 } }], version: `boards-${run}` }), refresh: () => undefined };
  deps = { db, aggregate: { db, kv, registry, breaker: createBreaker(kv), log }, cursorSecret: 'test-cursor-secret-0123456789abcdef' };
});

afterAll(async () => {
  await db.withUser({ userId: randomUUID(), role: 'admin' }, (tx) => tx.deleteFrom('job_board_companies').where('token', 'like', `${token}%`).execute());
  await deleteUsers(db, users);
  await db.destroy();
});

describe('words', () => {
  it('match title, company and category, in any order, beginnings of words included', async () => {
    expect(await find({ query: `globex designer ${run}` })).toEqual([`Product Designer ${run}`]);
    expect((await find({ query: `${run} design` })).sort()).toEqual([`Design Intern ${run}`, `Product Designer ${run}`, `Senior Designer ${run}`]);
    expect(await find({ query: `designer jobs in austin ${run}` })).toEqual([`Senior Designer ${run}`]);
    expect(await find({ query: `c++ ${run}` })).toEqual([`C++ Engineer ${run}`]);
    expect(await find({ query: `typescript ${run}` })).toEqual([`C++ Engineer ${run}`]);
  });

  it('that hold nothing to look for find nothing, and odd characters are only characters', async () => {
    expect(await find({ query: '???' })).toEqual([]);
    for (const query of [`o'brien ${run}`, `a & b | !c:* ${run}`, `\\' ${run}x`, '%']) await expect(find({ query })).resolves.toBeDefined();
  });
});

describe('filters', () => {
  it('reach jobs older than the newest 200, and page to the end', async () => {
    expect(await find({ query: `clerk ${run}` })).toHaveLength(OLD_JOBS);
    expect(await find({ query: run, employmentTypes: ['internship'] })).toEqual([`Design Intern ${run}`]);
    expect(await find({ query: run, experienceLevels: ['entry'] })).toEqual([`Design Intern ${run}`]);
  });

  it('read the workplace, any of several places, the pay, the company and the date', async () => {
    expect(await find({ query: run, remote: ['remote'] })).toEqual([`Senior Designer ${run}`]);
    expect(await find({ query: run, locations: ['United States'] })).toEqual([`Senior Designer ${run}`]);
    expect(await find({ query: `designer ${run}`, locations: ['Austin, TX', 'Berlin, Germany'] }, 'recent')).toEqual([`Senior Designer ${run}`, `Product Designer ${run}`]);
    expect(await find({ query: run, salaryMin: 140_000 })).toEqual([`Senior Designer ${run}`]);
    expect(await find({ query: run, salaryMin: 160_000 })).toEqual([]);
    expect(await find({ query: run, companies: [`Globex ${run}`] })).toEqual([`Product Designer ${run}`]);
    expect(await find({ query: `design ${run}`, postedWithin: '7d' }, 'recent')).toEqual([`Senior Designer ${run}`, `Product Designer ${run}`]);
  });

  it('a company’s page lists every open job it has', async () => {
    expect((await listByCompany(deps, identity(), `Globex ${run}`)).map((j) => j.title)).toEqual([`Product Designer ${run}`]);
  });
});

it('a posting its employer changed is found by its new words once read again', async () => {
  const version = () => db.withSystem('test: read a version', (tx) => tx.selectFrom('board_jobs').select('search_version').where('company_id', '=', globex).executeTakeFirstOrThrow()).then((r) => r.search_version);
  expect(await version()).toBe(1);
  const changed: BoardJob = { source: 'greenhouse', company: `${token}-b`, id: 'design', title: `Product Manager ${run}`, location: 'Berlin, Germany', applyUrl: `https://boards.greenhouse.io/${token}/jobs/design`, description: 'Requirements\n- Roadmaps' };
  await db.withSystem('test: make the board due', (tx) => tx.updateTable('job_board_companies').set({ next_fetch_at: sql`now() - interval '1 second'` }).where('id', '=', globex).execute());
  await runBoardFetch({ db, log, fetchBoard: async () => [changed], companyIds: [globex], sleep: async () => undefined });
  expect(await version()).toBe(0);
  await readJobRequirements(db, 500);
  expect(await find({ query: `manager ${run}` })).toEqual([`Product Manager ${run}`]);
});
