import { createHash } from 'node:crypto';

import type { FactsSnapshot } from '../../pipeline/facts';
import { coreWords } from '../boards/autoRules';
import { matchCategories, type Category } from '../boards/rules';
import { BROAD_CATEGORY } from '../boards/seedCategories';
import { MATCH_METHOD, MATCH_REQUIREMENTS_VERSION, type MatchContext } from '../matchScore';

/**
 * Which board jobs a user is compared with (toreview §290). A user's categories come from the roles
 * they want, read the way category discovery reads them (seniority removed, then the category title
 * rules); with no wanted role, their latest role's title stands in. Location and workplace are left
 * to serving, where `splitPicks` hides clashes and says how many it hid: one rule, one place.
 */

export const POOL_MAX = 2_000;
export const KEEP_PER_USER = 300;
export const PER_COMPANY = 2;

export function categoriesFor(desiredRoles: readonly string[], facts: FactsSnapshot['facts'], categories: readonly Category[]): string[] {
  const roles = desiredRoles.map((r) => r.trim()).filter(Boolean);
  const latest = facts.roles[0]?.title?.trim();
  const titles = roles.length ? roles : latest ? [latest] : [];
  const out = new Set<string>();
  for (const role of titles) {
    const title = coreWords(role).join(' ');
    if (!title) continue;
    const slugs = matchCategories({ title, description: '' }, categories);
    // The broad software category only when nothing narrower fits this role: a frontend engineer is
    // compared with frontend jobs, not with every software job (toreview §291).
    const narrow = slugs.filter((s) => s !== BROAD_CATEGORY);
    for (const slug of narrow.length ? narrow : slugs) out.add(slug);
  }
  return [...out].sort();
}

/**
 * What a user's stored matches were computed from. A change here means a full rescore; the same
 * fingerprint means only new jobs are scored. Unrelated preferences (salary, notifications) are left
 * out: they change what serving hides, not the scores.
 */
export function fingerprintOf(ctx: MatchContext, categories: readonly string[]): string {
  const evidence = {
    roles: ctx.evidence.roles.map((r) => ({ id: r.id, skills: [...r.skills].sort(), start: r.start ?? null, end: r.end ?? null })),
    listed: [...ctx.evidence.listed].sort(),
  };
  const basis = JSON.stringify({ m: MATCH_METHOD, v: MATCH_REQUIREMENTS_VERSION, asOf: ctx.asOf, years: ctx.years, evidence, categories: [...categories].sort() });
  return createHash('sha256').update(basis).digest('hex');
}

/** At most `limit` per company, best first: a feed of one employer's twenty openings helps nobody. */
export function capPerCompany<T>(ranked: readonly T[], companyOf: (item: T) => string, limit = PER_COMPANY): T[] {
  const seen = new Map<string, number>();
  return ranked.filter((item) => {
    const key = companyOf(item).trim().toLowerCase();
    const n = seen.get(key) ?? 0;
    if (n >= limit) return false;
    seen.set(key, n + 1);
    return true;
  });
}

/** One list from several sources, the first copy of each apply URL kept. */
export function dedupeBy<T>(lists: readonly (readonly T[])[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const list of lists) {
    for (const item of list) {
      const key = keyOf(item);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}
