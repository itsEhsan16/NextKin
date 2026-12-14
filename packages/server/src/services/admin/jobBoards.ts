import { sql } from 'kysely';

import type { Database } from '../../db/database';
import { errors } from '../../http/errors';
import { sortCost } from '../../jobs/boards/aiSort';
import { rulesForRole } from '../../jobs/boards/autoRules';
import { roleDemand, uncovered } from '../../jobs/boards/discover';
import { categoryRulesSchema, type CategoryRule } from '../../jobs/boards/rules';
import { enabledCategories, readBoardSettings } from '../../jobs/boards/settings';
import type { BoardSource } from '../../jobs/boards/sources';
import { writeAudit, type RequestMeta } from './audit';
import { dbRole, type Staff } from './permissions';

/**
 * The admin portal's Job boards page (toreview §288): the companies whose public boards we fetch,
 * the categories jobs are sorted into, the roles users want that no category covers, and the fetch
 * runs. Reads and changes go through the staff identity, so RLS lets an admin see disabled rows;
 * every change writes an audit row in the same transaction.
 *
 * The web process never fetches a board: adding a company or "fetch now" makes it due, and the
 * worker fetches it within a minute. A board that doesn't exist is then switched off with its reason.
 */

const staffDb = (staff: Staff) => ({ userId: staff.identity.userId, role: dbRole(staff) }) as const;

export async function summary(db: Database, staff: Staff) {
  const [boards, matching] = await Promise.all([boardsSummary(db, staff), matchingSummary(db, staff)]);
  return { ...boards, matching };
}

async function boardsSummary(db: Database, staff: Staff) {
  return db.withUser(staffDb(staff), async (tx) => {
    const jobs = await tx
      .selectFrom('board_jobs')
      .select([sql<number>`count(*) filter (where closed_at is null)::int`.as('open'), sql<number>`count(*) filter (where closed_at is not null)::int`.as('closed')])
      .executeTakeFirstOrThrow();
    const companies = await tx
      .selectFrom('job_board_companies')
      .select([
        sql<number>`count(*)::int`.as('total'),
        sql<number>`count(*) filter (where enabled)::int`.as('enabled'),
        sql<number>`count(*) filter (where last_status in ('failed', 'gone'))::int`.as('failing'),
      ])
      .executeTakeFirstOrThrow();
    const runs = await tx
      .selectFrom('board_fetch_runs')
      .select(['started_at', 'finished_at', 'boards', 'failed_boards', 'jobs_seen', 'jobs_stored', 'jobs_closed'])
      .where('boards', '>', 0)
      .orderBy('started_at', 'desc')
      .limit(12)
      .execute();
    const lastDay = await tx
      .selectFrom('board_fetch_runs')
      .select([sql<number>`coalesce(sum(boards), 0)::int`.as('boards'), sql<number>`coalesce(sum(jobs_stored), 0)::int`.as('stored'), sql<number>`coalesce(sum(jobs_closed), 0)::int`.as('closed')])
      .where('started_at', '>', sql<Date>`now() - interval '24 hours'`)
      .executeTakeFirstOrThrow();
    const settings = await readBoardSettings(tx);
    return { jobs, companies, lastDay, runs, settings, aiSort: await aiSortSummary(tx) };
  });
}

