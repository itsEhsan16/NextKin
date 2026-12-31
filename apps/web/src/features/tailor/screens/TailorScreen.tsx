'use client';

import { defaultTailorPick, tailorableResumes } from '@nextkin/shared/models';
import {
  queryPhase,
  useCurrentUser,
  useGeneration,
  useResumes,
  useSubscription,
} from '@nextkin/shared/queries';
import type { Route } from 'next';
import { useState, type ReactNode } from 'react';

import { useGuardedRouter } from '@/navigation/guardedRouter';
import { createHref } from '@/features/create/createLibrary';
import { FlowHeader, flowPage } from '@/features/create/jobFlow/FlowChrome';
import { jobFlowHref } from '@/features/create/jobFlow/jobFlow';
import { cn } from '@/lib/cn';
import { PLANS_LINK } from '@/lib/sales';
import { replaceQuery } from '@/lib/replaceQuery';
import { useReveal } from '@/lib/useReveal';
import { CreditPill } from '@/ui/CreditPill';
import { pageFillMin, pageFrame } from '@/ui/pageFrame';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';
import { TimeEstimateNote } from '@/ui/TimeEstimateNote';

import { TailorResumeDialog } from '../components/TailorResumeDialog';
import { TailorRunView } from '../components/TailorRunView';
import { BuildEnhanceStep } from '../flow/BuildSteps';
import { JobLogoTile } from '../flow/EntityRow';
import { EnhanceStep } from '../flow/EnhanceStep';
import { MethodStep } from '../flow/MethodStep';
import { UploadRow } from '../flow/ResumeStep';
import { useBuildFlow } from '../flow/useBuildFlow';
import { useTailorLinks } from '../tailorLinks';
import { useTailorTarget, type TailorStep, type TailorTargetRef } from '../tailorTarget';
import { useTailorChoices, useTailorRun } from '../useTailorRun';

// The owner's mockup (2026-11-11): picking the job and the resume is one step, the keywords the
// second, and the run the third.
const STEPS = ['Job & Resume', 'Choose Keywords', 'Generate Results'] as const;
const STEP_INDEX: Record<TailorStep, number> = { resume: 0, enhance: 1 };

export type TailorScreenProps = {
  target: TailorTargetRef;
  /** The resume picked in step 2; else the base. */
  resumeId?: string;
  /** A run already started: the flow opens on its progress or its result. */
  runId?: string;
  /** Home's Build Resume (toreview §125–§126): a new resume from the profile, not a tailored one. */
  build?: boolean;
  /** Which of the W-FLOW steps (toreview §126): without one, the resume when none is named. */
  step?: TailorStep;
};

/**
 * The job → resume flow after step 1 (W-FLOW 02–04, toreview §126): which resume (or a build from
 * the profile, or no resume yet), the comparison and fix plan, what to add, then the run and its
 * result. One header and one step line throughout; each step is its own address, so Back works.
 */
