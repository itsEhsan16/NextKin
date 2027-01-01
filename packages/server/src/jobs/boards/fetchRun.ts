import { sql } from 'kysely';

import type { Database, Tx } from '../../db/database';
import type { Logger } from '../../observability/logger';
import { applyUrlHashOf } from '../ids';
import { isAiCandidate } from './aiSort';
import { countryOf } from './place';
import { matchCategories, type Category } from './rules';
import { BROAD_CATEGORY } from './seedCategories';
import { enabledCategories, readBoardSettings } from './settings';
import { BoardGoneError, type BoardFetch, type BoardJob, type BoardSource } from './sources';

/**
 * The job-board fetch (toreview §288), run by the scheduler every minute. Each run takes the few
 * boards that are due, so the whole list spreads over the cycle (12 hours by default) and no host
 * gets more than one request at a time from us. A run stops starting boards after its time budget,
 * because the maintenance queue runs one job at a time and push sends wait behind it.
 *
 * Per board: every job is sorted against the enabled categories, and only matches are stored,
 * deduplicated by canonical apply URL. Open jobs of that company that weren't on the board are
 * closed, only after a fetch that worked: a failed fetch closes nothing. A job that returns reopens.
 */

const MAX_FAILURES = 5;
const HOST_GAP_MS = 500;
const DESCRIPTION_MAX = 20_000;

export interface BoardRunDeps {
  db: Database;
  log: Logger;
  fetchBoard: BoardFetch;
  now?: Date;
  /** Stop starting new boards after this long (default 30 s). */
  budgetMs?: number;
  /** Boards fetched at once (default 2). */
  concurrency?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Only these boards (tests). */
  companyIds?: readonly string[];
}

export interface BoardRow {
  sourceJobId: string;
  applyUrl: string;
  applyUrlHash: string;
  title: string;
  department: string | null;
  location: string;
  country: string | null;
  remote: boolean | null;
  employmentType: NonNullable<BoardJob['employmentType']>;
  description: string;
  categories: string[];
  postedAt: Date | null;
}

const validDate = (s: string | undefined): Date | null => {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};

function toRow(job: BoardJob, hash: string, categories: string[]): BoardRow {
  return {
    sourceJobId: job.id.slice(0, 200),
    applyUrl: job.applyUrl.slice(0, 2000),
    applyUrlHash: hash,
    title: job.title.slice(0, 300),
    department: job.department?.slice(0, 200) ?? null,
    location: job.location.slice(0, 200),
    country: countryOf(job.location),
    remote: job.remote ?? (/\bremote\b/i.test(job.location) ? true : null),
    employmentType: job.employmentType ?? 'full_time',
    description: job.description.slice(0, DESCRIPTION_MAX),
    categories,
    postedAt: validDate(job.postedAt),
  };
}

/**
 * Sorts a board's jobs, one per apply link: `rows` matched a category and are stored; `candidates`
 * matched none but have a generic engineering title, and wait for the AI sort (toreview §289).
 */
export function sortBoardJobs(jobs: readonly BoardJob[], categories: readonly Category[]): { rows: BoardRow[]; candidates: BoardRow[] } {
  const rows = new Map<string, BoardRow>();
  const candidates = new Map<string, BoardRow>();
  for (const job of jobs) {
    if (!job.title || !job.id) continue;
    let hash: string;
    try {
      hash = applyUrlHashOf(job.applyUrl);
    } catch {
      continue;
    }
    if (rows.has(hash) || candidates.has(hash)) continue;
    const slugs = matchCategories(job, categories);
    if (slugs.length) rows.set(hash, toRow(job, hash, slugs.slice(0, 20)));
    // A generic title in no category, or only in the broad one, goes to the AI sort too: it may add
    // full stack or frontend. A job already stored keeps showing meanwhile (toreview §291).
    if ((slugs.length === 0 || slugs.every((s) => s === BROAD_CATEGORY)) && isAiCandidate(job.title)) candidates.set(hash, toRow(job, hash, []));
  }
  return { rows: [...rows.values()], candidates: [...candidates.values()] };
}

