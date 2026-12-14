'use client';

import { compareProfileToJob } from '@nextkin/shared/models';
import {
  isConsentRequired,
  queryPhase,
  useJdDraft,
  useJobJd,
  useProfile,
  useStartGeneration,
} from '@nextkin/shared/queries';
import { startErrorLine } from '@nextkin/shared/tailor/customize';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { showToast } from '@/lib/toast';

import { useTailorLinks } from '../tailorLinks';
import type { TailorTargetRef } from '../tailorTarget';

/**
 * Build Resume on the tailor screen (toreview §126): the profile against this job (mobile BUILD
 * 04b's `compareProfileToJob`), the keywords ticked in step 4, and the build run (BUILD 04c's
 * `origin: 'build'`), whose added skills go on the resume and on the profile.
 */
export function useBuildFlow(target: TailorTargetRef, on: boolean) {
  const router = useRouter();
  const links = useTailorLinks();
  const profile = useProfile();
  const listingJd = useJobJd(on && target.kind === 'job' ? target.id : '');
  const pasted = useJdDraft(on && target.kind === 'jd' ? target.id : '');
  const draft = target.kind === 'jd' ? pasted.data : listingJd.data;
  const start = useStartGeneration();
  const [added, setAdded] = useState<string[]>([]);
  // Held until the run's page opens, so a second press in that gap can't start a second run.
  const [leaving, setLeaving] = useState(false);

  const comparison = useMemo(
    () => (draft && profile.data ? compareProfileToJob(draft, profile.data) : undefined),
    [draft, profile.data],
  );

  const create = () => {
    if (!draft || !comparison || start.isPending || leaving) return;
    const skipped = comparison.keywords
      .filter((k) => !k.onResume && !added.includes(k.label))
      .map((k) => k.label);
    start.mutate(
      {
        kind: 'resume',
        jdId: draft.id,
        origin: 'build',
        build: { added, skipped },
        ...(target.kind === 'job' ? { jobId: target.id } : {}),
      },
      {
        onSuccess: (generation) => {
          setLeaving(true);
          router.replace(links.path(target, { run: generation.id, mode: 'build' }));
        },
        // Consent has its own dialog; every other refusal says what it was.
        onError: (error) => {
          if (!isConsentRequired(error))
            showToast(startErrorLine(error, "We couldn't start building it. Try again."), {
              tone: 'error',
            });
        },
      },
    );
  };

  return {
    profile,
    comparison,
    added,
    setAdded,
    create,
    pending: start.isPending || leaving,
    // Only when there is nothing to show: a background refetch that fails keeps the page.
    failed:
      (target.kind === 'jd' ? queryPhase(pasted) : queryPhase(listingJd)) === 'error' ||
      queryPhase(profile) === 'error',
  };
}
