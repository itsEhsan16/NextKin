import { TAXONOMY } from '@nextkin/engines/datasets/taxonomy';
import { isQuantified } from '@nextkin/engines/quantified';

import type { GenerationInput } from '../models/generation';
import type { TailorComparison, TailorConfirmation, TailorExperienceDepth, TailorFigure, TailorFix, TailorKeyword } from '../models/tailor';
import { ACCEPTED_MAX, FIGURE_TEXT_MAX, FIGURES_MAX } from '../schemas/limits';
import type { FixPlan } from '../scoring/fixPlan';
import type { HeaderChoice } from '../scoring/headerChecks';

export type { FixPlan, PlanStep } from '../scoring/fixPlan';
// The sizes the result editors hold to, for the apps (`schemas/limits.ts`).
export { FIGURE_TEXT_MAX, FIGURE_TYPED_MAX } from '../schemas/limits';

/**
 * The one "Customize" screen of the job → resume flow (toreview §114, owner 2026-10-19), as pure
 * state both apps render: which parts to improve (all on), how deep into the work history, the
 * keywords the user taps, and where any of them was used. The run it starts is built here too, so
 * web and mobile ask the server for exactly the same thing.
 */

export const CUSTOMIZE_FIXES: readonly TailorFix[] = ['headline', 'summary', 'skills', 'experience', 'projects', 'length'];

/**
 * Where a tapped keyword was used: one or more roles or projects (owner, toreview §163). `by: 'ai'`
 * is the set the comparison picked, untouched; any edit makes it the user's own (`'you'`).
 */
export type KeywordPlace = { where: readonly string[]; note: string; by?: 'ai' | 'you' };

export type CustomizeChoices = {
  fixes: readonly TailorFix[];
  experience: TailorExperienceDepth;
  /** Keywords the user tapped (missing ones), and any they typed in. */
  added: readonly string[];
  /** Where a tapped keyword was used, by its label (optional: without it, Skills only). */
  places: Readonly<Record<string, KeywordPlace>>;
  /** Bullets rewritten with their real result, by `figureKey` (toreview §129). */
  figures?: Readonly<Record<string, string>>;
  /** The user's answers to the header checks, by item index (toreview §170); absent is "Keep". */
  header?: Readonly<Record<number, HeaderChoice>>;
};

/** A header check answered: Keep (null), Remove, or Change to the offered line. */
export function setHeaderChoice(c: CustomizeChoices, index: number, choice: Omit<HeaderChoice, 'index'> | null): CustomizeChoices {
  const header = { ...(c.header ?? {}) };
  if (choice) header[index] = { index, ...choice };
  else delete header[index];
  return { ...c, header };
}

/** A bullet's key in `figures`: its role and its line in the base resume. */
export const figureKey = (roleId: string, line: number) => `${roleId}#${line}`;

/** Whether a rewritten bullet states a result the score counts: the achievements check itself. */
export const statesResult = (text: string): boolean => isQuantified(text, TAXONOMY);

/**
 * "About 8.7/10 after this" (toreview §129): the AI's own steps, plus each of your steps you have
 * answered, at the gain the path measured for it. The score is linear in these answers (a
 * requirement's credit, a share of bullets, a count of sections), so the sum is the re-score up to
 * rounding; the run pins the exact figure when it starts. A tick earns the keyword in full, with a
 * place or without (D-25, toreview §211: the score reads the page, and the tick puts the keyword on
 * it); a figure counts once it states a result.
 */
export function projectedScore(plan: FixPlan | undefined, c: CustomizeChoices): number | undefined {
  if (!plan?.target) return undefined;
  let total = plan.target.ai;
  for (const s of plan.steps) {
    if (s.who !== 'you' || s.worth === null) continue;
    const placed = s.keyword !== undefined && c.added.includes(s.keyword) && (c.places[s.keyword]?.where.length ?? 0) > 0;
    if (s.kind === 'keyword' && s.keyword && c.added.includes(s.keyword)) total += s.worth;
    else if (s.kind === 'evidence' && placed) total += s.worth;
    else if (s.kind === 'number' && s.bullet) {
      const text = c.figures?.[figureKey(s.bullet.roleId, s.bullet.index)];
      if (text && statesResult(text)) total += s.worth;
    }
  }
  return Math.min(10, Math.round(total * 10) / 10);
}

/** The plan's headline (toreview §129): how many steps reach the goal, or the honest ceiling. */
export function planGoalLine(plan: FixPlan): string {
  const { steps, target } = plan;
  if (!target)
    return steps.length === 0
      ? 'Nothing measured is missing'
      : `${steps.length} ${steps.length === 1 ? 'step' : 'steps'} to improve`;
  if (target.steps === 0) return `Already above ${target.goal.toFixed(1)}`;
  if (target.reaches && target.steps !== null) {
    const after = steps[target.steps - 1]?.totalAfter ?? target.goal;
    return `${target.steps} ${target.steps === 1 ? 'step' : 'steps'} to reach ${after.toFixed(1)}/10`;
  }
  return `Best possible for this job: ${target.ceiling.toFixed(1)}/10`;
}