/** The jobs worth keeping: sorted into at least one category, with a usable apply link, one per link. */
export function prepareBoardJobs(jobs: readonly BoardJob[], categories: readonly Category[]): BoardRow[] {
  return sortBoardJobs(jobs, categories).rows;
}

/**
 * Keeps the held-aside jobs current and returns the ones the AI already filed, as rows to store
 * under the categories still enabled. A candidate gone from the board is deleted.
 */
async function storeCandidates(tx: Tx, companyId: string, candidates: BoardRow[], enabled: ReadonlySet<string>, now: Date): Promise<BoardRow[]> {
  // First, so a job whose apply link changed loses its old row before the new one goes in.
  let gone = tx.deleteFrom('board_job_candidates').where('company_id', '=', companyId);
  if (candidates.length) gone = gone.where('apply_url_hash', 'not in', candidates.map((c) => c.applyUrlHash));
  await gone.execute();
  if (candidates.length) {
    await tx
      .insertInto('board_job_candidates')
      .values(
        candidates.map((r) => ({
          company_id: companyId,
          source_job_id: r.sourceJobId,
          apply_url: r.applyUrl,
          apply_url_hash: r.applyUrlHash,
          title: r.title,
          department: r.department,
          location: r.location,
          country: r.country,
          remote: r.remote,
          employment_type: r.employmentType,
          description: r.description,
          posted_at: r.postedAt,
          first_seen_at: now,
          last_seen_at: now,
        })),
      )
      .onConflict((oc) =>
        oc
          .column('apply_url_hash')
          .doUpdateSet((eb) => ({
            title: eb.ref('excluded.title'),
            department: eb.ref('excluded.department'),
            location: eb.ref('excluded.location'),
            country: eb.ref('excluded.country'),
            remote: eb.ref('excluded.remote'),
            employment_type: eb.ref('excluded.employment_type'),
            description: eb.ref('excluded.description'),
            posted_at: eb.ref('excluded.posted_at'),
            last_seen_at: now,
          }))
          .where('board_job_candidates.company_id', '=', companyId),
      )
      .execute();
  }
  if (!candidates.length) return [];
  const filed = await tx
    .selectFrom('board_job_candidates')
    .select(['apply_url_hash', 'categories'])
    .where('company_id', '=', companyId)
    .where('status', '=', 'sorted')
    .where('apply_url_hash', 'in', candidates.map((c) => c.applyUrlHash))
    .execute();
  const saved = new Map(filed.map((f) => [f.apply_url_hash, f.categories.filter((s) => enabled.has(s))]));
  return candidates.flatMap((c) => {
    const slugs = saved.get(c.applyUrlHash);
    return slugs?.length ? [{ ...c, categories: slugs }] : [];
  });
}

interface DueBoard {
  id: string;
  source: BoardSource;
  token: string;
  /** Off and never fetched: a board found in a candidate's job link, switched on only if it has jobs. */
  probe: boolean;
  failures: number;
}

/** How many boards one minute's run takes: the list spread over the cycle, plus a little slack. */
export const boardsPerRun = (enabled: number, cycleHours: number): number => Math.ceil(enabled / (cycleHours * 60)) + 2;