export function TailorScreen({
  target,
  resumeId: requested,
  runId,
  build = false,
  step: asked,
}: TailorScreenProps) {
  const router = useGuardedRouter();
  const links = useTailorLinks();
  const user = useCurrentUser();
  const resumes = useResumes();
  const subscription = useSubscription();
  const run = useGeneration(runId ?? '');
  const tailorable = tailorableResumes(resumes.data ?? []);
  const [picked, setPicked] = useState<string | undefined>(requested);
  const resumeId = picked ?? defaultTailorPick(tailorable, requested) ?? '';
  const { job, jobError, comparison, refetch } = useTailorTarget(target, resumeId);
  const tailor = useTailorRun(target);
  const choices = useTailorChoices();
  const builder = useBuildFlow(target, build);
  const [choosing, setChoosing] = useState(false);

  const step: TailorStep = asked ?? (requested ? 'enhance' : 'resume');
  const pick = (id: string) => {
    setChoosing(false);
    if (id === resumeId) return;
    setPicked(id);
    choices.resetKeywords();
    // A swap is kept in the address, so a reload keeps the same resume.
    replaceQuery('resumeId', id);
  };
  const switched = useReveal(true, runId ? `run-${run.data?.status === 'ready'}` : step);

  const usage = subscription.data?.usage;
  const limit = usage?.generationsLimit ?? 0;
  const left = Math.max(0, limit - (usage?.generationsUsed ?? 0));
  const spent = usage != null && limit > 0 && left === 0;
  // What the press costs and how long it takes, said where it is pressed (redesign R5d; Jobright
  // §1.5.4). The range is the run screen's own ("Usually 10–20 seconds").
  const quota = spent ? (
    <CreditPill
      state="none"
      text={`All ${limit} tailored resumes used this month`}
      upgradeHref={PLANS_LINK.href}
    />
  ) : (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <CreditPill
        state="cost"
        text={limit > 0 ? `Uses 1 · ${left} left this month` : 'Uses 1 tailored resume'}
      />
      <TimeEstimateNote>Usually takes 10–20 seconds</TimeEstimateNote>
    </span>
  );
  const noResumes = resumes.data != null && tailorable.length === 0;
  const zeroHref = createHref('zero-resume', {
    role: job?.title,
    // A pasted description goes with it too, so the draft is written towards the same job.
    ...(target.kind === 'job' ? { jobId: target.id } : { jdId: target.id }),
  });

  // Each failure names what didn't load (toreview §131); one retry fetches everything again.
  // Only what has nothing to show fails the page: a refetch that fails after a run finished (or
  // after "Check again") used to replace the finished review with this error.
  const runMissing =
    runId != null &&
    queryPhase(run) === 'error' &&
    (run.error as { code?: unknown } | null)?.code === 'NOT_FOUND';
  const failure = jobError
    ? 'We couldn’t load this job'
    : queryPhase(resumes) === 'error'
      ? 'We couldn’t load your resumes'
      : queryPhase(comparison) === 'error'
        ? 'We couldn’t compare your resume with this job'
        : runMissing
          ? 'This run has finished or was removed'
          : runId && queryPhase(run) === 'error'
            ? 'We couldn’t load this tailoring run'
            : builder.failed
              ? 'We couldn’t prepare your new resume'
              : null;
  if (failure) {
    return (
      <div className={cn(pageFillMin, 'flex items-center justify-center')}>
        <StateView
          tone="danger"
          title={failure}
          message={
            runMissing
              ? 'Your resumes are in Resumes. Start again from this job for a new one.'
              : 'Check your connection and try again.'
          }
          actionLabel="Try again"
          {...(runMissing
            ? { actionHref: links.path(target, {}), actionLabel: 'Start again' }
            : {})}
          onAction={() => {
            refetch();
            void resumes.refetch();
            if (runId) void run.refetch();
          }}
        />
      </div>
    );
  }

  const wait = <Skeleton className="h-110 rounded-lg" />;
  let body: ReactNode = wait;
  if (runId) {
    body = (
      <TailorRunView
        target={target}
        run={run.data}
        job={job}
        resumes={tailorable}
        user={user.data}
      />
    );
  } else if (!job || !resumes.data) {
    body = wait;
  } else if (step === 'resume') {
    const hasRoles = (builder.profile.data?.experiences.length ?? 0) > 0;
    body = (
      <MethodStep
        job={job}
        resumeTitle={noResumes ? undefined : tailorable.find((r) => r.id === resumeId)?.title}
        profile={builder.profile.data}
        jobHref={jobFlowHref('build')}
        zeroHref={zeroHref}
        onChangeResume={() => setChoosing(true)}
        onTailor={() => router.push(links.path(target, { step: 'enhance', resumeId }))}
        onProfile={() =>
          router.push(
            hasRoles
              ? links.path(target, { step: 'enhance', mode: 'build' })
              : ('/profile' as Route),
          )
        }
        onUploaded={(id) => router.push(links.path(target, { step: 'enhance', resumeId: id }))}
      />
    );
  } else if (build) {
    const back = links.path(target, { step: 'resume', mode: 'build' });
    if (!builder.comparison) body = wait;
    else
      body = (
        <BuildEnhanceStep
          job={job}
          comparison={builder.comparison}
          added={builder.added}
          onAdded={builder.setAdded}
          allowanceNote={quota}
          spent={spent}
          pending={builder.pending}
          backHref={back}
          onCreate={builder.create}
        />
      );
  } else if (comparison.data) {
    const measured = comparison.data;
    const back = links.path(target, { step: 'resume', resumeId });
    body = (
      <EnhanceStep
        job={job}
        comparison={measured}
        resume={tailorable.find((r) => r.id === resumeId)}
        onChangeResume={() => setChoosing(true)}
        choices={choices}
        allowanceNote={quota}
        spent={spent}
        pending={tailor.pending}
        backHref={back}
        onCreate={() => !spent && tailor.create(measured, choices.choices)}
      />
    );
  }

  const done = runId && run.data?.status === 'ready';
  // Each step before the current one is a link back to it, keeping the resume and the mode.
  const mode = build ? ({ mode: 'build' } as const) : {};
  const kept = resumeId && !build ? { resumeId } : {};
  const stepHrefs = [
    links.path(target, { step: 'resume', ...kept, ...mode }),
    links.path(target, { step: 'enhance', ...kept, ...mode }),
  ];
  return (
    <div className={cn(pageFrame, flowPage)}>
      {/* The finished resume needs no step line (owner, toreview §120): its toolbar has the way back. */}
      {done ? null : job ? (
        <FlowHeader
          backHref={links.page(target)}
          backLabel="Back to the job"
          eyebrow={build ? 'Building for' : 'Tailoring for'}
          title={job.company ? `${job.title} · ${job.company}` : job.title}
          leading={<JobLogoTile job={job} />}
          steps={STEPS}
          step={runId ? STEPS.length - 1 : STEP_INDEX[step]}
          stepHrefs={stepHrefs}
        />
      ) : (
        <Skeleton className="h-10 w-full rounded-md" />
      )}
      <div
        key={runId ? 'run' : step}
        className={cn('flex min-w-0 flex-1 flex-col', switched && 'animate-reveal')}
      >
        {body}
      </div>
      {job && (
        <TailorResumeDialog
          open={choosing}
          onOpenChange={setChoosing}
          target={{ title: job.title, ...(job.company ? { company: job.company } : {}) }}
          resumes={tailorable}
          phase={queryPhase(resumes)}
          onRetry={() => void resumes.refetch()}
          upload={(choose) => <UploadRow onRead={choose} />}
          value={resumeId}
          onContinue={pick}
        />
      )}
    </div>
  );
}
