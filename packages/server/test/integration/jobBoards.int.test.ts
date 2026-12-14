import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createMemoryKv } from '../../src/cache/kv';
import { loadConfig } from '../../src/config';
import { createDatabase, type Database } from '../../src/db/database';
import { mergedListings } from '../../src/jobs/aggregate';
import { runCategoryDiscovery } from '../../src/jobs/boards/discover';
import type { BatchApi, DirectSort, SortItem, SortOutcome } from '../../src/jobs/boards/aiSort';
import { runBoardAiSort } from '../../src/jobs/boards/aiSortRun';
import { runBoardFetch } from '../../src/jobs/boards/fetchRun';
import { offerBoardFromLink } from '../../src/jobs/boards/fromLink';
import { createBoardsProvider } from '../../src/jobs/boards/provider';
import { BoardGoneError, type BoardFetch, type BoardJob } from '../../src/jobs/boards/sources';
import { createBreaker } from '../../src/jobs/breaker';
import type { ProviderRegistry } from '../../src/jobs/registry';
import { searchAudit } from '../../src/services/admin/audit';
import * as boards from '../../src/services/admin/jobBoards';
import type { Staff } from '../../src/services/admin/permissions';
import { createUser, deleteUsers, log } from './fixtures/pipeline';

/**
 * Job boards on Postgres (toreview §288), with the board fetch stubbed: a run stores only jobs in a
 * category and closes the ones that left their board, a failed fetch closes nothing, a 404 switches
 * the board off, discovery makes a category from users' desired roles, the `boards` provider serves
 * open jobs through aggregation, and every staff change is audited.
 */

const config = loadConfig();
let db: Database;
const users: string[] = [];
const run = randomUUID().slice(0, 8);
const tokens = { acme: `nkttest-acme-${run}`, gone: `nkttest-gone-${run}` };
const meta = { ip: '127.0.0.1', requestId: 'req-job-boards-test' };
let acmeId = '';
let goneId = '';
const sortRuns: string[] = [];

const job = (id: string, title: string, over: Partial<BoardJob> = {}): BoardJob => ({
  source: 'greenhouse',
  company: tokens.acme,
  id,
  title,
  location: 'Berlin, Germany',
  applyUrl: `https://boards.greenhouse.io/${tokens.acme}/jobs/${id}`,
  description: `Requirements\n- React and TypeScript for ${run}`,
  ...over,
});

/** A stub board fetch: what each board returns this time, or an error. */
function stubFetch(answers: Record<string, BoardJob[] | Error>): BoardFetch {
  return async (board) => {
    const answer = answers[board.token];
    if (answer instanceof Error) throw answer;
    return answer ?? [];
  };
}

const fetchOnce = (fetchBoard: BoardFetch) => runBoardFetch({ db, log, fetchBoard, companyIds: [acmeId, goneId], sleep: async () => undefined });
const makeDue = () => db.withSystem('test: make the boards due', (tx) => tx.updateTable('job_board_companies').set({ next_fetch_at: new Date(Date.now() - 1000) }).where('id', 'in', [acmeId, goneId]).execute());
const openJobs = () =>
  db.withSystem('test: read the board jobs', (tx) => tx.selectFrom('board_jobs').select(['source_job_id', 'categories', 'country', 'closed_at']).where('company_id', '=', acmeId).orderBy('source_job_id').execute());

async function staffMember(): Promise<Staff> {
  const userId = randomUUID();
  await db.withUser({ userId, role: 'user' }, (tx) => tx.insertInto('users').values({ id: userId, identity_sub: `local|staff-${userId}`, email: `staff-${userId.slice(0, 8)}@nkt.test`, role: 'admin' }).execute());
  users.push(userId);
  return { identity: { userId, role: 'admin' }, level: 'admin' };
}

