import type { Requirement } from '@nextkin/engines/requirements';
import { sql } from 'kysely';

import type { Database, Tx } from '../../db/database';
import type { Logger } from '../../observability/logger';
import { loadFacts } from '../../pipeline/facts';
import { jobPreferences } from '../../services/profileRead';
import { toNormalizedJob, type StoredBoardJob } from '../boards/listing';
import { SEARCH_VERSION, searchFacts } from '../boards/search';
import type { Category } from '../boards/rules';
import { enabledCategories } from '../boards/settings';
import { contextFromFacts, matchRequirements, MATCH_REQUIREMENTS_VERSION, scoreFromRequirements } from '../matchScore';
import { categoriesFor, fingerprintOf, KEEP_PER_USER, POOL_MAX } from './candidates';

/**
 * The matching run (toreview §290), a maintenance job every minute. It does two things, in order:
 * 1. reads what each new board job asks for, once, and stores it on the job (the user-independent
 *    half of the match score), up to READ_BATCH a run;
 * 2. takes the users that are due (active in the last 30 days, with a profile) and scores the open
 *    board jobs in their categories against their profile, storing their best KEEP_PER_USER.
 * A user whose profile, categories or matcher changed is fully rescored; otherwise only jobs added
 * since their watermark are, and at least once a day everything is (reopened jobs, missed edges).
 * Each user is its own transaction, so one bad profile neither blocks nor rolls back the rest. No
 * model call anywhere: every number keeps its basis (G16).
 */

const READ_BATCH = 500;
const USERS_PER_RUN = 200;
const ACTIVE_DAYS = 30;
const DUE_EVERY_MS = 60 * 60 * 1000;
const FULL_EVERY_MS = 24 * 60 * 60 * 1000;
const RETRY_AFTER_MS = 15 * 60 * 1000;
const INSERT_CHUNK = 500;

export interface MatchingRunDeps {
  db: Database;
  log: Logger;
  now?: Date;
  /** Stop starting new users after this long (default 30 s). */
  budgetMs?: number;
  /** Only these users (tests). */
  userIds?: readonly string[];
}

export interface MatchingRunResult {
  requirementsRead: number;
  users: number;
  full: number;
  incremental: number;
  jobsScored: number;
  failed: number;
}

const BOARD_COLUMNS = [
  'j.id',
  'j.source_job_id',
  'j.apply_url',
  'j.apply_url_hash',
  'j.title',
  'j.department',
  'j.location',
  'j.country',
  'j.remote',
  'j.employment_type',
  'j.description',
  'j.categories',
  'j.posted_at',
  'j.first_seen_at',
  'c.name as company_name',
  'c.source',
  'c.token',
] as const;

/** Step 1: what each open job asks for and says to a search, read once and kept (redone when a reading's version moves). */
export async function readJobRequirements(db: Database, limit = READ_BATCH): Promise<number> {
  return db.withSystem('job matching: read what board jobs ask for', async (tx) => {
    const rows = await tx
      .selectFrom('board_jobs as j')
      .innerJoin('job_board_companies as c', 'c.id', 'j.company_id')
      .select(BOARD_COLUMNS)
      .where('j.closed_at', 'is', null)
      .where((eb) => eb.or([eb('j.match_requirements', 'is', null), eb('j.match_requirements_version', '<>', MATCH_REQUIREMENTS_VERSION), eb('j.search_version', 'is', null), eb('j.search_version', '<>', SEARCH_VERSION)]))
      .orderBy('j.added_at')
      .limit(limit)
      .execute();
    for (const row of rows) {
      const listing = toNormalizedJob(row as StoredBoardJob, 0);
      const requirements = matchRequirements(listing);
      await tx
        .updateTable('board_jobs')
        .set({ match_requirements: JSON.stringify(requirements), match_requirements_version: MATCH_REQUIREMENTS_VERSION, ...searchFacts(listing, row.categories) })
        .where('id', '=', row.id)
        .execute();
    }
    return rows.length;
  });
}

