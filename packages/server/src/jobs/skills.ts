import { TAXONOMY } from '@nextkin/engines/datasets/taxonomy';
import { mentionsIn, resolveSkill } from '@nextkin/engines/normalizer';

/** Everyday words in a posting ("web performance", "a growth mindset"): not skills it asks for. */
const EVERYDAY = new Set(['Web', 'Growth']);

/** Where a requirement names examples: "frameworks, like React", "tools (Figma, Sketch)". */
const PIECES = /[,;()/]|\b(?:like|such as|including|e\.g\.|and|or)\b/i;

/**
 * The skills one requirement line names. Names that are also everyday words ("React", "Go") are read
 * in their sentence first, then on their own where the line sets them apart as an example.
 */
function skillsIn(line: string): string[] {
  const names = mentionsIn(TAXONOMY, line).map((m) => m.name);
  const pieces = line.split(PIECES).map((p) => p.trim().replace(/\.$/, ''));
  if (pieces.length > 1) {
    for (const piece of pieces) if (/^[A-Z]/.test(piece)) names.push(...mentionsIn(TAXONOMY, piece, { item: true }).map((m) => m.name));
  }
  return names.filter((name) => !EVERYDAY.has(name));
}

/**
 * The skills a listing asks for, read without a model (P11-03: rendering a job card makes zero AI
 * calls). Required: the listing's own tags and every known skill its requirements name. Preferred:
 * known skills its responsibilities and description name that the required list lacks. A tag the
 * taxonomy does not know stays as written; the matcher compares it by phrase.
 */
export function listingSkills(listing: { tags: readonly string[]; requirements: readonly string[]; responsibilities: readonly string[]; description: string }): {
  requiredSkills: string[];
  preferredSkills: string[];
} {
  const seen = new Set<string>();
  const required: string[] = [];
  const add = (list: string[], name: string) => {
    const id = resolveSkill(TAXONOMY, name).id;
    if (seen.has(id)) return;
    seen.add(id);
    list.push(name);
  };
  for (const tag of listing.tags) add(required, tag);
  for (const line of listing.requirements) for (const name of skillsIn(line)) add(required, name);
  const preferred: string[] = [];
  for (const text of [...listing.responsibilities, listing.description]) for (const m of mentionsIn(TAXONOMY, text)) if (!EVERYDAY.has(m.name)) add(preferred, m.name);
  return { requiredSkills: required.slice(0, 40), preferredSkills: preferred.slice(0, 40) };
}
