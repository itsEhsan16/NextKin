import type { TailorComparison, TailorExperienceDepth, TailorFix } from '@nextkin/shared/models';
import { isConsentRequired, useStartGeneration } from '@nextkin/shared/queries';
import {
  acceptAll,
  figureKey,
  initialChoices,
  setFigure,
  setFix,
  setHeaderChoice,
  setPlace,
  runProblem,
  startErrorLine,
  tailorRunInput,
  tickKeyword,
  toggleAll,
  togglePlace,
  type CustomizeChoices,
  type KeywordPlace,
} from '@nextkin/shared/tailor/customize';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { showToast } from '@/lib/toast';

import { useTailorLinks } from './tailorLinks';
import type { TailorTargetRef } from './tailorTarget';

export type { KeywordPlace };

/**
 * The Customize screen's choices (toreview §114): the shared state both apps keep, every part on,
 * the whole history, nothing tapped until the user says.
 */
export function useTailorChoices() {
  const [choices, setChoices] = useState<CustomizeChoices>(initialChoices);
  return {
    choices,
    fixes: new Set(choices.fixes) as ReadonlySet<TailorFix>,
    experience: choices.experience,
    added: choices.added,
    places: choices.places,
    toggleFix: (fix: TailorFix, on: boolean) => setChoices((c) => setFix(c, fix, on)),
    setExperience: (experience: TailorExperienceDepth) => setChoices((c) => ({ ...c, experience })),
    setAdded: (added: string[]) =>
      setChoices((c) => ({
        ...c,
        added,
        places: Object.fromEntries(
          Object.entries(c.places).filter(([label]) => added.includes(label)),
        ),
      })),
    /**
     * A keyword ticked or unticked, taking the places the comparison picked for it (toreview §163);
     * with none it is a skills-list tick only.
     */
    tick: (
      keyword: string,
      on: boolean,
      picks?: TailorComparison['picks'],
      backed?: TailorComparison['backed'],
    ) => setChoices((c) => tickKeyword(c, keyword, on, picks, backed)),
    /** "Select all" over these keywords, each with its picks; again, "Clear". */
    tickAll: (
      keywords: readonly string[],
      picks?: TailorComparison['picks'],
      backed?: TailorComparison['backed'],
    ) => setChoices((c) => toggleAll(c, keywords, picks, backed)),
    /** One place switched on or off for a keyword (it ticks it); the set is the user's from then. */
    togglePlace: (keyword: string, where: string, on: boolean) =>
      setChoices((c) => togglePlace(c, keyword, where, on)),
    /** Every place cleared: the keyword stays ticked, in Skills only. */
    clearPlaces: (keyword: string) => setChoices((c) => setPlace(c, keyword, null)),
    /** A bullet rewritten with its real result (toreview §129), or back to the original. */
    figureOf: (roleId: string, line: number) => choices.figures?.[figureKey(roleId, line)],
    setFigure: (roleId: string, line: number, text: string | null) =>
      setChoices((c) => setFigure(c, roleId, line, text)),
    /** A header check answered (toreview §170): null is Keep. */
    headerChoiceOf: (index: number) => choices.header?.[index],
    setHeaderChoice: (
      index: number,
      choice: { action: 'remove' | 'replace'; text?: string } | null,
    ) => setChoices((c) => setHeaderChoice(c, index, choice)),
    /** Every keyword, every question, each given line (toreview §211; its button left the page 2026-11-17). */
    acceptAll: (comparison: TailorComparison, extras: Parameters<typeof acceptAll>[2]) =>
      setChoices((c) => acceptAll(c, comparison, extras)),
    /** A new resume picked: its keywords differ, so the taps start again. */
    resetKeywords: () =>
      setChoices((c) => ({ ...c, added: [], places: {}, figures: {}, header: {} })),
  };
}
export type TailorChoices = ReturnType<typeof useTailorChoices>;

/**
 * "Create my resume": starts the tailor run for what the screen measured and the user chose
 * (`tailorRunInput`, the same payload mobile sends), then opens its progress.
 */
export function useTailorRun(target: TailorTargetRef) {
  const router = useRouter();
  const links = useTailorLinks();
  const start = useStartGeneration();
  // Held from the press until the run's page opens: `isPending` ends when the server answers, a
  // moment before the navigation lands, and a second press in that gap started a second run.
  const [leaving, setLeaving] = useState(false);
  const create = (comparison: TailorComparison, choices: CustomizeChoices) => {
    if (start.isPending || leaving) return;
    // Never send a run the server will refuse: say what is in the way instead (toreview §212.5).
    const problem = runProblem(choices);
    if (problem) {
      showToast(problem, { tone: 'error' });
      return;
    }
    start.mutate(
      tailorRunInput(comparison, choices, target.kind === 'job' ? target.id : undefined),
      {
        onSuccess: (generation) => {
          setLeaving(true);
          router.replace(links.path(target, { run: generation.id, resumeId: comparison.resumeId }));
        },
        // A refused request names the part that was refused, and each other cause says what it is.
        // Consent has its own dialog (queries/client.ts), so no second message over it.
        onError: (error) => {
          if (!isConsentRequired(error)) showToast(startErrorLine(error), { tone: 'error' });
        },
      },
    );
  };
  return { create, pending: start.isPending || leaving };
}
