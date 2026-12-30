import type { RemoteType } from '../models';
import { headingKind } from './jdHeadings';
import { isHeadingLine, readPosting, type PostingSection } from './posting';

export { headingKind };

/**
 * A job description read into its own sections (toreview §129, owner 2026-10-21: "a proper
 * detailed job description, with all the sections"). By code first: the JD's own headings, each
 * classified, with the lines under it, as the JD wrote them. Nothing is reworded or added (G13).
 * When the text has too few headings to read this way, the reading says so (`confidence: 'weak'`)
 * and the server asks a model to group the lines instead, every line checked against the text
 * (`pipeline/stages/jdSections.ts`).
 */

export type JdSectionKind =
  | 'overview'
  | 'about_company'
  | 'responsibilities'
  | 'requirements'
  | 'preferred'
  | 'benefits'
  | 'compensation'
  | 'location'
  | 'how_to_apply'
  | 'other';

export const JD_SECTION_KINDS: readonly JdSectionKind[] = [
  'overview',
  'about_company',
  'responsibilities',
  'requirements',
  'preferred',
  'benefits',
  'compensation',
  'location',
  'how_to_apply',
  'other',
];

export type JdSection = {
  kind: JdSectionKind;
  /** The JD's own heading; absent for the opening lines before any heading. */
  heading?: string;
  /** Prose lines, as written. */
  paragraphs: string[];
  /** Bulleted lines, without their bullet marks. */
  items: string[];
};

export type JdReading = {
  sections: JdSection[];
  /** A pay range as the text states it ("$120,000 – $150,000 a year"), verbatim. */
  salary?: string;
  workArrangement?: RemoteType;
  /** `weak`: fewer than two classified sections; the server may ask a model to group the lines. */
  confidence: 'strong' | 'weak';
  /** Who read it: these rules, or a model whose every line was found in the text. */
  by: 'rules' | 'model';
};

const SALARY =
  /(?:(?:[$€£₹]|(?:USD|EUR|GBP|INR|CAD|AUD)\s?[$€£₹]?)\s?\d[\d,.]*\s?[kK]?)(?:\s?(?:-|–|—|to)\s?(?:(?:[$€£₹]|(?:USD|EUR|GBP|INR|CAD|AUD)\s?[$€£₹]?)\s?)?\d[\d,.]*\s?[kK]?)?(?:\s*(?:per|\/|a|an)\s*(?:year|yr|annum|hour|hr|month))?/;

/** A pay range as the text states it, verbatim. */
export function salaryIn(text: string): string | undefined {
  return SALARY.exec(text)?.[0].trim();
}

/** Remote, hybrid or on-site, as the text says it. */
export function arrangementIn(text: string): RemoteType | undefined {
  if (/\bhybrid\b/i.test(text)) return 'hybrid';
  if (/\b(?:fully\s+)?remote\b/i.test(text)) return 'remote';
  if (/\b(?:on[-\s]?site|in[-\s]office)\b/i.test(text)) return 'onsite';
  return undefined;
}

/** A named paragraph inside prose stays a line of that prose: a section here has one heading. */
function withProseParts(posting: PostingSection[]): PostingSection[] {
  const out: PostingSection[] = [];
  for (const s of posting) {
    const last = out[out.length - 1];
    if (s.part && last && last.kind === s.kind && !s.lines.some((l) => l.bullet))
      last.lines.push({ text: s.heading ?? '', bullet: false }, ...s.lines);
    else out.push({ ...s, lines: [...s.lines] });
  }
  return out;
}

/**
 * The JD's sections by its own headings, read by `readPosting` and split into prose and bullets.
 * The opening lines before any heading are the overview, less a first line that is the title.
 */
export function readJdSections(rawText: string, title?: string): JdReading {
  const lines = rawText.split(/\r?\n/);
  const at = lines.findIndex((l) => l.trim());
  const first = lines[at]?.trim() ?? '';
  // The first line is the title when it says the title, or is short and unpunctuated.
  const isTitle =
    first !== '' &&
    !isHeadingLine(first) &&
    (title
      ? first.toLowerCase() === title.toLowerCase()
      : first.length <= 80 && !/[.!?]$/.test(first));
  const sections = withProseParts(
    readPosting((isTitle ? lines.slice(at + 1) : lines).join('\n')),
  ).map(
    (s): JdSection => ({
      kind: s.kind === 'legal' ? 'other' : s.kind,
      ...(s.heading ? { heading: s.heading } : {}),
      paragraphs: s.lines.filter((l) => !l.bullet).map((l) => l.text),
      items: s.lines.filter((l) => l.bullet).map((l) => l.text),
    }),
  );
  const classified = sections.filter((s) => s.kind !== 'overview' && s.kind !== 'other').length;
  const salary = salaryIn(rawText);
  const workArrangement = arrangementIn(rawText);
  return {
    sections,
    ...(salary ? { salary } : {}),
    ...(workArrangement ? { workArrangement } : {}),
    confidence: classified >= 2 ? 'strong' : 'weak',
    by: 'rules',
  };
}

/** The lines of every section of these kinds, in the JD's order. */
export const linesOf = (reading: JdReading, ...kinds: JdSectionKind[]): string[] =>
  reading.sections
    .filter((s) => kinds.includes(s.kind))
    .flatMap((s) => [...s.paragraphs, ...s.items]);