/** The AI sort (toreview §289): what waits, what it decided, and its tokens and cost over 30 days. */
async function aiSortSummary(tx: Parameters<Parameters<Database['withSystem']>[1]>[0]) {
  const counts = await tx
    .selectFrom('board_job_candidates')
    .select([
      sql<number>`count(*) filter (where status in ('pending', 'submitted'))::int`.as('waiting'),
      sql<number>`count(*) filter (where status = 'sorted')::int`.as('sorted'),
      sql<number>`count(*) filter (where status = 'none')::int`.as('none'),
      sql<number>`count(*) filter (where status = 'failed')::int`.as('failed'),
    ])
    .executeTakeFirstOrThrow();
  const byMode = await tx
    .selectFrom('board_sort_runs')
    .select([
      'mode',
      sql<number>`coalesce(sum(input_tokens), 0)::float8`.as('input'),
      sql<number>`coalesce(sum(output_tokens), 0)::float8`.as('output'),
      sql<number>`coalesce(sum(cache_read_tokens), 0)::float8`.as('cacheRead'),
      sql<number>`coalesce(sum(cache_write_tokens), 0)::float8`.as('cacheWrite'),
    ])
    .where('submitted_at', '>', sql<Date>`now() - interval '30 days'`)
    .groupBy('mode')
    .execute();
  const last = await tx.selectFrom('board_sort_runs').select(['mode', 'submitted_at', 'ended_at']).orderBy('submitted_at', 'desc').executeTakeFirst();
  const tokens = byMode.reduce((t, m) => ({ input: t.input + m.input, output: t.output + m.output, cacheRead: t.cacheRead + m.cacheRead, cacheWrite: t.cacheWrite + m.cacheWrite }), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
  const cost = byMode.reduce((sum, m) => sum + sortCost({ inputTokens: m.input, outputTokens: m.output, cacheReadTokens: m.cacheRead, cacheWriteTokens: m.cacheWrite }, m.mode === 'batch'), 0);
  return {
    ...counts,
    lastRun: last ? { mode: last.mode as 'batch' | 'direct', submittedAt: last.submitted_at, endedAt: last.ended_at } : null,
    month: { tokens, costUsd: Math.round(cost * 1_000_000) / 1_000_000 },
  };
}

/**
 * Per-user matching (toreview §290): who has stored matches, who is waiting, and the last run.
 * Counts only, across users' own rows, so it reads as staff (the readonly role's staff policy).
 */
async function matchingSummary(db: Database, staff: Staff) {
  return db.withStaff(staffDb(staff), 'admin: job matching totals', async (tx) => {
    const state = await tx
      .selectFrom('user_match_state')
      .select([
        sql<number>`count(*) filter (where jobs_scored > 0)::int`.as('usersMatched'),
        sql<number>`count(*) filter (where due_at <= now())::int`.as('usersDue'),
        sql<Date | null>`max(matched_at)`.as('lastMatchedAt'),
      ])
      .executeTakeFirstOrThrow();
    const stored = await tx.selectFrom('user_job_matches').select(sql<number>`count(*)::int`.as('matches')).executeTakeFirstOrThrow();
    return { ...state, matches: stored.matches };
  });
}

export async function listCompanies(db: Database, staff: Staff) {
  return db.withUser(staffDb(staff), async (tx) => {
    const rows = await tx
      .selectFrom('job_board_companies as c')
      .leftJoin('board_jobs as j', (join) => join.onRef('j.company_id', '=', 'c.id').on('j.closed_at', 'is', null))
      .select([
        'c.id',
        'c.source',
        'c.token',
        'c.name',
        'c.enabled',
        'c.origin',
        'c.next_fetch_at',
        'c.last_fetched_at',
        'c.last_status',
        'c.last_error',
        'c.last_job_count',
        'c.failures',
        'c.disabled_reason',
        'c.created_at',
        sql<number>`count(j.id)::int`.as('open_jobs'),
      ])
      .groupBy('c.id')
      .orderBy('c.name')
      .execute();
    return rows;
  });
}

export async function addCompany(db: Database, staff: Staff, input: { source: BoardSource; token: string; name: string }, meta: RequestMeta) {
  return db.withUser(staffDb(staff), async (tx) => {
    const row = await tx
      .insertInto('job_board_companies')
      .values({ source: input.source, token: input.token, name: input.name, origin: 'staff', next_fetch_at: sql<Date>`now()` })
      .onConflict((oc) => oc.columns(['source', 'token']).doNothing())
      .returning(['id', 'source', 'token', 'name'])
      .executeTakeFirst();
    if (!row) throw errors.conflict('That board is already on the list.');
    await writeAudit(tx, staff, { action: 'job_boards.company_add', targetType: 'job_board_company', targetId: row.id, after: input }, meta);
    return row;
  });
}

export async function updateCompany(db: Database, staff: Staff, id: string, patch: { enabled?: boolean; name?: string; fetchNow?: boolean }, meta: RequestMeta) {
  return db.withUser(staffDb(staff), async (tx) => {
    const before = await tx.selectFrom('job_board_companies').select(['id', 'enabled', 'name']).where('id', '=', id).executeTakeFirst();
    if (!before) throw errors.notFound('board');
    const after = await tx
      .updateTable('job_board_companies')
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        // Switching a board back on clears its failure count, so one more failure doesn't turn it off again.
        ...(patch.enabled !== undefined ? { enabled: patch.enabled, ...(patch.enabled ? { failures: 0, disabled_reason: null } : { disabled_reason: 'Switched off by staff.' }) } : {}),
        ...(patch.fetchNow || patch.enabled ? { next_fetch_at: sql<Date>`now()` } : {}),
      })
      .where('id', '=', id)
      .returning(['id', 'enabled', 'name', 'next_fetch_at'])
      .executeTakeFirstOrThrow();
    await writeAudit(tx, staff, { action: patch.fetchNow ? 'job_boards.company_fetch_now' : 'job_boards.company_update', targetType: 'job_board_company', targetId: id, before, after: patch }, meta);
    return after;
  });
}

