import { matchCategories, normalizeText, type Category, type CategoryRule } from './rules';

/**
 * A category from a desired role, by rules (owner, 2026-12-14: categories grow on their own as users
 * arrive; toreview §288). "Senior Data Engineer" becomes `data-engineer`, matching titles with "data"
 * and one of engineer/developer/engineering, and not director/head of/recruiter titles. Synonyms
 * cover the common spellings (front end, frontend, front-end). A role that is only a generic noun
 * ("Engineer") or empty after seniority is removed makes no category: it would match everything.
 */

const SENIORITY = new Set([
  'senior', 'sr', 'junior', 'jr', 'lead', 'staff', 'principal', 'associate', 'entry', 'level', 'mid', 'graduate',
  'i', 'ii', 'iii', 'iv', '1', '2', '3', 'intern', 'trainee', 'fresher',
]);

/** Multi-word concepts first, then single words. Each concept matches any of its phrases. */
const CONCEPTS: readonly { match: string[]; phrases: string[] }[] = [
  { match: ['front end', 'frontend'], phrases: ['front end', 'frontend'] },
  { match: ['back end', 'backend'], phrases: ['back end', 'backend'] },
  { match: ['full stack', 'fullstack'], phrases: ['full stack', 'fullstack'] },
  { match: ['machine learning', 'ml'], phrases: ['machine learning', 'ml'] },
  { match: ['quality assurance', 'qa'], phrases: ['quality assurance', 'qa'] },
  { match: ['site reliability', 'sre'], phrases: ['site reliability', 'sre'] },
  { match: ['dev ops', 'devops'], phrases: ['devops', 'dev ops'] },
  { match: ['engineer', 'developer', 'engineering', 'programmer'], phrases: ['engineer', 'developer', 'engineering', 'programmer'] },
];

const GENERIC = new Set(['engineer', 'developer', 'engineering', 'programmer', 'specialist', 'consultant', 'professional', 'expert']);
const DEFAULT_NONE = ['director', 'head of', 'vp', 'vice president', 'recruiter', 'recruiting', 'manager', 'sales', 'account executive', 'marketing'];
const UPPER = new Set(['ui', 'ux', 'qa', 'ml', 'ai', 'sre', 'ios', 'api', 'sql', 'aws', 'gcp', 'sdet', 'hr', 'it', 'seo', 'crm', 'erp', 'sap', 'bi']);

export interface AutoCategory {
  slug: string;
  label: string;
  rules: CategoryRule[];
}

/** The role's words with seniority removed, as normalized tokens. */
export function coreWords(role: string): string[] {
  return normalizeText(role)
    .trim()
    .split(' ')
    .filter((w) => w && !SENIORITY.has(w));
}

export function rulesForRole(role: string): AutoCategory | null {
  const words = coreWords(role);
  if (words.length === 0 || words.length > 6) return null;
  const text = ` ${words.join(' ')} `;
  const groups: string[][] = [];
  let rest = text;
  for (const concept of CONCEPTS) {
    const hit = concept.match.find((m) => rest.includes(` ${m} `));
    if (!hit) continue;
    groups.push(concept.phrases);
    rest = rest.replace(` ${hit} `, ' ');
  }
  for (const word of rest.trim().split(' ').filter(Boolean)) groups.push([word]);
  if (groups.every((g) => g.every((p) => GENERIC.has(p)))) return null;

  const none = DEFAULT_NONE.filter((p) => !text.includes(` ${p} `));
  const slug = words.join('-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
  if (!slug) return null;
  const label = words.map((w) => (UPPER.has(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ').slice(0, 120);
  return { slug, label, rules: [{ titleGroups: groups, ...(none.length ? { titleNone: none } : {}) }] };
}

/** Whether an existing category already takes the role's own title (seniority removed). */
export function coveredBy(role: string, categories: readonly Category[]): boolean {
  const title = coreWords(role).join(' ');
  return title.length > 0 && matchCategories({ title, description: '' }, categories).length > 0;
}
