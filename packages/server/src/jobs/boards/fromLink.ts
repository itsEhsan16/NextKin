import { sql } from 'kysely';

import type { Database } from '../../db/database';
import { boardOfLink } from './sources';

/**
 * A candidate's job link on a Greenhouse, Lever or Ashby board names a company whose whole board we
 * can fetch (toreview §288). The board is added switched off and due now; the next fetch run tests
 * it and switches it on only if it has jobs. Nothing about the candidate is stored with it.
 */
export async function offerBoardFromLink(db: Database, url: URL | string): Promise<boolean> {
  const board = boardOfLink(typeof url === 'string' ? url : url.href);
  if (!board) return false;
  const name = board.token.replace(/[-_.]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const row = await db.withSystem('job boards: a board from a job link', (tx) =>
    tx
      .insertInto('job_board_companies')
      .values({ source: board.source, token: board.token, name, origin: 'link', enabled: false, next_fetch_at: sql<Date>`now()` })
      .onConflict((oc) => oc.columns(['source', 'token']).doNothing())
      .returning('id')
      .executeTakeFirst(),
  );
  return row !== undefined;
}