beforeAll(async () => {
  db = createDatabase({ appUrl: config.DATABASE_URL, maintenanceUrl: config.DATABASE_MAINTENANCE_URL, readonlyUrl: config.DATABASE_READONLY_URL, poolMax: 4 });
  const ids = await db.withSystem('test: add two boards', (tx) =>
    tx
      .insertInto('job_board_companies')
      .values([
        { source: 'greenhouse', token: tokens.acme, name: `Acme ${run}`, origin: 'seed' },
        { source: 'greenhouse', token: tokens.gone, name: `Gone ${run}`, origin: 'seed' },
      ])
      .returning(['id', 'token'])
      .execute(),
  );
  acmeId = ids.find((r) => r.token === tokens.acme)!.id;
  goneId = ids.find((r) => r.token === tokens.gone)!.id;
});

afterAll(async () => {
  await db.withSystem('test: tidy the cached board jobs', (tx) => tx.deleteFrom('jobs_cache').where('provider', '=', 'boards').where('title', 'like', `%${run}%`).execute());
  // Boards and categories are reference data: only an admin deletes them (their jobs cascade).
  await db.withSystem('test: tidy the sort runs', (tx) =>
    tx
      .deleteFrom('board_sort_runs')
      .where((eb) => eb.or([eb('id', 'in', sortRuns.length ? sortRuns : ['00000000-0000-0000-0000-000000000000']), eb('batch_id', 'like', 'msgbatch_test_%')]))
      .execute(),
  );
  await db.withUser({ userId: randomUUID(), role: 'admin' }, async (tx) => {
    await tx.deleteFrom('job_board_companies').where('token', 'like', `nkttest-%-${run}`).execute();
    await tx.deleteFrom('job_categories').where('slug', 'like', `%${run}%`).execute();
  });
  await deleteUsers(db, users);
  await db.destroy();
});

describe('the board fetch (toreview §288)', () => {
  it('stores only jobs in a category, closes those that left, and reopens one that returns', async () => {
    const first = [job('1', `Frontend Engineer ${run}`), job('2', `Full Stack Engineer ${run}`), job('3', `Account Executive ${run}`)];
    await fetchOnce(stubFetch({ [tokens.acme]: first, [tokens.gone]: new BoardGoneError({ source: 'greenhouse', token: tokens.gone }) }));
    let rows = await openJobs();
    expect(rows.map((r) => [r.source_job_id, r.categories, r.country, r.closed_at])).toEqual([
      ['1', ['frontend'], 'DE', null],
      ['2', ['full-stack', 'software-engineer'], 'DE', null],
    ]);

    // Job 2 has left the board: it closes. The gone board was switched off with its reason.
    await makeDue();
    await fetchOnce(stubFetch({ [tokens.acme]: [first[0]!] }));
    rows = await openJobs();
    expect(rows.find((r) => r.source_job_id === '2')?.closed_at).not.toBeNull();
    const gone = await db.withSystem('test: read the gone board', (tx) => tx.selectFrom('job_board_companies').select(['enabled', 'last_status', 'disabled_reason']).where('id', '=', goneId).executeTakeFirstOrThrow());
    expect(gone).toEqual({ enabled: false, last_status: 'gone', disabled_reason: 'The board no longer exists (404).' });

    // A failed fetch closes nothing.
    await makeDue();
    await fetchOnce(stubFetch({ [tokens.acme]: new Error('HTTP 503') }));
    expect((await openJobs()).find((r) => r.source_job_id === '1')?.closed_at).toBeNull();

    // Job 2 comes back: it reopens.
    await makeDue();
    await fetchOnce(stubFetch({ [tokens.acme]: first }));
    expect((await openJobs()).every((r) => r.closed_at === null)).toBe(true);
  });

  it('serves open board jobs through the provider and aggregation, into the shared cache', async () => {
    const provider = createBoardsProvider(db);
    const found = await provider.search({ query: `frontend ${run}`, page: 1 });
    expect(found.map((j) => j.title)).toEqual([`Frontend Engineer ${run}`]);
    expect(found[0]).toMatchObject({ provider: 'boards', company: `Acme ${run}`, country: 'DE', descriptionKind: 'full' });
    expect(await provider.search({ query: `frontend ${run}`, location: 'germany', page: 1 })).toHaveLength(1);
    expect(await provider.search({ query: `frontend ${run}`, location: 'tokyo', page: 1 })).toHaveLength(0);

    const kv = createMemoryKv();
    const registry: ProviderRegistry = { active: async () => ({ providers: [{ provider, setting: { provider: 'boards', priority: 0 } }], version: `boards-${run}` }), refresh: () => undefined };
    const merged = await mergedListings({ db, kv, registry, breaker: createBreaker(kv), log }, { query: `full stack ${run}`, page: 1 });
    expect(merged.listings.map((l) => l.normalized.title)).toEqual([`Full Stack Engineer ${run}`]);
    expect(merged.degraded).toEqual([]);
  });
});

