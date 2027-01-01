import { sql } from 'kysely';

import type { LlmRequest, LlmUsage } from '../../ai/types';
import type { Database, Tx } from '../../db/database';
import type { Logger } from '../../observability/logger';
import { addUsage, categoriesFromAnswer, SORT_PROMPT_VERSION, sortRequest, ZERO_USAGE, type BoardSorter, type SortCategory, type SortItem, type SortOutcome } from './aiSort';
import { enabledCategories } from './settings';

/**
 * The scheduled AI sort (toreview §289), run hourly on the maintenance queue.
 * - Batch mode: an open batch is polled; once it has ended its answers are applied. With no open
 *   batch, the pending jobs (at most 5,000) go as one batch, at most once a day.
 * - Direct mode: pending jobs one at a time until the time budget runs out.
 * A filed job goes into board_jobs, open, so search finds it. A job is read once: `none` and
 * `failed` are kept and never sent again.
 */

export const BATCH_MAX = 5_000;
const BATCH_EVERY_MS = 24 * 3_600_000;
const DIRECT_MAX = 40;

export interface AiSortDeps {
  db: Database;
  log: Logger;
  sorter: BoardSorter;
  now?: Date;
  /** Direct mode stops starting calls after this long (default 30 s). */
  budgetMs?: number;
  /** Only these boards' jobs (tests). */
  companyIds?: readonly string[];
}

type Candidate = { id: string; title: string; department: string | null; description: string };