/** Only years the roles don't show keep this plan from its goal, and nothing honest adds those. */
export const shortOnYears = (plan: FixPlan): boolean =>
  plan.target?.reaches === false && plan.steps.some((s) => s.kind === 'years' && s.who === 'nobody');

export function setFigure(c: CustomizeChoices, roleId: string, line: number, text: string | null): CustomizeChoices {
  const figures = { ...(c.figures ?? {}) };
  if (text && text.trim()) figures[figureKey(roleId, line)] = text;
  else delete figures[figureKey(roleId, line)];
  return { ...c, figures };
}

/** Everything on, the whole history, nothing tapped: the candidate picks, nothing is pre-selected (D-25). */
export const initialChoices = (): CustomizeChoices => ({ fixes: CUSTOMIZE_FIXES, experience: 'full', added: [], places: {} });

export function toggleKeyword(c: CustomizeChoices, label: string, on: boolean): CustomizeChoices {
  const has = c.added.includes(label);
  if (on === has) return c;
  if (on) return { ...c, added: [...c.added, label] };
  const places = { ...c.places };
  delete places[label];
  return { ...c, added: c.added.filter((l) => l !== label), places };
}

/**
 * A keyword ticked or unticked. A tick takes the places the comparison picked for it, as the AI's
 * (toreview §163); a keyword with none is a skills-list keyword only. Where the candidate's own
 * records back a place (`backed`, toreview §206.3), the tick takes that instead, as their own
 * word: their profile already says they used it there.
 */
export function tickKeyword(
  c: CustomizeChoices,
  label: string,
  on: boolean,
  picks?: Readonly<Record<string, readonly string[]>>,
  backed?: Readonly<Record<string, readonly string[]>>,
): CustomizeChoices {
  const next = toggleKeyword(c, label, on);
  const own = on ? backed?.[label] : undefined;
  if (own?.length) return setPlace(next, label, { where: own, note: '', by: 'you' });
  const where = on ? picks?.[label] : undefined;
  return where?.length ? setPlace(next, label, { where, note: '', by: 'ai' }) : next;
}

/** "Select all" over the shown keywords; again, "Clear all" (owner, toreview §113). */
export function toggleAll(
  c: CustomizeChoices,
  labels: readonly string[],
  picks?: Readonly<Record<string, readonly string[]>>,
  backed?: Readonly<Record<string, readonly string[]>>,
): CustomizeChoices {
  const allOn = labels.length > 0 && labels.every((l) => c.added.includes(l));
  return labels.reduce((next, label) => tickKeyword(next, label, !allOn, picks, backed), c);
}

/**
 * "Accept all suggestions" (owner, D-25, toreview §211): everything the AI suggests for this job,
 * taken in one go. Every missing keyword is ticked with its places, every "Did you use this?" is
 * answered yes, and each line given here takes its suggested result. What the candidate already
 * answered is kept as they answered it. Nothing calls this but their own press.
 */
export function acceptAll(
  c: CustomizeChoices,
  comparison: TailorComparison,
  extras: { questions?: readonly { keyword: string; where: string }[]; lines?: readonly { roleId: string; index: number; text: string }[] } = {},
): CustomizeChoices {
  let next = comparison.keywords
    .filter((k) => !k.onResume && !c.added.includes(k.label))
    .reduce((n, k) => tickKeyword(n, k.label, true, comparison.picks, comparison.backed), c);
  for (const q of extras.questions ?? []) {
    if (!next.places[q.keyword]?.where.includes(q.where)) next = togglePlace(next, q.keyword, q.where, true);
  }
  for (const line of extras.lines ?? []) {
    if (!next.figures?.[figureKey(line.roleId, line.index)] && statesResult(line.text)) next = setFigure(next, line.roleId, line.index, line.text);
  }
  return next;
}

/** Whether every keyword is ticked and every question answered yes. */
export const allAccepted = (c: CustomizeChoices, comparison: TailorComparison, questions: readonly { keyword: string; where: string }[] = []): boolean =>
  comparison.keywords.every((k) => k.onResume || c.added.includes(k.label)) && questions.every((q) => c.places[q.keyword]?.where.includes(q.where) ?? false);

/**
 * One line for a screen with no room for a row each (the phone's chips): which missing keywords
 * the candidate's own records already show.
 */