describe('the AI sort of generic titles (toreview §289)', () => {
  const usage = { inputTokens: 40, outputTokens: 5, cacheReadTokens: 900, cacheWriteTokens: 0 };
  /** Answers by the job's title, as the model would by its description. */
  const answer = (item: SortItem): SortOutcome => {
    const posting = item.request.messages[0]!.content;
    if (posting.includes('Product Engineer')) return { id: item.id, ok: true, data: { categories: ['full-stack', 'not-a-category'] }, usage };
    if (posting.includes('Staff Software Engineer')) return { id: item.id, ok: false, error: 'no answer' };
    return { id: item.id, ok: true, data: { categories: [] }, usage };
  };
  const candidates = () =>
    db.withSystem('test: read the candidates', (tx) => tx.selectFrom('board_job_candidates').select(['source_job_id', 'status', 'categories']).where('company_id', '=', acmeId).orderBy('source_job_id').execute());
  const recordRuns = () =>
    db.withSystem('test: note the sort runs', async (tx) => {
      const rows = await tx.selectFrom('board_sort_runs').selectAll().orderBy('submitted_at', 'desc').limit(5).execute();
      for (const r of rows) if (!sortRuns.includes(r.id)) sortRuns.push(r.id);
      return rows;
    });

  it('holds generic titles aside, files what the AI places, and reads each job once', async () => {
    const generic = [job('20', `Senior Product Engineer ${run}`), job('21', `Software Engineer II ${run}`), job('22', `Staff Software Engineer ${run}`)];
    await makeDue();
    await fetchOnce(stubFetch({ [tokens.acme]: [job('1', `Frontend Engineer ${run}`), ...generic] }));
    expect(await candidates()).toEqual([
      { source_job_id: '20', status: 'pending', categories: [] },
      { source_job_id: '21', status: 'pending', categories: [] },
      { source_job_id: '22', status: 'pending', categories: [] },
    ]);
    // A generic software title is shown under the broad category while it waits (toreview §291).
    expect((await openJobs()).find((r) => r.source_job_id === '20')?.categories).toEqual(['software-engineer']);

    const calls: string[] = [];
    const direct: DirectSort = { sort: async (item) => (calls.push(item.id), answer(item)) };
    expect(await runBoardAiSort({ db, log, sorter: { mode: 'direct', direct }, companyIds: [acmeId] })).toBe(1);
    expect(calls).toHaveLength(3);
    expect(await candidates()).toEqual([
      { source_job_id: '20', status: 'sorted', categories: ['full-stack'] },
      { source_job_id: '21', status: 'none', categories: [] },
      { source_job_id: '22', status: 'failed', categories: [] },
    ]);
    // The AI's answer joins the broad category on the same row, not a second copy of the job.
    expect((await openJobs()).find((r) => r.source_job_id === '20')).toMatchObject({ categories: ['full-stack', 'software-engineer'], closed_at: null });
    expect((await openJobs()).filter((r) => r.source_job_id === '20')).toHaveLength(1);
    expect((await openJobs()).find((r) => r.source_job_id === '21')?.categories).toEqual(['software-engineer']);
    const [last] = await recordRuns();
    expect(last).toMatchObject({ mode: 'direct', jobs: 3, sorted: 1, none: 1, failed: 1, input_tokens: '80', cache_read_tokens: '1800' });

    // Nothing is sent twice.
    await runBoardAiSort({ db, log, sorter: { mode: 'direct', direct }, companyIds: [acmeId] });
    expect(calls).toHaveLength(3);

    // The next fetch keeps the filed job open; a held-aside job that left the board is forgotten.
    await makeDue();
    await fetchOnce(stubFetch({ [tokens.acme]: [job('1', `Frontend Engineer ${run}`), generic[0]!, generic[1]!] }));
    expect((await openJobs()).find((r) => r.source_job_id === '20')).toMatchObject({ categories: ['full-stack', 'software-engineer'], closed_at: null });
    expect((await candidates()).map((c) => c.source_job_id)).toEqual(['20', '21']);

    const staff = await staffMember();
    const summary = await boards.summary(db, staff);
    expect(summary.aiSort.sorted).toBeGreaterThanOrEqual(1);
    expect(summary.aiSort.month.costUsd).toBeGreaterThan(0);
  });

  it('sends the pending jobs as one batch, waits for it, then applies its answers', async () => {
    await makeDue();
    await fetchOnce(stubFetch({ [tokens.acme]: [job('1', `Frontend Engineer ${run}`), job('20', `Senior Product Engineer ${run}`), job('30', `Product Engineer ${run}`), job('31', `Software Engineer ${run}`)] }));
    await db.withSystem('test: clear stand-in batches from earlier runs', (tx) => tx.deleteFrom('board_sort_runs').where('batch_id', 'like', 'msgbatch_test_%').execute());
    let submitted: SortItem[] = [];
    let ended = false;
    const batch: BatchApi = {
      submit: async (items) => ((submitted = [...items]), `msgbatch_test_${run}`),
      status: async () => (ended ? 'ended' : 'in_progress'),
      // Job 31 never comes back, as if its request expired.
      results: async () => submitted.filter((i) => !i.request.messages[0]!.content.includes('Title: Software Engineer')).map(answer),
    };
    const sorter = { mode: 'batch' as const, batch };
    expect(await runBoardAiSort({ db, log, sorter, companyIds: [acmeId] })).toBe(0);
    expect(submitted).toHaveLength(2);
    expect((await candidates()).filter((c) => c.status === 'submitted').map((c) => c.source_job_id)).toEqual(['30', '31']);

    // Still running: nothing changes, nothing new is sent.
    expect(await runBoardAiSort({ db, log, sorter, companyIds: [acmeId] })).toBe(0);
    ended = true;
    expect(await runBoardAiSort({ db, log, sorter, companyIds: [acmeId] })).toBe(1);
    const rows = await candidates();
    expect(rows.find((c) => c.source_job_id === '30')).toEqual({ source_job_id: '30', status: 'sorted', categories: ['full-stack'] });
    expect(rows.find((c) => c.source_job_id === '31')?.status).toBe('failed');
    const [last] = await recordRuns();
    expect(last).toMatchObject({ mode: 'batch', batch_id: `msgbatch_test_${run}`, jobs: 2, sorted: 1, failed: 1 });
    expect(last!.ended_at).not.toBeNull();
  });
});

