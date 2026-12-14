import { TAXONOMY } from '@nextkin/engines/datasets/taxonomy';
import { mentionsIn } from '@nextkin/engines/normalizer';
import { z } from 'zod';

/**
 * Sorting a board job into categories by rules, without a model (toreview §288). A category's rules
 * are data (`job_categories.rules`), so one is added or changed without a deploy. A job is in every
 * category it matches: a Java full stack job is full stack too.
 *
 * A rule matches when:
 * - every title group has one of its phrases in the title;
 * - no `titleNone` phrase is in the title;
 * - when given, a `descriptionLeadAny` phrase is in the description's opening;
 * - each skill group has one of its skills in the description, read through the shared taxonomy so
 *   "JavaScript" never counts as Java.
 */

const phrase = z.string().min(1).max(80);

export const categoryRuleSchema = z
  .object({
    titleGroups: z.array(z.array(phrase).min(1).max(40)).min(1).max(5),
    titleNone: z.array(phrase).max(60).optional(),
    descriptionLeadAny: z.array(phrase).min(1).max(20).optional(),
    skillGroups: z.array(z.array(z.string().min(1).max(80)).min(1).max(40)).max(5).optional(),
  })
  .strict();
export type CategoryRule = z.infer<typeof categoryRuleSchema>;
export const categoryRulesSchema = z.array(categoryRuleSchema).min(1).max(20);

export interface Category {
  slug: string;
  rules: CategoryRule[];
}

const LEAD_CHARS = 800;

/** Lowercase, punctuation to spaces, single-spaced, padded: phrases then match whole words. */
export function normalizeText(text: string): string {
  return ` ${text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s]|\.(?!\w)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

const has = (normalized: string, p: string) => normalized.includes(normalizeText(p));

export function ruleMatches(rule: CategoryRule, title: string, description: string, skills: () => Set<string>): boolean {
  const t = normalizeText(title);
  if (!rule.titleGroups.every((group) => group.some((p) => has(t, p)))) return false;
  if (rule.titleNone?.some((p) => has(t, p))) return false;
  if (rule.descriptionLeadAny && !rule.descriptionLeadAny.some((p) => has(normalizeText(description.slice(0, LEAD_CHARS)), p))) return false;
  if (rule.skillGroups) {
    const ids = skills();
    if (!rule.skillGroups.every((group) => group.some((id) => ids.has(id)))) return false;
  }
  return true;
}

/** The slugs of every category the job matches, in the order given. */
export function matchCategories(job: { title: string; description: string }, categories: readonly Category[]): string[] {
  let ids: Set<string> | null = null;
  // The taxonomy read is the slow part: only when a rule needs it, and only once.
  const skills = () => (ids ??= new Set(mentionsIn(TAXONOMY, job.description).map((m) => m.skillId)));
  return categories.filter((c) => c.rules.some((rule) => ruleMatches(rule, job.title, job.description, skills))).map((c) => c.slug);
}