async function dueUsers(db: Database, now: Date, only?: readonly string[]): Promise<string[]> {
  const since = new Date(now.getTime() - ACTIVE_DAYS * 86_400_000);
  return db.withSystem('job matching: users due', async (tx) => {
    let q = tx
      .selectFrom('profiles as p')
      .innerJoin('users as u', 'u.id', 'p.user_id')
      .leftJoin('user_match_state as s', 's.user_id', 'p.user_id')
      .select('p.user_id')
      .where('u.status', '=', 'active')
      .where('u.deletion_requested_at', 'is', null)
      .where((eb) => eb.or([eb('s.user_id', 'is', null), eb('s.due_at', '<=', now)]))
      .where((eb) => eb.exists(eb.selectFrom('activity as a').select(sql`1`.as('one')).whereRef('a.user_id', '=', 'p.user_id').where('a.created_at', '>=', since)));
    if (only) q = q.where('p.user_id', 'in', only.length ? [...only] : ['00000000-0000-0000-0000-000000000000']);
    const rows = await q.orderBy(sql`s.due_at nulls first`).limit(USERS_PER_RUN).execute();
    return rows.map((r) => r.user_id);
  });
}

interface UserOutcome {
  mode: 'full' | 'incremental' | 'none';
  scored: number;
}

const isRequirements = (value: unknown): value is Requirement[] => Array.isArray(value);

/** Step 2 for one user, in one transaction. */
export async function matchUser(tx: Tx, userId: string, categories: readonly Category[], now: Date): Promise<UserOutcome> {
  const snapshot = await loadFacts(tx, userId);
  const profile = await tx.selectFrom('profiles').select('preferences').where('user_id', '=', userId).executeTakeFirst();
  const ctx = contextFromFacts(snapshot, now);
  const slugs = categoriesFor(jobPreferences(profile?.preferences).desiredRoles, snapshot.facts, categories);
  const fingerprint = fingerprintOf(ctx, slugs);
  const state = await tx.selectFrom('user_match_state').selectAll().where('user_id', '=', userId).executeTakeFirst();
  const dueAt = new Date(now.getTime() + DUE_EVERY_MS);

  const saveState = (values: { watermark: Date | null; full: boolean; scored: number }) =>
    tx
      .insertInto('user_match_state')
      .values({ user_id: userId, fingerprint, categories: slugs, watermark: values.watermark, matched_at: now, full_at: values.full ? now : (state?.full_at ?? now), due_at: dueAt, jobs_scored: values.scored })
      .onConflict((oc) =>
        oc.column('user_id').doUpdateSet({
          fingerprint,
          categories: slugs,
          watermark: values.watermark,
          matched_at: now,
          full_at: values.full ? now : (state?.full_at ?? now),
          due_at: dueAt,
          jobs_scored: values.scored,
        }),
      )
      .execute();

  // Nothing to compare with: no profile to score, or no category the user wants.
  if (!ctx.hasProfile || slugs.length === 0) {
    await tx.deleteFrom('user_job_matches').where('user_id', '=', userId).execute();
    await saveState({ watermark: null, full: true, scored: 0 });
    return { mode: 'none', scored: 0 };
  }

  const full = !state || state.fingerprint !== fingerprint || state.watermark === null || now.getTime() - new Date(state.full_at).getTime() >= FULL_EVERY_MS;
  const inCategories = sql<boolean>`categories && ${sql.val(slugs)}::text[]`;
  let pool = tx
    .selectFrom('board_jobs')
    .select(['id', 'added_at', 'match_requirements'])
    .where('closed_at', 'is', null)
    .where(inCategories)
    .where('match_requirements_version', '=', MATCH_REQUIREMENTS_VERSION);
  if (!full) pool = pool.where('added_at', '>', state!.watermark!);
  const jobs = await pool.orderBy('added_at', 'desc').limit(POOL_MAX).execute();

  const rows = jobs.flatMap((job) => {
    if (!isRequirements(job.match_requirements)) return [];
    const match = scoreFromRequirements(job.match_requirements, { descriptionKind: 'full' }, ctx);
    if (!match) return [];
    return [
      {
        user_id: userId,
        board_job_id: job.id,
        sort_key: match.sortKey,
        score: match.matchScore ?? null,
        band: match.matchBand ?? null,
        required_met: match.matchBasis.requiredMet,
        required_total: match.matchBasis.requiredTotal,
        computed_at: now,
      },
    ];
  });

  if (full) await tx.deleteFrom('user_job_matches').where('user_id', '=', userId).execute();
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    await tx
      .insertInto('user_job_matches')
      .values(rows.slice(i, i + INSERT_CHUNK))
      .onConflict((oc) =>
        oc.columns(['user_id', 'board_job_id']).doUpdateSet((eb) => ({
          sort_key: eb.ref('excluded.sort_key'),
          score: eb.ref('excluded.score'),
          band: eb.ref('excluded.band'),
          required_met: eb.ref('excluded.required_met'),
          required_total: eb.ref('excluded.required_total'),
          computed_at: eb.ref('excluded.computed_at'),
        })),
      )
      .execute();
  }

  // Keep the best KEEP_PER_USER open jobs; a closed job's row goes too.
  await sql`
    DELETE FROM app.user_job_matches m
    WHERE m.user_id = ${userId}
      AND m.board_job_id NOT IN (
        SELECT k.board_job_id FROM app.user_job_matches k
        JOIN app.board_jobs j ON j.id = k.board_job_id AND j.closed_at IS NULL
        WHERE k.user_id = ${userId}
        ORDER BY k.sort_key DESC, k.board_job_id
        LIMIT ${KEEP_PER_USER}
      )
  `.execute(tx);

  // The watermark moves to the newest job scored, but never past a job in these categories that is
  // still waiting to be read: that one is scored on a later run, not skipped.
  const newest = jobs.reduce<Date | null>((max, j) => (max && max >= j.added_at ? max : j.added_at), full ? null : state!.watermark);
  const unread = await tx
    .selectFrom('board_jobs')
    .select((eb) => eb.fn.min('added_at').as('first'))
    .where('closed_at', 'is', null)
    .where(inCategories)
    .where((eb) => eb.or([eb('match_requirements', 'is', null), eb('match_requirements_version', '<>', MATCH_REQUIREMENTS_VERSION)]))
    .executeTakeFirst();
  const firstUnread = unread?.first ? new Date(new Date(unread.first).getTime() - 1) : null;
  const watermark = newest && firstUnread && firstUnread < newest ? firstUnread : (newest ?? firstUnread ?? now);

  await saveState({ watermark, full, scored: rows.length });
  return { mode: full ? 'full' : 'incremental', scored: rows.length };
}