export function alreadyYoursLine(comparison: TailorComparison): string | null {
  const labels = alreadyYours(comparison).map((k) => k.label);
  if (labels.length === 0) return null;
  const named = labels.slice(0, 3).join(', ');
  const rest = labels.length - 3;
  return `Already on your profile or another resume: ${named}${rest > 0 ? ` and ${rest} more` : ''}. Tap to add.`;
}

/** The missing keywords the candidate's own records already show (toreview §206.3). */
export const alreadyYours = (comparison: TailorComparison): TailorKeyword[] =>
  comparison.keywords.filter((k) => !k.onResume && k.elsewhere !== undefined);

/** A keyword's places replaced; none left drops the entry (Skills only). */
export function setPlace(c: CustomizeChoices, label: string, place: KeywordPlace | null): CustomizeChoices {
  const places = { ...c.places };
  if (place?.where.length) places[label] = { ...place, where: [...new Set(place.where)] };
  else delete places[label];
  return { ...c, places };
}

/** One place switched on or off for a ticked keyword: the set is the user's from then on. */
export function togglePlace(c: CustomizeChoices, label: string, where: string, on: boolean): CustomizeChoices {
  const now = c.places[label]?.where ?? [];
  const next = on ? [...now, where] : now.filter((w) => w !== where);
  const ticked = on && !c.added.includes(label) ? { ...c, added: [...c.added, label] } : c;
  return setPlace(ticked, label, { where: next, note: c.places[label]?.note ?? '', by: 'you' });
}

export function setFix(c: CustomizeChoices, fix: TailorFix, on: boolean): CustomizeChoices {
  const fixes = on ? [...new Set([...c.fixes, fix])] : c.fixes.filter((f) => f !== fix);
  return { ...c, fixes: CUSTOMIZE_FIXES.filter((f) => fixes.includes(f)) };
}

/**
 * The screen's keyword rows: every missing skill, the most important first, then the soft skills.
 * `more` is always empty since D-25 (toreview §211): nothing the job names is folded away, because
 * a keyword the candidate never saw is one they could not accept.
 */
export function keywordGroups(comparison: TailorComparison): { top: TailorKeyword[]; soft: TailorKeyword[]; more: TailorKeyword[] } {
  const missing = comparison.keywords.filter((k) => !k.onResume);
  const skills = missing.filter((k) => k.kind !== 'soft');
  return {
    top: [...skills.filter((k) => k.top), ...skills.filter((k) => !k.top)],
    soft: missing.filter((k) => k.kind === 'soft'),
    more: [],
  };
}

/** The keywords the resume already shows: all of them, as the job match counts them. */
export function shownKeywords(comparison: TailorComparison): TailorKeyword[] {
  return [...comparison.keywords];
}

/** Nothing to run: every part switched off and no keyword tapped. */
export const nothingChosen = (c: CustomizeChoices) => c.fixes.length === 0 && c.added.length === 0;

/** The run "Create my resume" starts: the comparison's JD and resume, and these choices. */
export function tailorRunInput(comparison: TailorComparison, c: CustomizeChoices, jobId?: string): GenerationInput {
  const missing = comparison.keywords.filter((k) => !k.onResume).map((k) => k.label);
  // One confirmation per place (toreview §163); the server reads each the same way.
  const confirmed: TailorConfirmation[] = c.added.flatMap((keyword) => {
    const place = c.places[keyword];
    return [...new Set(place?.where ?? [])].map((where) => ({ keyword, where, ...(place!.note.trim() ? { note: place!.note.trim() } : {}), ...(place!.by ? { by: place!.by } : {}) }));
  });
  const figures: TailorFigure[] = Object.entries(c.figures ?? {}).flatMap(([key, text]) => {
    const at = key.lastIndexOf('#');
    const line = Number(key.slice(at + 1));
    return at > 0 && Number.isInteger(line) && text.trim() ? [{ where: key.slice(0, at), line, text: text.trim() }] : [];
  });
  // Only answers to a check this comparison made (toreview §170).
  const checked = new Set((comparison.headerChecks ?? []).map((h) => h.index));
  const header = Object.values(c.header ?? {}).filter((h) => checked.has(h.index));
  return {
    kind: 'resume',
    jdId: comparison.jdId,
    ...(jobId ? { jobId } : {}),
    baseResumeId: comparison.resumeId,
    tailor: {
      sourceResumeId: comparison.resumeId,
      baselineScore: comparison.score,
      ...(comparison.pageCount != null ? { sourcePages: comparison.pageCount } : {}),
      added: [...c.added],
      skipped: missing.filter((label) => !c.added.includes(label)),
      fixes: [...c.fixes],
      experience: c.experience,
      ...(confirmed.length ? { confirmed } : {}),
      ...(figures.length ? { figures } : {}),
      ...(header.length ? { header } : {}),
    },
  };
}

