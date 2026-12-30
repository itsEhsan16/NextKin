import type { Job, RemoteType } from '../models';
import { cleanHeading, headingKind, kindByWords } from './jdHeadings';
import { parseYears } from './jdParse';
import type { JdSectionKind } from './jdSections';

/**
 * A job posting as its employer laid it out (toreview §314, owner 2026-12-30: "we do not need to
 * compress it at all or rewrite it, we need to present it very well"). Every line comes back once,
 * in order, in the employer's words, under the employer's own headings; code only decides which
 * lines are headings and what each part is about. No model, nothing added, nothing left out.
 */

export type PostingLine = { text: string; bullet: boolean };

export type PostingSection = {
  kind: JdSectionKind | 'legal';
  /** The employer's own heading; absent for the opening lines and for prose after a list. */
  heading?: string;
  /** The heading names a part of the section before it ("Backend" under "Requirements"). */
  part?: true;
  lines: PostingLine[];
};

const MARK = /^\s*(?:[-*•▪·●◦‣–]\s+|[•▪·●◦‣]|[-–*](?=\p{L}))/u;
const LONE_MARK = /^\s*[-*•▪·●◦‣–]\s*$/;
const NUMBERED = /^\s*\d{1,2}[.)]\s+/;

/** Prose that closes a posting: equal opportunity, accommodation, privacy, screening. */
const LEGAL =
  /\bequal (?:employment )?opportunit|\bwithout (?:regard|discrimination)|\bregardless of (?:race|age|gender|sex)|\bprotected (?:veteran|characteristic|status|by applicable)|\breasonable accommodation|\baccommodations? (?:for|to) (?:persons|people|applicants|candidates|qualified)|\b(?:privacy (?:policy|notice|statement))|\bfair chance\b|\be-verify\b|\bcriminal (?:history|record|background)|\bbackground checks?\b|\bartificial intelligence\b.{0,80}\b(?:screen|applica|recruit|hiring)|\brecruit(?:ment|ing) (?:fraud|scam|agenc)|\bunsolicited resumes?\b/i;

const MONEY = '(?:[$€£₹]|(?:USD|EUR|GBP|INR|CAD|AUD|SGD|CHF)\\s?[$€£₹]?)\\s?\\d[\\d,.]*\\s?[kK]?';
const PAY = new RegExp(
  `${MONEY}(?:\\s?(?:USD|CAD|AUD|EUR|GBP))?(?:\\s?(?:-|–|—|to)\\s?(?:${MONEY}|\\d[\\d,.]*\\s?[kK]?)(?:\\s?(?:USD|CAD|AUD|EUR|GBP)\\b)?)(?:\\s*(?:per|\\/|an?)\\s*(?:year|yr|annum|hour|hr|month)\\b)?|${MONEY}\\s*(?:per|\\/|an?)\\s*(?:year|yr|annum|hour|hr|month)\\b`,
  'gi',
);
const ABOUT_PAY = /\b(?:pay|salary|salaries|compensation|base|wages?|ote|on[- ]target|hourly|rate)\b/i;

const HYBRID =
  /\bhybrid(?:[- ](?:schedule|role|work\w*|position|model|basis|arrangement|environment|setting|policy|office|opportunity|roster))|#hybrid\b|\b(?:in|at|from) (?:the|our|an?)?[^.]{0,30}\boffice\b[^.]{0,40}\b(?:\d|one|two|three|four)(?:\s?(?:-|–|to)\s?\d)? days? (?:a|per|each|\/) ?week|\b(?:\d|one|two|three|four) days? (?:a|per|each) week (?:in|at|from) (?:the|our|an?)?[^.]{0,30}\boffice/i;
const REMOTE =
  /\b(?:fully|100%|completely|entirely) remote\b|\b(?:this|the) (?:role|position|job) is (?:a )?(?:\w+ )?remote\b|\bremote (?:role|position|opportunity)\b|\bremote[- ]first\b|\bwork from anywhere\b/i;
const NOT_REMOTE = /\bnot (?:\w+ ){0,3}remote\b|\bno remote\b|\bremote work is not\b/i;