export async function listCategories(db: Database, staff: Staff) {
  return db.withUser(staffDb(staff), async (tx) => {
    const rows = await tx.selectFrom('job_categories').select(['id', 'slug', 'label', 'rules', 'origin', 'enabled', 'users_wanting', 'created_at', 'updated_at']).orderBy('created_at').execute();
    const counts = await sql<{ slug: string; open: number }>`
      SELECT c AS slug, count(*)::int AS open FROM app.board_jobs, unnest(categories) AS c WHERE closed_at IS NULL GROUP BY c
    `.execute(tx);
    const open = new Map(counts.rows.map((r) => [r.slug, r.open]));
    return rows.map((r) => ({ ...r, open_jobs: open.get(r.slug) ?? 0 }));
  });
}

const slugOf = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);

/**
 * A staff category: from explicit rules, or from a role name the way discovery makes one (the Gaps
 * tab's "Make a category"). Its jobs arrive as each board comes round in its cycle.
 */
export async function createCategory(db: Database, staff: Staff, input: { label: string; role?: string; rules?: CategoryRule[] }, meta: RequestMeta) {
  const auto = input.rules ? null : rulesForRole(input.role ?? input.label);
  const rules = input.rules ?? auto?.rules;
  if (!rules) throw errors.validation(null, 'That role is too general to make a category from. Name it more precisely.');
  const parsed = categoryRulesSchema.safeParse(rules);
  if (!parsed.success) throw errors.validation(parsed.error.issues, 'Those rules are not valid.');
  const slug = auto?.slug ?? slugOf(input.label);
  if (!slug) throw errors.validation(null, 'Give the category a name.');
  return db.withUser(staffDb(staff), async (tx) => {
    const row = await tx
      .insertInto('job_categories')
      .values({ slug, label: input.label, rules: JSON.stringify(parsed.data), origin: 'staff' })
      .onConflict((oc) => oc.column('slug').doNothing())
      .returning(['id', 'slug', 'label', 'enabled'])
      .executeTakeFirst();
    if (!row) throw errors.conflict('A category with that name already exists.');
    await writeAudit(tx, staff, { action: 'job_boards.category_add', targetType: 'job_category', targetId: row.id, after: { slug, label: input.label, rules: parsed.data } }, meta);
    return row;
  });
}

export async function updateCategory(db: Database, staff: Staff, id: string, patch: { label?: string; enabled?: boolean; rules?: CategoryRule[] }, meta: RequestMeta) {
  const rules = patch.rules ? categoryRulesSchema.safeParse(patch.rules) : null;
  if (rules && !rules.success) throw errors.validation(rules.error.issues, 'Those rules are not valid.');
  return db.withUser(staffDb(staff), async (tx) => {
    const before = await tx.selectFrom('job_categories').select(['id', 'label', 'enabled', 'rules']).where('id', '=', id).executeTakeFirst();
    if (!before) throw errors.notFound('category');
    const after = await tx
      .updateTable('job_categories')
      .set({
        ...(patch.label !== undefined ? { label: patch.label } : {}),
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(rules?.success ? { rules: JSON.stringify(rules.data) } : {}),
      })
      .where('id', '=', id)
      .returning(['id', 'slug', 'label', 'enabled'])
      .executeTakeFirstOrThrow();
    await writeAudit(tx, staff, { action: 'job_boards.category_update', targetType: 'job_category', targetId: id, before, after: patch }, meta);
    return after;
  });
}

/** Desired roles no enabled category covers, with how many active users want each. Aggregate only. */
export async function gaps(db: Database) {
  return db.withSystem('admin: desired roles no job category covers', async (tx) => {
    const settings = await readBoardSettings(tx);
    const open = uncovered(await roleDemand(tx, new Date()), await enabledCategories(tx)).slice(0, 100);
    return {
      threshold: settings.categoryMinUsers,
      roles: open.map((d) => ({ role: d.role, example: d.example, users: d.users, canMake: rulesForRole(d.role) !== null })),
    };
  });
}