/**
 * What stops these choices being sent, in words the candidate can act on, or null (toreview
 * §212.5). The sizes are the request's own (`schemas/limits.ts`), so the apps never send a run the
 * server will refuse; before this a result line over the limit failed the whole start with "We
 * couldn't start tailoring" and no word of which line.
 */
export function runProblem(c: CustomizeChoices): string | null {
  if (c.added.length > ACCEPTED_MAX) return `That’s ${c.added.length} keywords. A resume takes up to ${ACCEPTED_MAX}: untick ${c.added.length - ACCEPTED_MAX} to continue.`;
  const results = Object.values(c.figures ?? {}).filter((text) => text.trim());
  const long = results.find((text) => text.trim().length > FIGURE_TEXT_MAX);
  if (long) return `One result line is too long (${long.trim().length} characters; up to ${FIGURE_TEXT_MAX}). Shorten “${long.trim().slice(0, 50)}…”.`;
  if (results.length > FIGURES_MAX) return `That’s ${results.length} result lines. A run takes up to ${FIGURES_MAX}.`;
  return null;
}

/** What each part of a refused start request is called, by the path the server names. */
const REFUSED: [RegExp, string][] = [
  [/^tailoring\.figures\.\d+\.text$/, 'One of your result lines is too long. Shorten it and try again.'],
  [/^tailoring\.figures/, 'One of your result lines couldn’t be read. Open it, save it again and try again.'],
  [/^tailoring\.keywords/, 'Too many keywords are ticked for one resume. Untick a few and try again.'],
  [/^tailoring\.confirmed/, 'One keyword’s “where you used it” couldn’t be read. Untick it, tick it again and try again.'],
  [/^tailoring\.header/, 'One of your answers about the header couldn’t be read. Answer it again and try again.'],
];

/** A refusal for a used-up daily allowance (`services/quotas.ts` chargeDaily), not a burst of requests. */
export const isDailyLimit = (error: unknown): boolean => {
  const e = error as { code?: unknown; details?: { resetsAt?: unknown } | null } | null;
  return e?.code === 'RATE_LIMITED' && typeof e.details?.resetsAt === 'string';
};

/**
 * Why a run did not start, as a line for the user. A refused request (400) says which part was
 * refused; a spent allowance, a busy service, a rate limit, a slow answer and a lost connection
 * each say so, since "Try again" is the wrong advice for most of them. Never the server's own
 * wording, except a plan limit's, which names the limit.
 */
export function startErrorLine(error: unknown, fallback = 'We couldn’t start tailoring. Try again.'): string {
  const e = error as { code?: unknown; details?: unknown; status?: unknown; message?: unknown } | null;
  switch (e?.code) {
    case 'PLAN_LOCKED':
      // The server's message names the limit; the mock's stand-in ("x" needs NextKin Pro) does not.
      return typeof e.message === 'string' && e.message && !/^".*" needs NextKin Pro$/.test(e.message)
        ? e.message
        : 'You’ve used this month’s runs on your plan. Upgrade, or wait for it to reset.';
    case 'CONSENT_REQUIRED':
      return 'Agree to how NextKin uses AI, then try again.';
    case 'RATE_LIMITED':
      // A daily limit names itself and when it resets; a burst limit clears in a minute.
      if (isDailyLimit(error) && typeof e.message === 'string') return e.message;
      return 'That’s a lot of runs in a short time. Wait a minute, then try again.';
    case 'UNAVAILABLE':
      // AI switched off by staff: a minute's wait won't help, and the server's message says so.
      if ((e.details as { reason?: unknown } | null)?.reason === 'ai_off' && typeof e.message === 'string') return e.message;
      return 'NextKin is busy right now. Try again in a minute.';
    case 'INTERNAL':
      return 'Something went wrong on our side. Try again; tell us if it keeps happening.';
    case 'CONFLICT':
      return 'The job description is still being read. Wait a moment, then try again.';
    case 'NETWORK':
      return typeof e.message === 'string' && /too long/.test(e.message)
        ? 'NextKin took too long to answer. Check Generations before trying again: it may have started.'
        : 'We couldn’t reach NextKin. Check your connection and try again.';
  }
  if (e?.code !== 'VALIDATION_FAILED' || !Array.isArray(e.details)) return fallback;
  const paths = e.details.flatMap((d) => (typeof (d as { path?: unknown })?.path === 'string' ? [(d as { path: string }).path] : []));
  for (const [pattern, line] of REFUSED) if (paths.some((path) => pattern.test(path))) return line;
  return paths.length ? `We couldn’t start tailoring: part of the request wasn’t accepted (${paths[0]}). Tell us if it keeps happening.` : fallback;
}
