import { annualUsd, POSTED_WITHIN_MS, searchWords } from '@nextkin/shared/jobs/filters';
import type { JobFilters, JobSort } from '@nextkin/shared/models/job';
import { sql, type RawBuilder, type SqlBool } from 'kysely';

import type { Tx } from '../../db/database';
import type { NormalizedJob } from '../types';
import { toNormalizedJob, type StoredBoardJob } from './listing';
import { countryOf } from './place';

/**
 * Searching every open board job in the database (audit H11; toreview §324). Search used to take the
 * newest 200 jobs that matched the words and apply the other filters to those in memory, so a filter
 * could come back empty, and the count wrong, with thousands of fitting jobs stored. The worker now
 * writes each job's words and filter facts on its row (`searchFacts`, run beside the matching
 * reading), and a search filters, counts, sorts and pages in SQL. The rules are `matchesFilters`'s.
 */

/** Move it when `searchFacts` changes: the worker then reads every open job again. 0 marks a changed job. */
export const SEARCH_VERSION = 1;
const MAX_TOKENS = 400;

/** What a job's row says to a search, from the listing the apps show. */
export function searchFacts(job: NormalizedJob, categories: readonly string[]) {
  const words = searchWords([job.title, job.company, job.location, job.remote === 'remote' ? 'remote' : '', ...categories, ...job.tags].join(' '), { all: true });
  const { salary } = job;
  const usd = (amount: number | undefined) => (salary && amount != null ? Math.round(annualUsd(amount, salary)) : null);
  return {
    search: sql<string>`array_to_tsvector(${sql.val([...new Set(words)].slice(0, MAX_TOKENS))}::text[])`,
    search_version: SEARCH_VERSION,
    experience_level: job.experienceLevel,
    workplace: job.remote,
    // One end stated stands for both, as the filter reads it.
    pay_min_usd: usd(salary?.min ?? salary?.max),
    pay_max_usd: usd(salary?.max ?? salary?.min),
    skills: job.tags.map((tag) => tag.toLowerCase()),
  };
}

let everyJobRead = false;
/**
 * Whether the stored jobs can answer a search: none has waited an hour for its first reading. Jobs
 * stored before this existed are read in the worker's minute runs; until then search works as before.
 */
export async function boardSearchReady(tx: Tx): Promise<boolean> {
  if (everyJobRead) return true;
  const waiting = await tx
    .selectFrom('board_jobs')
    .select('id')
    .where('closed_at', 'is', null)
    .where('search_version', 'is', null)
    .where('added_at', '<', sql<Date>`now() - interval '1 hour'`)
    .limit(1)
    .executeTakeFirst();
  everyJobRead = !waiting;
  return everyJobRead;
}

const like = (text: string) => `%${text.toLowerCase().replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
/** A word as a prefix, so "design" finds "designer"; a lone letter ("C", "R") only as itself. */
const wordQuery = (word: string) => `'${word.replace(/['\\]/g, (m) => m + m)}'${word.length > 1 ? ':*' : ''}`;
const postedAt = sql<Date>`coalesce(j.posted_at, j.first_seen_at)`;
const lowered = (values: readonly string[]) => sql.val(values.map((v) => v.trim().toLowerCase()));

export interface BoardSearch {
  userId: string;
  filters: JobFilters;
  /** Browsing with no words keeps to the roles the person wants; null looks everywhere. */
  categories: readonly string[] | null;
  now?: Date;
}

