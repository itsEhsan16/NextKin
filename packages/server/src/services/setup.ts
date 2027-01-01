import { sql } from 'kysely';

import type { Database } from '../db/database';

/**
 * Whether the web should open setup for this person (audit H13): nothing to work from yet, neither a
 * resume nor a role they want, and never offered before. Offering it and noting that it was offered
 * are one statement, so setup opens once however often they sign in; "Skip for now" needs no call.
 * The mark sits in `profiles.preferences` beside `resumeSync`.
 */
export async function offerSetup(db: Database, userId: string): Promise<boolean> {
  const offered = await db.withUser({ userId, role: 'user' }, (tx) =>
    tx
      .updateTable('profiles')
      .set({ preferences: sql`coalesce(preferences, '{}'::jsonb) || jsonb_build_object('setupOfferedAt', now())` })
      .where('user_id', '=', userId)
      .where(sql<boolean>`coalesce(preferences, '{}'::jsonb) -> 'setupOfferedAt' IS NULL`)
      .where(sql<boolean>`coalesce(jsonb_array_length(preferences -> 'desiredRoles'), 0) = 0`)
      .where(({ not, exists, selectFrom }) => not(exists(selectFrom('resumes').select('resumes.id').where('resumes.user_id', '=', userId))))
      .returning('user_id')
      .executeTakeFirst(),
  );
  return offered !== undefined;
}