const isBullet = (line: string | undefined) =>
  line !== undefined && (MARK.test(line) || NUMBERED.test(line));

/** Named outright, marked as one, or a short label: a heading whatever comes after it. */
export function isHeadingLine(raw: string): boolean {
  if (isBullet(raw)) return false;
  if (headingKind(raw)) return true;
  const line = raw.trim();
  if (/^#{1,6}\s+\S/.test(line) || /^\*\*.+\*\*:?$/.test(line)) return true;
  return line.endsWith(':') && line.length <= 80 && line.split(/\s+/).length <= 9;
}

/** A line above a list introduces it, when it is short and isn't itself the end of a sentence. */
const introducesList = (line: string, next: string | undefined) =>
  isBullet(next) &&
  line.length <= 90 &&
  !STARTS_WITH_MONEY.test(line) &&
  (/(?:\.{3}|…)$/.test(line) || !/[.;,!]$/.test(line));

const LEGAL_HEADING =
  /\b(?:equal (?:employment )?opportunity|eeo|accommodations?|privacy|scams?|disclaimer|inclusion|belonging)\b/i;
const STARTS_WITH_MONEY = /^(?:[$€£₹]|(?:USD|EUR|GBP|INR|CAD|AUD)\s?[$€£₹]?)\s?\d/;

/** A short unpunctuated line over a full paragraph ("Why this role is on the menu"). */
const titlesParagraph = (line: string, next: string | undefined) =>
  next !== undefined &&
  !isBullet(next) &&
  next.trim().length >= 100 &&
  line.length <= 70 &&
  /^[\p{Lu}\p{N}]/u.test(line) &&
  !STARTS_WITH_MONEY.test(line) &&
  !/[.,;!:]$|:\s|https?:|@/.test(line);

const LIST_KINDS: readonly PostingSection['kind'][] = [
  'responsibilities',
  'requirements',
  'preferred',
  'benefits',
];

/** What a paragraph after a list is about, when it has left the list's subject. */
function closingKind(text: string): PostingSection['kind'] | undefined {
  if (LEGAL.test(text)) return 'legal';
  if (payIn(text)) return 'compensation';
  if (HYBRID.test(text) || REMOTE.test(text)) return 'location';
  return text.length >= 160 ? 'other' : undefined;
}

export function readPosting(text: string): PostingSection[] {
  const lines: string[] = [];
  let mark = '';
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    // "-" alone on its line belongs to the text below it.
    if (LONE_MARK.test(raw)) {
      mark = '- ';
      continue;
    }
    lines.push(mark && !isBullet(raw) ? mark + raw.trim() : raw);
    mark = '';
  }

  const out: PostingSection[] = [];
  let current: PostingSection = { kind: 'overview', lines: [] };
  const open = (kind: PostingSection['kind'], heading?: string, part = false) => {
    if (current.lines.length || current.heading) out.push(current);
    current = { kind, ...(heading ? { heading } : {}), ...(part ? { part: true as const } : {}), lines: [] };
  };

  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!isBullet(raw) && (isHeadingLine(raw) || introducesList(line, lines[i + 1]))) {
      const heading = cleanHeading(raw);
      const overList = isBullet(lines[i + 1]);
      const read = headingKind(raw) ?? (overList || /[:：]$/.test(line) ? kindByWords(heading) : undefined);
      const kind = LEGAL_HEADING.test(heading) && (!read || read === 'other') ? 'legal' : read;
      // A heading that says nothing new ("Backend:") is a part of the section it stands in.
      const inside = overList && LIST_KINDS.includes(current.kind) ? current.kind : 'other';
      open(kind ?? inside, heading, !kind && inside !== 'other');
      return;
    }
    if (!isBullet(raw) && titlesParagraph(line, lines[i + 1])) {
      // Named by the employer, about whatever the text around it is about.
      const prose = LIST_KINDS.includes(current.kind) || current.kind === 'legal' ? 'other' : current.kind;
      open(prose, cleanHeading(raw), prose === current.kind && (out.length > 0 || current.lines.length > 0));
      return;
    }
    if (isBullet(raw)) {
      current.lines.push({ text: line.replace(MARK, '').replace(NUMBERED, '').trim(), bullet: true });
      return;
    }
    const last = current.lines[current.lines.length - 1];
    const loose = !current.heading && out.length > 0;
    if (LEGAL.test(line) && current.kind !== 'legal') {
      // Straight under a heading, that heading is the legal part's own.
      if (current.heading && current.lines.length === 0) current.kind = 'legal';
      else open('legal');
    }
    else if ((last?.bullet && LIST_KINDS.includes(current.kind)) || (loose && last)) {
      const kind = closingKind(line);
      if (kind && kind !== current.kind) open(kind);
    }
    current.lines.push({ text: line, bullet: false });
  });
  open('overview');
  return out;
}

