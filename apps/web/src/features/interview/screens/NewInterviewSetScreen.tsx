'use client';

import {
  INTERVIEW_COST_NOTE,
  INTERVIEW_START_FAILED,
  interviewAllowance,
  interviewSpentNote,
} from '@nextkin/shared/interview/interviewQuota';
import { INTERVIEW_GENERIC_LABEL } from '@nextkin/shared/models';
import {
  isConsentRequired,
  queryPhase,
  useGeneration,
  useGenerationWatchProblem,
  useInterviewSetForGeneration,
  useInterviewSets,
  useResumes,
  useStartGeneration,
  useSubscription,
} from '@nextkin/shared/queries';
import { startErrorLine } from '@nextkin/shared/tailor/customize';
import Link from 'next/link';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { LeaveButton, leaveRun } from '@/features/create/components/LeaveButton';
import { RunProgress } from '@/features/create/components/RunProgress';
import {
  backButton,
  finalButton,
  FlowFooter,
  FlowHeader,
  flowPage,
  panel,
  StepHeading,
  stepCard,
  stepShell,
  upgradeButton,
} from '@/features/create/jobFlow/FlowChrome';
import { interviewLines } from '@/features/create/runLines';
import { ResumePicker } from '@/features/tailor/flow/ResumePicker';
import { cn } from '@/lib/cn';
import { PLANS_LINK, PRO_ON_SALE } from '@/lib/sales';
import { useGuardedRouter } from '@/navigation/guardedRouter';
import { fieldBox } from '@/ui/fieldBox';
import { NavInterviewPrepIllustration, SparkleIllustration } from '@/ui/illustrations';
import { InfoCircle } from '@/ui/lineIcons';
import { pageFrame } from '@/ui/pageFrame';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Skeleton } from '@/ui/Skeleton';
import { StableLabel } from '@/ui/StableLabel';
import { StateView } from '@/ui/StateView';

import {
  INTERVIEW_HREF,
  interviewSetHref,
  newSetHref,
  type NewSetQuery,
} from '../interviewLibrary';

type Mode = 'resume' | 'role';
const MODES = [
  { id: 'resume', label: 'From a resume' },
  { id: 'role', label: 'By role title' },
] as const;
const STEPS = ['What it’s about', 'Your questions'] as const;
const ROLE_MIN = 3;
const ROLE_MAX = 120;

function Frame({ step, children }: { step: number; children: ReactNode }) {
  return (
    <div className={cn(pageFrame, flowPage)}>
      <FlowHeader
        backHref={INTERVIEW_HREF}
        backLabel="Back to Interview Prep"
        eyebrow="Interview Prep"
        title="New question set"
        steps={STEPS}
        step={step}
      />
      <div key={step} className="flex flex-1 animate-reveal flex-col">
        {children}
      </div>
    </div>
  );
}

/** `/interview/new`: the choice, then the writing once a run is in the address. */
export function NewInterviewSetScreen(query: NewSetQuery) {
  return query.run ? <Writing {...query} run={query.run} /> : <Setup {...query} />;
}

/**
 * The phone's INTERVIEW 02 / 03 in the web's flow frame: a resume (and the job it was tailored to)
 * or a role title alone. The plan's cap is per resume, so it is read off the sets already written
 * for the chosen one, and is said before the work rather than after it (§13.5).
 */
