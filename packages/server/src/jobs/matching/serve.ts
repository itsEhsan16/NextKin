import { sql } from 'kysely';

import type { Tx } from '../../db/database';
import { toNormalizedJob, type StoredBoardJob } from '../boards/listing';
import type { NormalizedJob } from '../types';

/**
 * Reading stored matches back (toreview §290), as the user: their own `user_job_matches` rows
 * (owner RLS) over open board jobs (readable by everyone while open).
 */

const COLUMNS = [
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

export interface StoredMatchListing {
  normalized: NormalizedJob;
  rank: number;
}

/** The user's best stored board matches, best first; open jobs only. */
export async function storedBoardMatches(tx: Tx, userId: string, limit: number, since?: Date): Promise<StoredMatchListing[]> {
  let q = tx
    .selectFrom('user_job_matches as m')
    .innerJoin('board_jobs as j', 'j.id', 'm.board_job_id')
    .innerJoin('job_board_companies as c', 'c.id', 'j.company_id')
    .select(COLUMNS)
    .where('m.user_id', '=', userId)
    .where('j.closed_at', 'is', null);
  if (since) q = q.where(sql<Date>`coalesce(j.posted_at, j.first_seen_at)`, '>=', since);
  const rows = await q.orderBy('m.sort_key', 'desc').orderBy(sql`coalesce(j.posted_at, j.first_seen_at)`, 'desc').limit(limit).execute();
  return rows.map((row, index) => ({ normalized: toNormalizedJob(row as StoredBoardJob, index), rank: index }));
}

/** An open board job by the id the apps carry, for a job shown in matches but never searched for. */
export async function boardListingById(tx: Tx, id: string): Promise<NormalizedJob | null> {
  const row = await tx
    .selectFrom('board_jobs as j')
    .innerJoin('job_board_companies as c', 'c.id', 'j.company_id')
    .select(COLUMNS)
    .where((eb) => eb(sql`app.job_id_of(j.apply_url_hash)`, '=', id))
    .where('j.closed_at', 'is', null)
    .executeTakeFirst();
  return row ? toNormalizedJob(row as StoredBoardJob, 0) : null;
}

/** New strong or good stored matches since a time, for the daily alert. */
export async function freshStoredMatches(tx: Tx, userId: string, since: Date, limit: number): Promise<NormalizedJob[]> {
  const rows = await tx
    .selectFrom('user_job_matches as m')
    .innerJoin('board_jobs as j', 'j.id', 'm.board_job_id')
    .innerJoin('job_board_companies as c', 'c.id', 'j.company_id')
    .select(COLUMNS)
    .where('m.user_id', '=', userId)
    .where('j.closed_at', 'is', null)
    .where('j.added_at', '>=', since)
    .where('m.band', 'in', ['strong', 'good'])
    .orderBy('m.sort_key', 'desc')
    .limit(limit)
    .execute();
  return rows.map((row, index) => toNormalizedJob(row as StoredBoardJob, index));
}
