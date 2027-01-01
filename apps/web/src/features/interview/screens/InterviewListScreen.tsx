'use client';

import { INTERVIEW_DISCLAIMER, type InterviewSet } from '@nextkin/shared/models';
import {
  queryPhase,
  useApplications,
  useInterviewSets,
  useRemoveInterviewSet,
} from '@nextkin/shared/queries';
import { useMemo, useState } from 'react';

import { cn } from '@/lib/cn';
import { showToast } from '@/lib/toast';
import { useReveal } from '@/lib/useReveal';
import { PageHeader } from '@/navigation/PageHeader';
import { Callout } from '@/ui/Callout';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { emptyList } from '@/ui/EmptyPanel';
import { EmptyStateArt } from '@/ui/illustrations';
import { pageFrameInBar } from '@/ui/pageFrame';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';

import { InterviewSetCard } from '../components/InterviewSetCard';
import { earlierSets, interviewTimes, newSetHref } from '../interviewLibrary';

const NONE: InterviewSet[] = [];
const GRID = 'grid gap-5 md:grid-cols-2 2xl:grid-cols-3';

/**
 * Interview Prep (V2 §7.15), the phone's INTERVIEW 01 on a wide window: every practice set, newest
 * first. Writing again adds a set rather than replacing one, so the older says "Earlier set". The
 * way to a new one is the top bar's button, as on every other library page.
 */
export function InterviewListScreen() {
  const sets = useInterviewSets();
  const applications = useApplications();
  const remove = useRemoveInterviewSet();
  // Kept while the dialog closes, so its words don't vanish under the fade.
  const [target, setTarget] = useState<InterviewSet | null>(null);
  const [confirming, setConfirming] = useState(false);

  const phase = queryPhase(sets);
  const reveal = useReveal(phase !== 'pending');
  const list = sets.data ?? NONE;
  const earlier = useMemo(() => earlierSets(list), [list]);
  const times = useMemo(
    () => interviewTimes(list, applications.data ?? []),
    [list, applications.data],
  );

  return (
    <div className={cn(pageFrameInBar, 'flex flex-col gap-6 pb-10')}>
      <PageHeader title="Interview Prep" />
      {phase === 'pending' ? (
        <div className={GRID} role="status" aria-label="Loading your practice sets">
          {[0, 1, 2].map((card) => (
            <Skeleton key={card} className="h-44 rounded-lg" />
          ))}
        </div>
      ) : phase === 'error' ? (
        <StateView
          tone="danger"
          title="Couldn’t load your practice sets"
          message="Check your connection and try again."
          actionLabel="Try again"
          onAction={() => void sets.refetch()}
          className="py-16"
        />
      ) : list.length === 0 ? (
        <div className={cn(emptyList, reveal && 'animate-reveal')}>
          <StateView
            art={<EmptyStateArt object="headphones" />}
            title="No practice sets yet"
            message="We write practice questions and model answers from your resume and the job it was tailored to. Each set is kept here."
            actionLabel="Write my first set"
            actionHref={newSetHref()}
          />
        </div>
      ) : (
        <ul className={cn(GRID, reveal && 'animate-reveal')}>
          {list.map((set) => {
            const at = times.get(set.id);
            return (
              <li key={set.id}>
                <InterviewSetCard
                  set={set}
                  earlier={earlier.has(set.id)}
                  {...(at ? { interviewAt: at } : {})}
                  onDelete={() => {
                    setTarget(set);
                    setConfirming(true);
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
      {list.length > 0 && <Callout tone="info">{INTERVIEW_DISCLAIMER}</Callout>}

      <ConfirmDialog
        open={confirming}
        title="Delete this practice set?"
        message={`“${target?.title ?? ''}” and the marks you left on it will be gone. Any other sets stay.`}
        confirmLabel="Delete set"
        busyLabel="Deleting…"
        busy={remove.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() =>
          target &&
          remove.mutate(target.id, {
            onSettled: () => setConfirming(false),
            onError: () =>
              showToast('We couldn’t delete that set. Check your connection and try again.', {
                tone: 'error',
              }),
          })
        }
      />
    </div>
  );
}
