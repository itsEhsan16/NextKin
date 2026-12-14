'use client';

import { useGeneration } from '@nextkin/shared/queries';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import { watchRun } from '@/features/tailor/RunWatcher';
import { TailorScreen } from '@/features/tailor/screens/TailorScreen';
import { TailorLinksProvider, type TailorLinks } from '@/features/tailor/tailorLinks';
import {
  parseTailorStep,
  tailorPath,
  targetPageHref,
  type TailorTargetRef,
} from '@/features/tailor/tailorTarget';
import { showToast } from '@/lib/toast';
import { Drawer } from '@/ui/Drawer';

import { jobsTailorHref, jobsWithoutDrawer } from '../jobTailorHref';

/**
 * "Tailor with AI" on Jobs opens the tailor flow in a drawer over the list (owner, 2026-12-13,
 * as Jobright does): the same steps and screens as `/jobs/<id>/tailor`, nothing redrawn. Each step
 * is a Jobs address (`?tailor=<id>&step=…`), so Back moves between steps and a reload reopens the
 * drawer where it was. Closing it while the resume is being written lets the run carry on: the
 * app says when it is ready, with the way back to it, as "Leave and notify me" does.
 */
export function TailorJobDrawer() {
  const router = useRouter();
  const params = useSearchParams();
  const jobId = params.get('tailor');
  // The drawer keeps showing its job while it slides away, after the address has dropped it.
  const [shown, setShown] = useState(jobId);
  if (jobId && jobId !== shown) setShown(jobId);
  const id = jobId ?? shown;

  const runId = params.get('run');
  const step = parseTailorStep(params.get('step'));
  const resumeId = params.get('resumeId');
  const build = params.get('mode') === 'build';
  const run = useGeneration(runId ?? '');

  const links = useMemo<TailorLinks>(() => {
    const current = new URLSearchParams(params.toString());
    return {
      path: (ref, query) =>
        ref.kind === 'job' ? jobsTailorHref(current, ref.id, query) : tailorPath(ref, query),
      page: (ref) => (ref.kind === 'job' ? jobsWithoutDrawer(current) : targetPageHref(ref)),
    };
  }, [params]);

  // A new step starts at the top of the drawer, as a new page would.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.parentElement?.scrollTo({ top: 0 });
  }, [step, runId]);

  const close = () => {
    const status = run.data?.status;
    if (id && runId && status && status !== 'ready' && status !== 'failed') {
      const source = run.data?.tailor?.sourceResumeId;
      watchRun({
        runId,
        href: jobsTailorHref(new URLSearchParams(), id, {
          run: runId,
          ...(source ? { resumeId: source } : {}),
        }),
        readyMessage: 'Your tailored resume is ready.',
        failedMessage: 'Tailoring didn’t finish. Nothing was charged.',
      });
      showToast('Tailoring carries on. We’ll let you know here when it’s ready.', {
        tone: 'info',
      });
    }
    router.push(jobsWithoutDrawer(new URLSearchParams(params.toString())), { scroll: false });
  };

  const target: TailorTargetRef | null = id ? { kind: 'job', id } : null;
  return (
    <Drawer
      open={jobId != null}
      onOpenChange={(open) => !open && close()}
      title="Tailor your resume"
    >
      <div ref={top} />
      {target && (
        <TailorLinksProvider value={links}>
          <TailorScreen
            key={target.id}
            target={target}
            {...(resumeId ? { resumeId } : {})}
            {...(runId ? { runId } : {})}
            {...(build ? { build } : {})}
            {...(step ? { step } : {})}
          />
        </TailorLinksProvider>
      )}
    </Drawer>
  );
}