export async function runJobMatching(deps: MatchingRunDeps): Promise<number> {
  return (await runJobMatchingDetailed(deps)).users;
}

export async function runJobMatchingDetailed({ db, log, now = new Date(), budgetMs = 30_000, userIds }: MatchingRunDeps): Promise<MatchingRunResult> {
  const started = Date.now();
  const result: MatchingRunResult = { requirementsRead: 0, users: 0, full: 0, incremental: 0, jobsScored: 0, failed: 0 };
  result.requirementsRead = await readJobRequirements(db);

  const categories = await db.withSystem('job matching: categories', (tx) => enabledCategories(tx));
  const users = await dueUsers(db, now, userIds);
  for (const userId of users) {
    if (Date.now() - started > budgetMs) break;
    try {
      const outcome = await db.withSystem('job matching: one user', (tx) => matchUser(tx, userId, categories, now));
      result.users++;
      result.jobsScored += outcome.scored;
      if (outcome.mode === 'full') result.full++;
      if (outcome.mode === 'incremental') result.incremental++;
    } catch (error) {
      result.failed++;
      log.warn({ event: 'matching.user_failed', err: error instanceof Error ? error.message : String(error) }, 'matching one user failed; retried later');
      // Push this user back so one broken profile doesn't hold the front of the queue.
      await db
        .withSystem('job matching: retry later', (tx) =>
          tx
            .insertInto('user_match_state')
            .values({ user_id: userId, fingerprint: 'failed', due_at: new Date(now.getTime() + RETRY_AFTER_MS) })
            .onConflict((oc) => oc.column('user_id').doUpdateSet({ due_at: new Date(now.getTime() + RETRY_AFTER_MS) }))
            .execute(),
        )
        .catch(() => undefined);
    }
  }

  const ms = Date.now() - started;
  if (result.requirementsRead || result.users || result.failed) {
    log.info({ event: 'matching.run', ...result, ms }, 'job matching ran');
  }
  if (ms > budgetMs * 1.5) log.warn({ event: 'matching.over_budget', ms, budgetMs }, 'job matching ran past its budget');
  return result;
}