async function apply(tx: Tx, outcomes: readonly SortOutcome[], categories: readonly SortCategory[], now: Date): Promise<{ sorted: number; none: number; failed: number; usage: LlmUsage }> {
  const tally = { sorted: 0, none: 0, failed: 0, usage: ZERO_USAGE };
  for (const outcome of outcomes) {
    if (!outcome.ok) {
      tally.failed += 1;
      await tx.updateTable('board_job_candidates').set({ status: 'failed', decided_at: now, batch_id: null }).where('id', '=', outcome.id).execute();
      continue;
    }
    tally.usage = addUsage(tally.usage, outcome.usage);
    const slugs = categoriesFromAnswer(outcome.data, categories);
    const status = slugs.length ? 'sorted' : 'none';
    tally[status] += 1;
    const row = await tx
      .updateTable('board_job_candidates')
      .set({ status, categories: slugs, decided_at: now, batch_id: null, prompt_version: SORT_PROMPT_VERSION })
      .where('id', '=', outcome.id)
      .returningAll()
      .executeTakeFirst();
    if (!row || !slugs.length) continue;
    // Already stored under the broad category by the rules: add the AI's categories to it (§291).
    const merged = await tx
      .updateTable('board_jobs')
      .set({ search_version: sql<number | null>`case when search_version is null then null else 0 end`, categories: sql<string[]>`(select array(select distinct c from unnest(categories || ${sql.val(slugs)}::text[]) as c order by c))[1:20]` })
      .where('company_id', '=', row.company_id)
      .where('source_job_id', '=', row.source_job_id)
      .where('apply_url_hash', '=', row.apply_url_hash)
      .executeTakeFirst();
    if (Number(merged.numUpdatedRows) > 0) continue;
    // A link another board job already holds stays with that job.
    await tx
      .insertInto('board_jobs')
      .values({
        company_id: row.company_id,
        source_job_id: row.source_job_id,
        apply_url: row.apply_url,
        apply_url_hash: row.apply_url_hash,
        title: row.title,
        department: row.department,
        location: row.location,
        country: row.country,
        remote: row.remote,
        employment_type: row.employment_type,
        description: row.description,
        categories: slugs,
        posted_at: row.posted_at,
        first_seen_at: row.first_seen_at,
        last_seen_at: row.last_seen_at,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  }
  return tally;
}

const items = (rows: readonly Candidate[], categories: readonly SortCategory[]): SortItem[] => rows.map((row) => ({ id: row.id, request: sortRequest(row, categories) }));

function pending(tx: Tx, limit: number, companyIds?: readonly string[]) {
  let q = tx.selectFrom('board_job_candidates').select(['id', 'title', 'department', 'description']).where('status', '=', 'pending');
  if (companyIds) q = q.where('company_id', 'in', companyIds.length ? [...companyIds] : ['00000000-0000-0000-0000-000000000000']);
  return q.orderBy('first_seen_at').limit(limit).execute();
}

async function runBatch(deps: AiSortDeps, batch: Extract<BoardSorter, { mode: 'batch' }>['batch'], categories: SortCategory[], now: Date): Promise<number> {
  const { db, log } = deps;
  const open = await db.withSystem('job boards: open sort batch', (tx) =>
    tx.selectFrom('board_sort_runs').select(['id', 'batch_id', 'submitted_at']).where('mode', '=', 'batch').where('ended_at', 'is', null).orderBy('submitted_at').executeTakeFirst(),
  );
  if (open?.batch_id) {
    if ((await batch.status(open.batch_id)) !== 'ended') return 0;
    const sent = await db.withSystem('job boards: read a sort batch', (tx) =>
      tx.selectFrom('board_job_candidates').select(['id', 'title', 'department', 'description']).where('status', '=', 'submitted').where('batch_id', '=', open.batch_id).execute(),
    );
    const requests = new Map<string, LlmRequest>(items(sent, categories).map((i) => [i.id, i.request]));
    const outcomes = await batch.results(open.batch_id, requests);
    const answered = new Set(outcomes.map((o) => o.id));
    // A request the batch never answered (it expired, say) failed too.
    const missing: SortOutcome[] = sent.filter((c) => !answered.has(c.id)).map((c) => ({ id: c.id, ok: false, error: 'no result' }));
    const tally = await db.withSystem('job boards: apply a sort batch', async (tx) => {
      const tally = await apply(tx, [...outcomes, ...missing], categories, now);
      await tx.updateTable('board_sort_runs').set({ ended_at: now, sorted: tally.sorted, none: tally.none, failed: tally.failed, ...tokens(tally.usage) }).where('id', '=', open.id).execute();
      return tally;
    });
    log.info({ event: 'boards.sort_batch_applied', batchId: open.batch_id, sorted: tally.sorted, none: tally.none, failed: tally.failed }, 'a board sort batch was applied');
    return tally.sorted;
  }

  const last = await db.withSystem('job boards: last sort batch', (tx) =>
    tx.selectFrom('board_sort_runs').select('submitted_at').where('mode', '=', 'batch').orderBy('submitted_at', 'desc').executeTakeFirst(),
  );
  if (last && now.getTime() - new Date(last.submitted_at).getTime() < BATCH_EVERY_MS) return 0;
  const rows = await db.withSystem('job boards: pending for a batch', (tx) => pending(tx, BATCH_MAX, deps.companyIds));
  if (!rows.length) return 0;
  const batchId = await batch.submit(items(rows, categories));
  await db.withSystem('job boards: record a sort batch', async (tx) => {
    await tx.updateTable('board_job_candidates').set({ status: 'submitted', batch_id: batchId }).where('id', 'in', rows.map((r) => r.id)).execute();
    await tx.insertInto('board_sort_runs').values({ mode: 'batch', batch_id: batchId, submitted_at: now, jobs: rows.length }).execute();
  });
  log.info({ event: 'boards.sort_batch_sent', batchId, jobs: rows.length }, 'a board sort batch was sent');
  return 0;
}

async function runDirect(deps: AiSortDeps, direct: Extract<BoardSorter, { mode: 'direct' }>['direct'], categories: SortCategory[], now: Date): Promise<number> {
  const { db, log } = deps;
  const rows = await db.withSystem('job boards: pending for direct sort', (tx) => pending(tx, DIRECT_MAX, deps.companyIds));
  if (!rows.length) return 0;
  const budgetMs = deps.budgetMs ?? 30_000;
  const began = Date.now();
  const outcomes: SortOutcome[] = [];
  for (const item of items(rows, categories)) {
    if (Date.now() - began >= budgetMs) break;
    outcomes.push(await direct.sort(item));
  }
  const tally = await db.withSystem('job boards: apply direct sort', async (tx) => {
    const tally = await apply(tx, outcomes, categories, now);
    await tx
      .insertInto('board_sort_runs')
      .values({ mode: 'direct', submitted_at: now, ended_at: new Date(), jobs: outcomes.length, sorted: tally.sorted, none: tally.none, failed: tally.failed, ...tokens(tally.usage) })
      .execute();
    return tally;
  });
  log.info({ event: 'boards.sort_direct', jobs: outcomes.length, sorted: tally.sorted, none: tally.none, failed: tally.failed }, 'board jobs sorted one by one');
  return tally.sorted;
}

const tokens = (u: LlmUsage) => ({ input_tokens: u.inputTokens, output_tokens: u.outputTokens, cache_read_tokens: u.cacheReadTokens, cache_write_tokens: u.cacheWriteTokens });

export async function runBoardAiSort(deps: AiSortDeps): Promise<number> {
  const now = deps.now ?? new Date();
  const categories = (await deps.db.withSystem('job boards: categories for the sort', (tx) => enabledCategories(tx))).map(({ slug, label }) => ({ slug, label }));
  if (!categories.length) return 0;
  const sorted = deps.sorter.mode === 'batch' ? await runBatch(deps, deps.sorter.batch, categories, now) : await runDirect(deps, deps.sorter.direct, categories, now);
  await deps.db.withSystem('job boards: trim sort runs', (tx) => tx.deleteFrom('board_sort_runs').where('submitted_at', '<', sql<Date>`now() - interval '90 days'`).where('ended_at', 'is not', null).execute());
  return sorted;
}