function Setup({ resumeId, jobId, role: givenRole }: NewSetQuery) {
  const router = useGuardedRouter();
  const resumes = useResumes();
  const subscription = useSubscription();
  const sets = useInterviewSets();
  const start = useStartGeneration();
  const roleId = useId();

  const [chosenMode, setMode] = useState<Mode>('resume');
  const [chosenId, setChosenId] = useState(resumeId);
  const [role, setRole] = useState(givenRole ?? '');
  const [refused, setRefused] = useState(false);

  const documents = (resumes.data ?? []).filter(
    (resume) => resume.docType === 'resume' && resume.status === 'ready',
  );
  // With no resume the role title is the one way in, and it always works.
  const noResumes = resumes.isSuccess && documents.length === 0;
  const mode: Mode = noResumes ? 'role' : chosenMode;
  const resume =
    documents.find((item) => item.id === chosenId) ??
    documents.find((item) => item.isBase) ??
    documents[0];

  const failedRead = [resumes, sets, subscription].filter((q) => queryPhase(q) === 'error');
  if (failedRead.length > 0)
    return (
      <Frame step={0}>
        <StateView
          tone="danger"
          title="We couldn’t get this ready"
          message="Check your connection and try again."
          actionLabel="Try again"
          onAction={() => failedRead.forEach((q) => void q.refetch())}
        />
      </Frame>
    );
  if (!resumes.data || !sets.data || !subscription.data)
    return (
      <Frame step={0}>
        <Skeleton className="h-110 rounded-xl" />
      </Frame>
    );

  const target = mode === 'resume' ? resume?.id : undefined;
  const allowance = interviewAllowance(sets.data, target, subscription.data.usage);
  const typed = role.trim();
  const roleShort = typed.length < ROLE_MIN;
  const roleError =
    mode === 'role' && refused && roleShort
      ? 'Add the role title the questions are for.'
      : undefined;

  const write = () => {
    if (mode === 'role' ? roleShort : !resume) return setRefused(true);
    const forJob = jobId ?? resume?.linkedJobId;
    start.mutate(
      mode === 'resume' && resume
        ? { kind: 'interview', sourceResumeId: resume.id, ...(forJob ? { jobId: forJob } : {}) }
        : {
            kind: 'interview',
            title: typed,
            // A role typed over the job's own title is a different role.
            ...(jobId && typed === givenRole?.trim() ? { jobId } : {}),
          },
      { onSuccess: (generation) => router.replace(newSetHref({ run: generation.id })) },
    );
  };

  // Consent has its own dialog, so its refusal adds no note; any other says what it was.
  const failed = start.isError && !isConsentRequired(start.error);
  const spentNote = interviewSpentNote(
    allowance.perTarget,
    mode === 'resume' ? 'resume' : 'standalone',
    PRO_ON_SALE,
  );
  const note = failed
    ? startErrorLine(start.error, INTERVIEW_START_FAILED)
    : allowance.spent
      ? spentNote
      : INTERVIEW_COST_NOTE;
  const basis = jobId
    ? 'Written for the job you applied to.'
    : resume?.linkedJobId
      ? 'Written for the job this resume is tailored to.'
      : 'This resume isn’t tailored to a job, so the technical questions come from the resume alone.';

  return (
    <Frame step={0}>
      <div className={stepShell}>
        <section aria-labelledby="interview-source" className={stepCard}>
          <div className="px-8 pb-2 pt-8">
            <StepHeading
              id="interview-source"
              title="What should we write questions about?"
              lede="A resume gives questions about your own work. A role title gives the ones everyone is asked."
            />
          </div>
          <div className="flex flex-col gap-5 px-8 pb-8 pt-4">
            {noResumes ? (
              <p className="text-body-m text-text-tertiary">
                You have no resume here yet, so start with a role title.
              </p>
            ) : (
              <SegmentedControl
                segments={MODES}
                value={mode}
                onChange={setMode}
                label="Write questions"
                className="self-start"
              />
            )}
            <div className={panel}>
              {mode === 'resume' ? (
                <ResumePicker
                  resumes={documents}
                  loading={false}
                  failed={false}
                  onRetry={() => void resumes.refetch()}
                  value={resume?.id}
                  onPick={setChosenId}
                  startTab="all"
                />
              ) : (
                <div className="flex max-w-xl flex-col gap-2">
                  <label htmlFor={roleId} className="text-body-m font-semibold text-text-primary">
                    Role title
                  </label>
                  <input
                    id={roleId}
                    value={role}
                    maxLength={ROLE_MAX}
                    placeholder="Senior Data Engineer"
                    aria-invalid={roleError ? true : undefined}
                    onChange={(event) => {
                      setRole(event.target.value);
                      setRefused(false);
                    }}
                    className={cn(
                      fieldBox,
                      'h-control-lg px-3.5 text-body-l font-medium placeholder:font-normal placeholder:text-text-tertiary',
                      roleError && 'border-danger-600',
                    )}
                  />
                  {roleError && (
                    <p role="alert" className="text-body-s text-danger-600">
                      {roleError}
                    </p>
                  )}
                </div>
              )}
              <p className="flex items-start gap-1.5 text-body-m text-text-tertiary">
                <InfoCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
                {mode === 'resume' ? basis : INTERVIEW_GENERIC_LABEL}
              </p>
            </div>
          </div>
        </section>
        <FlowFooter note={note} noteTone={failed ? 'danger' : 'neutral'}>
          <Link href={INTERVIEW_HREF} className={backButton}>
            Back
          </Link>
          {allowance.spent ? (
            <Link href={PLANS_LINK.href} className={upgradeButton}>
              {PLANS_LINK.label}
            </Link>
          ) : (
            <button
              type="button"
              onClick={write}
              // Held until the writing opens: a second press in that gap would start a second set.
              disabled={start.isPending || start.isSuccess}
              className={finalButton}
            >
              <SparkleIllustration aria-hidden className="h-auto w-4" />
              <StableLabel
                label="Write questions"
                busyLabel="Starting…"
                busy={start.isPending || start.isSuccess}
              />
            </button>
          )}
        </FlowFooter>
      </div>
    </Frame>
  );
}

