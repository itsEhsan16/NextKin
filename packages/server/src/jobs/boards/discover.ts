import { sql } from 'kysely';

import type { Database, Tx } from '../../db/database';
import type { Logger } from '../../observability/logger';
import { coreWords, coveredBy, rulesForRole } from './autoRules';
import { type Category } from './rules';
import { enabledCategories, readBoardSettings } from './settings';

/**
 * Categories from what users want (owner, 2026-12-14; toreview §288). Once a day the desired roles
 * of users active in the last 30 days are counted, normalized (seniority removed, so "Senior Data
 * Engineer" and "data engineer" are one role), and each role that enough users want and no category
 * covers becomes an `auto` category. Its jobs arrive as each board comes round in its cycle.
 */

const ACTIVE_DAYS = 30;
const MAX_NEW_PER_RUN = 10;

export interface RoleDemand {
  /** The normalized role, e.g. "data engineer". */
  role: string;
  /** The most common way users wrote it. */
  example: string;
  users: number;
}

/** Desired roles across active users, most wanted first. Counts people, not mentions. */
export async function roleDemand(tx: Tx, now: Date): Promise<RoleDemand[]> {
  const since = new Date(now.getTime() - ACTIVE_DAYS * 86_400_000);
  const rows = await sql<{ user_id: string; role: string }>`
    SELECT DISTINCT p.user_id, trim(r.role) AS role
    FROM app.profiles p
    CROSS JOIN LATERAL jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(p.preferences -> 'desiredRoles') = 'array' THEN p.preferences -> 'desiredRoles' ELSE '[]'::jsonb END
    ) AS r(role)
    WHERE length(trim(r.role)) BETWEEN 2 AND 80
      AND EXISTS (SELECT 1 FROM app.activity a WHERE a.user_id = p.user_id AND a.created_at >= ${since})
    LIMIT 50000
  `.execute(tx);

  const byRole = new Map<string, { users: Set<string>; spellings: Map<string, number> }>();
  for (const { user_id, role } of rows.rows) {
    const key = coreWords(role).join(' ');
    if (!key) continue;
    const entry = byRole.get(key) ?? { users: new Set(), spellings: new Map() };
    entry.users.add(user_id);
    entry.spellings.set(role, (entry.spellings.get(role) ?? 0) + 1);
    byRole.set(key, entry);
  }
  return [...byRole.entries()]
    .map(([role, e]) => ({ role, example: [...e.spellings.entries()].sort((a, b) => b[1] - a[1])[0]![0], users: e.users.size }))
    .sort((a, b) => b.users - a.users || a.role.localeCompare(b.role));
}

/** The roles no enabled category covers, most wanted first. */
export function uncovered(demand: readonly RoleDemand[], categories: readonly Category[]): RoleDemand[] {
  return demand.filter((d) => !coveredBy(d.role, categories));
}

export async function runCategoryDiscovery(db: Database, log: Logger, now = new Date()): Promise<number> {
  return db.withSystem('job boards: categories from desired roles', async (tx) => {
    const settings = await readBoardSettings(tx);
    const demand = await roleDemand(tx, now);
    const categories = await enabledCategories(tx);
    // A switched-off category still owns its slug: discovery never brings back what staff turned off.
    const taken = new Set((await tx.selectFrom('job_categories').select('slug').execute()).map((r) => r.slug));

    let created = 0;
    for (const want of uncovered(demand, categories)) {
      if (want.users < settings.categoryMinUsers || created >= MAX_NEW_PER_RUN) break;
      const auto = rulesForRole(want.role);
      if (!auto || taken.has(auto.slug)) continue;
      await tx
        .insertInto('job_categories')
        .values({ slug: auto.slug, label: auto.label, rules: JSON.stringify(auto.rules), origin: 'auto', users_wanting: want.users })
        .onConflict((oc) => oc.column('slug').doNothing())
        .execute();
      taken.add(auto.slug);
      categories.push({ slug: auto.slug, label: auto.label, rules: auto.rules });
      created += 1;
      log.info({ event: 'boards.category_created', slug: auto.slug, users: want.users }, 'a job category was created from users’ desired roles');
    }

    // Keep every category's demand current for the admin page.
    for (const category of categories) {
      const users = demand.filter((d) => coveredBy(d.role, [category])).reduce((sum, d) => sum + d.users, 0);
      await tx.updateTable('job_categories').set({ users_wanting: users }).where('slug', '=', category.slug).where('users_wanting', '<>', users).execute();
    }
    return created;
  });
}