describe('boards from candidates’ job links (toreview §288)', () => {
  it('adds the board switched off, and switches it on only if its test fetch finds jobs', async () => {
    const full = `nkttest-link-${run}`;
    const empty = `nkttest-linkempty-${run}`;
    expect(await offerBoardFromLink(db, `https://jobs.lever.co/${full}/abc-123`)).toBe(true);
    expect(await offerBoardFromLink(db, `https://jobs.lever.co/${full}/other`)).toBe(false);
    expect(await offerBoardFromLink(db, `https://jobs.ashbyhq.com/${empty}/1`)).toBe(true);
    expect(await offerBoardFromLink(db, 'https://www.linkedin.com/jobs/view/1')).toBe(false);
    const ids = await db.withSystem('test: the link boards', (tx) => tx.selectFrom('job_board_companies').select(['id', 'token', 'enabled', 'origin']).where('token', 'in', [full, empty]).execute());
    expect(ids.every((r) => !r.enabled && r.origin === 'link')).toBe(true);

    await runBoardFetch({
      db,
      log,
      fetchBoard: stubFetch({ [full]: [job('9', `Frontend Engineer ${run}`, { source: 'lever', company: full, applyUrl: `https://jobs.lever.co/${full}/9` })], [empty]: [] }),
      companyIds: ids.map((r) => r.id),
      sleep: async () => undefined,
    });
    const after = await db.withSystem('test: the link boards after', (tx) => tx.selectFrom('job_board_companies').select(['token', 'enabled', 'last_status', 'disabled_reason']).where('token', 'in', [full, empty]).orderBy('token').execute());
    expect(after).toEqual([
      { token: full, enabled: true, last_status: 'ok', disabled_reason: null },
      { token: empty, enabled: false, last_status: 'empty', disabled_reason: 'It had no jobs when it was tested.' },
    ]);
  });
});

