'use client';

import type { Route } from 'next';

import { useGuardedRouter } from '@/navigation/guardedRouter';
import { cn } from '@/lib/cn';
import { pageFrame } from '@/ui/pageFrame';

import { FlowHeader, flowPage } from './FlowChrome';
import { afterJob, JOB_FLOWS } from './jobFlow';
import { JobStep } from './JobStep';

/**
 * Build Resume and Tailor to a Job (toreview §126): step 1, the job, then on to the comparison and
 * the choices for it. The page sits in the app's frame, full width, as the tailor boards do.
 */
export function JobFlowScreen({
  flow,
  link,
}: {
  flow: 'build' | 'tailor';
  /** `?link=`: a job link typed on the landing page, waiting in the box (audit M7). */
  link?: string;
}) {
  const router = useGuardedRouter();
  const copy = JOB_FLOWS[flow];
  return (
    <div className={cn(pageFrame, flowPage)}>
      <FlowHeader
        backHref={'/' as Route}
        backLabel="Back to Home"
        eyebrow={copy.eyebrow}
        title="Choose the job first"
        steps={copy.steps}
        step={0}
      />
      <JobStep
        flow={flow}
        initialLink={link}
        onPicked={(job) => router.push(afterJob(flow, job))}
      />
    </div>
  );
}