async function storeBoard(tx: Tx, companyId: string, matched: BoardRow[], candidates: BoardRow[], enabled: ReadonlySet<string>, now: Date): Promise<{ stored: number; closed: number }> {
  // A generic title in the broad category can also have an AI answer: one row, both sets of categories.
  const byHash = new Map(matched.map((r) => [r.applyUrlHash, r]));
  for (const filed of await storeCandidates(tx, companyId, candidates, enabled, now)) {
    const ruled = byHash.get(filed.applyUrlHash);
    byHash.set(filed.applyUrlHash, ruled ? { ...ruled, categories: [...new Set([...ruled.categories, ...filed.categories])].sort().slice(0, 20) } : filed);
  }
  const rows = [...byHash.values()];
  // A link already held by another company's board stays with that board (no cross-company collision).
  const held = rows.length
    ? await tx.selectFrom('board_jobs').select(['apply_url_hash', 'company_id', 'source_job_id']).where('apply_url_hash', 'in', rows.map((r) => r.applyUrlHash)).execute()
    : [];
  const keep = rows.filter((r) => !held.some((h) => h.apply_url_hash === r.applyUrlHash && (h.company_id !== companyId || h.source_job_id !== r.sourceJobId)));
  if (keep.length) {
    await tx
      .insertInto('board_jobs')
      .values(
        keep.map((r) => ({
          company_id: companyId,
          source_job_id: r.sourceJobId,
          apply_url: r.applyUrl,
          apply_url_hash: r.applyUrlHash,
          title: r.title,
          department: r.department,
          location: r.location,
          country: r.country,
          remote: r.remote,
          employment_type: r.employmentType,
          description: r.description,
          categories: r.categories,
          posted_at: r.postedAt,
          first_seen_at: now,
          last_seen_at: now,
        })),
      )
      .onConflict((oc) =>
        oc.columns(['company_id', 'source_job_id']).doUpdateSet((eb) => ({
          apply_url: eb.ref('excluded.apply_url'),
          apply_url_hash: eb.ref('excluded.apply_url_hash'),
          title: eb.ref('excluded.title'),
          department: eb.ref('excluded.department'),
          location: eb.ref('excluded.location'),
          country: eb.ref('excluded.country'),
          remote: eb.ref('excluded.remote'),
          employment_type: eb.ref('excluded.employment_type'),
          description: eb.ref('excluded.description'),
          categories: eb.ref('excluded.categories'),
          posted_at: eb.ref('excluded.posted_at'),
          last_seen_at: now,
          closed_at: null,
          // A posting its employer changed is read again; until then its last reading still finds it.
          search_version: sql<number | null>`case when (board_jobs.title, board_jobs.location, board_jobs.country, board_jobs.remote, board_jobs.employment_type, board_jobs.description, board_jobs.categories)
            is distinct from (excluded.title, excluded.location, excluded.country, excluded.remote, excluded.employment_type, excluded.description, excluded.categories)
            and board_jobs.search_version is not null then 0 else board_jobs.search_version end`,
        })),
      )
      .execute();
  }
  const seen = keep.map((r) => r.sourceJobId);
  let close = tx.updateTable('board_jobs').set({ closed_at: now }).where('company_id', '=', companyId).where('closed_at', 'is', null);
  if (seen.length) close = close.where('source_job_id', 'not in', seen);
  const closed = await close.executeTakeFirst();
  return { stored: keep.length, closed: Number(closed.numUpdatedRows) };
}