/** The lines under these kinds of section, in order. */
export const postingLines = (
  sections: readonly PostingSection[],
  ...kinds: PostingSection['kind'][]
): string[] => sections.filter((s) => kinds.includes(s.kind)).flatMap((s) => s.lines.map((l) => l.text));

/**
 * The pay a posting states, as written ("CAD $40 - CAD $45 per hour"). Only from text about pay,
 * and only when it states one: several ranges (by place, by level) have no single answer.
 */
export function payIn(text: string): string | undefined {
  const found = new Set<string>();
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  lines.forEach((line, i) => {
    if (!ABOUT_PAY.test(line) && !(ABOUT_PAY.test(lines[i - 1] ?? '') && line.length <= 80)) return;
    for (const m of line.matchAll(PAY)) found.add(m[0].replace(/[\s.,]+$/, ''));
  });
  return found.size === 1 ? [...found][0] : undefined;
}

/** Hybrid or remote, only where the posting says it of the job ("hybrid cloud" is not a schedule). */
export function workplaceIn(text: string): Exclude<RemoteType, 'onsite'> | undefined {
  const hybrid = HYBRID.test(text);
  const remote = REMOTE.test(text) && !NOT_REMOTE.test(text);
  if (hybrid === remote) return undefined;
  return hybrid ? 'hybrid' : 'remote';
}

const CAPPED = /\b(?:less|fewer|no more) than\b|\bup to\b|\bunder\b|\bmaximum\b/i;

/** The years of experience a posting asks for ("5+ years"), from its own requirement lines. */
export function yearsAskedIn(lines: readonly string[]): string | undefined {
  let best: { min: number; max?: number } | undefined;
  for (const line of lines) {
    if (CAPPED.test(line)) continue;
    const years = parseYears(line);
    // A line's own figure is about one thing; the largest is the experience asked for overall.
    if (years?.min && years.min > (best?.min ?? 0)) {
      best = { min: years.min, ...(years.max ? { max: years.max } : {}) };
    }
  }
  if (!best) return undefined;
  return best.max && best.max > best.min
    ? `${best.min}–${best.max} years`
    : `${best.min}+ years`;
}

/**
 * A listing as the sections to show. The employer's own text is the listing; the separate lists
 * stand in only where that text doesn't hold them: a provider's short summary, or a saved job,
 * which keeps the opening of its description and the lists in full.
 */
export function postingOf(
  job: Pick<Job, 'description' | 'responsibilities' | 'requirements'> & Partial<Pick<Job, 'benefits'>>,
): PostingSection[] {
  const sections = readPosting(job.description);
  const said = new Set(sections.flatMap((s) => s.lines.map((l) => l.text.slice(0, 200))));
  const lists = [
    { kind: 'responsibilities', heading: 'Responsibilities', items: job.responsibilities },
    { kind: 'requirements', heading: 'Qualifications', items: job.requirements },
    { kind: 'benefits', heading: 'Benefits', items: job.benefits ?? [] },
  ] as const;
  const missing = lists.some(({ items }) => items.some((i) => !said.has(i.trim().slice(0, 200))));
  if (!missing) return sections;
  return [
    ...sections.filter((s) => !LIST_KINDS.includes(s.kind)),
    ...lists
      .filter(({ items }) => items.length > 0)
      .map(
        ({ kind, heading, items }): PostingSection => ({
          kind,
          heading,
          lines: items.map((text) => ({ text, bullet: true })),
        }),
      ),
  ];
}