/** The run while it writes; the finished set opens by itself. */
function Writing({ run: runId, ...query }: NewSetQuery & { run: string }) {
  const router = useGuardedRouter();
  const run = useGeneration(runId);
  const watch = useGenerationWatchProblem(runId);
  const ready = run.data?.status === 'ready';
  const set = useInterviewSetForGeneration(ready ? runId : '');
  const setId = ready ? set.data?.id : undefined;
  useEffect(() => {
    if (setId) router.replace(interviewSetHref(setId));
  }, [router, setId]);

  const state = (
    title: string,
    message: string,
    action: { label: string; onAction?: () => void },
  ) => (
    <Frame step={1}>
      <StateView
        tone="danger"
        title={title}
        message={message}
        actionLabel={action.label}
        {...(action.onAction ? { onAction: action.onAction } : { actionHref: newSetHref(query) })}
      />
    </Frame>
  );

  const g = run.data;
  if (queryPhase(run) === 'error' || g?.status === 'failed')
    return state(
      'Your questions didn’t finish',
      g?.error ?? 'Nothing was charged. Go back and try again.',
      { label: 'Try again' },
    );
  if (g && !ready && watch.problem)
    return state(
      watch.problem.permanent ? 'We can’t follow this set' : 'Checking on your questions',
      watch.problem.message,
      { label: 'Check again', onAction: watch.restart },
    );
  // Finished, and its set is gone or can't be read: the library is where it would be.
  if (ready && (set.isError || (set.isSuccess && !set.isFetching && !set.data)))
    return (
      <Frame step={1}>
        <StateView
          title="Your questions are in Interview Prep"
          actionLabel="Open Interview Prep"
          actionHref={INTERVIEW_HREF}
        />
      </Frame>
    );
  if (!g)
    return (
      <Frame step={1}>
        <Skeleton className="h-140 rounded-xl" />
      </Frame>
    );

  return (
    <Frame step={1}>
      <RunProgress
        runId={g.id}
        art={<NavInterviewPrepIllustration aria-hidden className="h-auto w-24" />}
        title="Writing your questions"
        {...(g.title ? { subtitle: g.title } : {})}
        meter="Writing your questions"
        progress={g.progress}
        lines={interviewLines(g)}
        note="Model answers are written from what your resume says."
        action={
          <LeaveButton
            onLeave={() =>
              leaveRun(
                router,
                {
                  runId: g.id,
                  href: newSetHref({ run: g.id }),
                  readyMessage: 'Your practice questions are ready.',
                  failedMessage: 'Your questions didn’t finish. Nothing was charged.',
                },
                'Writing carries on. We’ll let you know here when it’s ready.',
                INTERVIEW_HREF,
              )
            }
          />
        }
      />
    </Frame>
  );
}