export async function runBoardFetch(deps: BoardRunDeps): Promise<number> {
  const { db, log } = deps;
  const startedAt = deps.now ?? new Date();
  const budgetMs = deps.budgetMs ?? 30_000;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  const { boards, categories, settings } = await db.withSystem('job boards: pick due boards', async (tx) => {
    const settings = await readBoardSettings(tx);
    const enabled = await tx.selectFrom('job_board_companies').select(sql<number>`count(*)::int`.as('n')).where('enabled', '=', true).executeTakeFirstOrThrow();
    let due = tx
      .selectFrom('job_board_companies')
      .select(['id', 'source', 'token', 'failures', sql<boolean>`NOT enabled`.as('probe')])
      .where((eb) => eb.or([eb('enabled', '=', true), eb.and([eb('origin', '=', 'link'), eb('last_status', 'is', null)])]))
      .where('next_fetch_at', '<=', startedAt);
    if (deps.companyIds) due = due.where('id', 'in', deps.companyIds.length ? [...deps.companyIds] : ['00000000-0000-0000-0000-000000000000']);
    const boards = (await due.orderBy('next_fetch_at').limit(boardsPerRun(enabled.n, settings.cycleHours)).execute()) as DueBoard[];
    return { boards, categories: await enabledCategories(tx), settings };
  });
  if (boards.length === 0) return 0;
  if (categories.length === 0) {
    log.warn({ event: 'boards.no_categories' }, 'no enabled job categories: boards are not fetched');
    return 0;
  }

  const enabledSlugs = new Set(categories.map((c) => c.slug));
  const lastHit = new Map<string, number>();
  const totals = { boards: 0, failed: 0, seen: 0, stored: 0, closed: 0 };
  const clock = () => Date.now();
  const began = clock();
  let next = 0;

  async function one(board: DueBoard) {
    const gap = HOST_GAP_MS - (clock() - (lastHit.get(board.source) ?? 0));
    if (gap > 0) await sleep(gap);
    lastHit.set(board.source, clock());
    const now = deps.now ?? new Date();
    const due = new Date(now.getTime() + settings.cycleHours * 3_600_000);
    try {
      const jobs = await deps.fetchBoard(board);
      const { rows, candidates } = sortBoardJobs(jobs, categories);
      const result = await db.withSystem('job boards: store a board', async (tx) => {
        const stored = await storeBoard(tx, board.id, rows, candidates, enabledSlugs, now);
        await tx
          .updateTable('job_board_companies')
          .set({
            last_fetched_at: now,
            next_fetch_at: due,
            last_status: jobs.length ? 'ok' : 'empty',
            last_error: null,
            last_job_count: jobs.length,
            failures: 0,
            // A board from a job link joins the list once its test fetch finds jobs.
            ...(board.probe ? (jobs.length ? { enabled: true, disabled_reason: null } : { disabled_reason: 'It had no jobs when it was tested.' }) : {}),
          })
          .where('id', '=', board.id)
          .execute();
        return stored;
      });
      totals.seen += jobs.length;
      totals.stored += result.stored;
      totals.closed += result.closed;
    } catch (error) {
      totals.failed += 1;
      const gone = error instanceof BoardGoneError;
      const failures = board.failures + 1;
      const disable = !board.probe && (gone || failures >= MAX_FAILURES);
      const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
      // Back off an hour per failure in a row, never past the cycle.
      const retry = new Date(now.getTime() + Math.min(failures, settings.cycleHours) * 3_600_000);
      await db.withSystem('job boards: record a failed board', (tx) =>
        tx
          .updateTable('job_board_companies')
          .set({
            last_fetched_at: now,
            next_fetch_at: retry,
            last_status: gone ? 'gone' : 'failed',
            last_error: message,
            failures,
            ...(disable ? { enabled: false, disabled_reason: gone ? 'The board no longer exists (404).' : `Failed ${failures} times in a row.` } : {}),
            ...(board.probe ? { disabled_reason: gone ? 'The board does not exist (404).' : 'Its test fetch failed.' } : {}),
          })
          .where('id', '=', board.id)
          .execute(),
      );
      log.warn({ event: 'boards.fetch_failed', source: board.source, token: board.token, failures, disabled: disable }, 'a job board fetch failed');
    }
    totals.boards += 1;
  }

  async function worker() {
    while (next < boards.length && clock() - began < budgetMs) await one(boards[next++]!);
  }
  await Promise.all(Array.from({ length: Math.min(deps.concurrency ?? 2, boards.length) }, worker));

  await db.withSystem('job boards: record the run', async (tx) => {
    await tx
      .insertInto('board_fetch_runs')
      .values({ started_at: startedAt, finished_at: new Date(), boards: totals.boards, failed_boards: totals.failed, jobs_seen: totals.seen, jobs_stored: totals.stored, jobs_closed: totals.closed })
      .execute();
    await tx.deleteFrom('board_fetch_runs').where('started_at', '<', new Date(startedAt.getTime() - 14 * 86_400_000)).execute();
  });
  log.info({ event: 'boards.run', ...totals }, 'job boards fetched');
  return totals.stored;
}
