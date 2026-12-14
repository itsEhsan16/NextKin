import { sql } from 'kysely';

import type { Database } from '../../db/database';
import type { JobProvider, ProviderQuery } from '../types';
import { countryOf } from './place';
import { toNormalizedJob, type StoredBoardJob } from './listing';

/**
 * The `boards` job provider (toreview §288): our own store of open board jobs, fetched from public
 * company boards by the worker. It needs no key and makes no outbound call, so it can run in every
 * adapter. It filters on its side: each query word must be in the title or a category, and a
 * location matches the location text, the country it names, or "remote".
 */

/**
 * One answer is the whole of a search: the jobs service asks only page 1 and pages the result
 * itself, so a page of 20 capped every search at the 20 newest jobs (toreview §296).
 */
const PAGE = 200;
const MAX_WORDS = 6;

export function createBoardsProvider(db: Database): JobProvider {
  return {
    name: 'boards',
    capabilities: { fullDescription: true, salary: false, directApply: true, filters: ['query', 'location'] },
    ttlHours: 24,
    async search(query: ProviderQuery) {
      const words = (query.query ?? '')
        .toLowerCase()
        .split(/[^a-z0-9+#.]+/)
        .filter((w) => w.length >= 2)
        .slice(0, MAX_WORDS);
      const location = query.location?.trim().toLowerCase();
      const country = location ? countryOf(location) : null;
      const rows = await db.withAnonymous((tx) => {
        let q = tx
          .selectFrom('board_jobs as j')
          .innerJoin('job_board_companies as c', 'c.id', 'j.company_id')
          .select([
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
          ])
          .where('j.closed_at', 'is', null);
        for (const word of words) {
          const like = `%${word.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
          q = q.where((eb) => eb.or([eb(sql`lower(j.title)`, 'like', like), eb(sql`array_to_string(j.categories, ' ')`, 'like', like)]));
        }
        if (location) {
          const like = `%${location.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
          q = q.where((eb) =>
            eb.or([
              eb(sql`lower(j.location)`, 'like', like),
              ...(country ? [eb('j.country', '=', country)] : []),
              ...(/remote/.test(location) ? [eb('j.remote', '=', true)] : []),
            ]),
          );
        }
        return q
          .orderBy(sql`coalesce(j.posted_at, j.first_seen_at)`, 'desc')
          .limit(PAGE)
          .offset((Math.max(1, query.page) - 1) * PAGE)
          .execute();
      });
      return rows.map((row, index) => toNormalizedJob(row as StoredBoardJob, index));
    },
  };
}