describe('categories from desired roles (toreview §288)', () => {
  it('makes a category once enough active users want a role nobody covers', async () => {
    const role = `Senior Quokka${run} Engineer`;
    for (let i = 0; i < 2; i++) {
      const userId = await createUser(db, users);
      await db.withUser({ userId, role: 'user' }, async (tx) => {
        await tx.updateTable('profiles').set({ preferences: JSON.stringify({ desiredRoles: [role] }) }).where('user_id', '=', userId).execute();
        await tx.insertInto('activity').values({ user_id: userId, kind: 'test', title: 'active' }).execute();
      });
    }
    expect(await runCategoryDiscovery(db, log)).toBeGreaterThanOrEqual(1);
    const made = await db.withSystem('test: read the new category', (tx) => tx.selectFrom('job_categories').select(['slug', 'label', 'origin', 'users_wanting']).where('slug', '=', `quokka${run}-engineer`).executeTakeFirst());
    expect(made).toEqual({ slug: `quokka${run}-engineer`, label: `Quokka${run} Engineer`, origin: 'auto', users_wanting: 2 });

    // Running again makes nothing new: the role is covered now.
    const staff = await staffMember();
    expect((await boards.gaps(db)).roles.some((r) => r.role.includes(`quokka${run}`))).toBe(false);
    expect((await boards.listCategories(db, staff)).some((c) => c.slug === `quokka${run}-engineer`)).toBe(true);
  });
});

describe('the admin Job boards page (toreview §288)', () => {
  it('adds a board and a category, switches them, and audits each change', async () => {
    const staff = await staffMember();
    const added = await boards.addCompany(db, staff, { source: 'lever', token: `nkttest-staff-${run}`, name: `Staff ${run}` }, meta);
    await expect(boards.addCompany(db, staff, { source: 'lever', token: `nkttest-staff-${run}`, name: 'Again' }, meta)).rejects.toMatchObject({ code: 'CONFLICT' });
    await boards.updateCompany(db, staff, added.id, { enabled: false }, meta);
    await boards.updateCompany(db, staff, added.id, { fetchNow: true }, meta);

    const category = await boards.createCategory(db, staff, { label: `Platform ${run} Engineer` }, meta);
    expect(category.slug).toBe(`platform-${run}-engineer`);
    await expect(boards.createCategory(db, staff, { label: 'Engineer' }, meta)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await boards.updateCategory(db, staff, category.id, { enabled: false }, meta);

    const companies = await boards.listCompanies(db, staff);
    expect(companies.find((c) => c.id === added.id)).toMatchObject({ enabled: false, origin: 'staff', disabled_reason: 'Switched off by staff.' });
    const summary = await boards.summary(db, staff);
    expect(summary.companies.total).toBeGreaterThanOrEqual(3);
    expect(summary.settings).toEqual({ categoryMinUsers: 2, cycleHours: 12 });

    const audit = await searchAudit(db, staff, { actor: staff.identity.userId });
    expect(audit.map((r) => r.action).sort()).toEqual(['job_boards.category_add', 'job_boards.category_update', 'job_boards.company_add', 'job_boards.company_fetch_now', 'job_boards.company_update'].sort());
  });
});