function conditions({ filters, categories, now = new Date() }: BoardSearch): RawBuilder<SqlBool>[] {
  const where: RawBuilder<SqlBool>[] = [sql`j.closed_at is null`];
  const words = searchWords(filters.query ?? '');
  if (words.length) where.push(sql`j.search @@ ${words.map(wordQuery).join(' & ')}::tsquery`);
  // Words that hold nothing to look for ("???") find nothing, rather than every job.
  else if (filters.query?.trim()) where.push(sql`false`);
  if (categories) where.push(sql`j.categories && ${sql.val([...categories])}::text[]`);
  if (filters.locations.length)
    where.push(sql`(${sql.join(filters.locations.map((place) => {
      const country = countryOf(place);
      return sql`(lower(j.location) like ${like(place.trim())}${country && !/,/.test(place) ? sql` or j.country = ${country}` : sql``}${/\bremote\b/i.test(place) ? sql` or j.workplace = 'remote'` : sql``})`;
    }), sql` or `)})`);
  if (filters.companies.length) where.push(sql`lower(c.name) = any(${lowered(filters.companies)}::text[])`);
  if (filters.remote.length) where.push(sql`j.workplace = any(${sql.val([...filters.remote])}::text[])`);
  if (filters.employmentTypes.length) where.push(sql`j.employment_type = any(${sql.val([...filters.employmentTypes])}::text[])`);
  if (filters.experienceLevels.length) where.push(sql`j.experience_level = any(${sql.val([...filters.experienceLevels])}::text[])`);
  if (filters.salaryMin != null || filters.salaryMax != null) where.push(sql`j.pay_max_usd is not null`);
  if (filters.salaryMin != null) where.push(sql`j.pay_max_usd >= ${filters.salaryMin}`);
  if (filters.salaryMax != null) where.push(sql`j.pay_min_usd <= ${filters.salaryMax}`);
  if (filters.postedWithin) where.push(sql`${postedAt} >= ${new Date(now.getTime() - POSTED_WITHIN_MS[filters.postedWithin])}`);
  if (filters.tags.length) where.push(sql`j.skills && ${lowered(filters.tags)}::text[]`);
  return where;
}

/** Most relevant: jobs whose title holds more of the words, then the person's own best matches, then the newest. */
function order(sort: JobSort, filters: JobFilters): RawBuilder<unknown> {
  const newest = sql`${postedAt} desc, j.id`;
  if (sort === 'recent') return newest;
  if (sort === 'salary') return sql`j.pay_max_usd desc nulls last, ${newest}`;
  const words = searchWords(filters.query ?? '');
  const inTitle = words.length ? sql`(${sql.join(words.map((w) => sql`(lower(j.title) like ${like(w)})::int`), sql` + `)}) desc, ` : sql``;
  return sql`${inTitle}m.sort_key desc nulls last, ${newest}`;
}

export async function countBoardJobs(tx: Tx, search: BoardSearch): Promise<number> {
  const { rows } = await sql<{ n: number }>`
    select count(*)::int as n from app.board_jobs j join app.job_board_companies c on c.id = j.company_id
    where ${sql.join(conditions(search), sql` and `)}`.execute(tx);
  return rows[0]?.n ?? 0;
}

/** One page of the search, in order, `offset` jobs in. */
export async function searchBoardJobs(tx: Tx, search: BoardSearch, sort: JobSort, offset: number, limit: number): Promise<NormalizedJob[]> {
  const { rows } = await sql<StoredBoardJob>`
    select j.source_job_id, j.apply_url, j.apply_url_hash, j.title, j.department, j.location, j.country, j.remote, j.employment_type,
      j.description, j.categories, j.posted_at, j.first_seen_at, c.name as company_name, c.source, c.token
    from app.board_jobs j
    join app.job_board_companies c on c.id = j.company_id
    left join app.user_job_matches m on m.board_job_id = j.id and m.user_id = ${search.userId}
    where ${sql.join(conditions(search), sql` and `)}
    order by ${order(sort, search.filters)}
    limit ${limit} offset ${offset}`.execute(tx);
  return rows.map((row, index) => toNormalizedJob(row, offset + index));
}

/** Every open board job at one employer, newest first. */
export async function boardJobsAt(tx: Tx, company: string, limit: number): Promise<NormalizedJob[]> {
  const { rows } = await sql<StoredBoardJob>`
    select j.source_job_id, j.apply_url, j.apply_url_hash, j.title, j.department, j.location, j.country, j.remote, j.employment_type,
      j.description, j.categories, j.posted_at, j.first_seen_at, c.name as company_name, c.source, c.token
    from app.board_jobs j join app.job_board_companies c on c.id = j.company_id
    where j.closed_at is null and lower(c.name) = ${company.trim().toLowerCase()}
    order by ${postedAt} desc, j.id limit ${limit}`.execute(tx);
  return rows.map((row, index) => toNormalizedJob(row, index));
}
