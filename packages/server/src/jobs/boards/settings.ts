import { z } from 'zod';

import type { Tx } from '../../db/database';
import { categoryRulesSchema, type Category } from './rules';

/** The job-board settings in `app_settings` `jobs.boards` (toreview §288), with safe defaults. */
export const boardSettingsSchema = z.object({
  /** How many active users must want a role before it becomes a category on its own. */
  categoryMinUsers: z.number().int().min(1).max(1000).default(2),
  /** Every board is fetched once per this many hours. */
  cycleHours: z.number().int().min(1).max(168).default(12),
});
export type BoardSettings = z.infer<typeof boardSettingsSchema>;

export async function readBoardSettings(tx: Tx): Promise<BoardSettings> {
  const row = await tx.selectFrom('app_settings').select('value').where('key', '=', 'jobs.boards').executeTakeFirst();
  const parsed = boardSettingsSchema.safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : boardSettingsSchema.parse({});
}

/** Enabled categories with valid rules; a category whose rules don't parse is skipped, not fatal. */
export async function enabledCategories(tx: Tx): Promise<(Category & { label: string })[]> {
  const rows = await tx.selectFrom('job_categories').select(['slug', 'label', 'rules']).where('enabled', '=', true).orderBy('created_at').execute();
  return rows.flatMap((row) => {
    const rules = categoryRulesSchema.safeParse(row.rules);
    return rules.success ? [{ slug: row.slug, label: row.label, rules: rules.data }] : [];
  });
}
