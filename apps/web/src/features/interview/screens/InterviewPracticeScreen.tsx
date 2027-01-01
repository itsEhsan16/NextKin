'use client';

import {
  nextMark,
  positionLine,
  practiceView,
  snapshotMarks,
  type MarkSnapshot,
} from '@nextkin/shared/interview/practiceRows';
import {
  INTERVIEW_DISCLAIMER,
  INTERVIEW_PRACTICE_FILTERS,
  type InterviewPracticeFilter,
} from '@nextkin/shared/models';
import { queryPhase, useInterviewSet, useMarkInterviewQuestion } from '@nextkin/shared/queries';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { cn } from '@/lib/cn';
import { isNotFound } from '@/lib/notFound';
import { showToast } from '@/lib/toast';
import { PageHeader } from '@/navigation/PageHeader';
import { Button } from '@/ui/Button';
import { Callout } from '@/ui/Callout';
import { cardPad, cardSurface } from '@/ui/Card';
import { ChevronRightIcon } from '@/ui/icons';
import { ArrowRight, ChevronLeft } from '@/ui/lineIcons';
import { pageFillMin, pageFrame } from '@/ui/pageFrame';
import { ProgressBar } from '@/ui/ProgressBar';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';

import { QuestionCard } from '../components/QuestionCard';
import { QuestionList } from '../components/QuestionList';

const LIBRARY = '/interview' as Route;
const SEGMENTS = INTERVIEW_PRACTICE_FILTERS.map(({ key, label }) => ({ id: key, label }));

/**
 * Practice (V2 §7.15), the phone's INTERVIEW 04 / 05 on a wide window: one question at a time, with
 * the whole set beside it. The marks are saved; whether an answer is showing is not. The filter
 * reads the marks as they stood when it was chosen, so marking a question never takes it away.
 */
export function InterviewPracticeScreen({ id }: { id: string }) {
  const router = useRouter();
  const set = useInterviewSet(id);
  const mark = useMarkInterviewQuestion(id);

  const [filter, setFilter] = useState<InterviewPracticeFilter>('all');
  const [snapshot, setSnapshot] = useState<MarkSnapshot>({});
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());

  if (queryPhase(set) === 'error' || (set.isSuccess && !set.data)) {
    const missing = !set.isError || isNotFound(set.error);
    return (
      <div className={cn(pageFillMin, 'flex items-center justify-center')}>
        {missing ? (
          <StateView
            title="This practice set isn’t available"
            message="It may have been deleted. Your other sets are in Interview Prep."
            actionLabel="Back to Interview Prep"
            actionHref={LIBRARY}
          />
        ) : (
          <StateView
            tone="danger"
            title="Couldn’t load this set"
            message="Check your connection and try again."
            actionLabel="Try again"
            onAction={() => void set.refetch()}
          />
        )}
      </div>
    );
  }

  const data = set.data;
  const view = practiceView(data, filter, snapshot, index);
  const { current, counts } = view;
  const last = view.total > 0 && view.index === view.total - 1;

  const choose = (next: InterviewPracticeFilter) => {
    if (data) setSnapshot(snapshotMarks(data));
    setFilter(next);
    setIndex(0);
  };
  const toggleReveal = () =>
    current &&
    setRevealed((old) => {
      const next = new Set(old);
      if (!next.delete(current.id)) next.add(current.id);
      return next;
    });

  return (
    <div className={cn(pageFrame, 'flex flex-col gap-6 pb-10')}>
      <PageHeader
        eyebrow={
          <Link
            href={LIBRARY}
            className="flex w-fit items-center gap-1.5 rounded-sm transition-colors duration-press ease-standard hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            Interview Prep
            <ChevronRightIcon aria-hidden className="size-3.5" />
          </Link>
        }
        title={data ? data.title : <Skeleton as="span" className="my-[3px] block h-6 w-72" />}
      />

      {!data ? (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Skeleton className="h-96 rounded-lg" />
          <Skeleton className="h-96 rounded-lg" />
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-4">
            {current ? (
              <QuestionCard
                key={current.id}
                question={current}
                revealed={revealed.has(current.id)}
                generic={data.source === 'standalone'}
                onToggleReveal={toggleReveal}
                onMark={(pressed) =>
                  mark.mutate(
                    { questionId: current.id, mark: nextMark(current.mark, pressed) },
                    {
                      onError: () =>
                        showToast('That mark didn’t save. Try again.', { tone: 'error' }),
                    },
                  )
                }
              />
            ) : (
              <div className={cn(cardSurface, cardPad)}>
                <StateView
                  title={filter === 'needs_work' ? 'Nothing needs work' : 'Everything is marked'}
                  actionLabel="Show all questions"
                  onAction={() => choose('all')}
                />
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <Button
                variant="secondary"
                size="lg"
                disabled={view.index === 0}
                icon={<ChevronLeft aria-hidden className="size-4" />}
                onClick={() => setIndex(view.index - 1)}
              >
                Previous
              </Button>
              {last || view.total === 0 ? (
                <Button size="lg" onClick={() => router.push(LIBRARY)}>
                  Finish
                </Button>
              ) : (
                <Button
                  size="lg"
                  trailingIcon={<ArrowRight aria-hidden className="size-4" />}
                  onClick={() => setIndex(view.index + 1)}
                >
                  Next question
                </Button>
              )}
            </div>
            <Callout tone="info">{INTERVIEW_DISCLAIMER}</Callout>
          </div>

          <aside aria-label="This set" className={cn(cardSurface, 'p-5')}>
            <div className="flex items-baseline justify-between gap-3">
              <p aria-live="polite" className="text-body-l font-semibold text-text-primary">
                {positionLine(view)}
              </p>
              <p className="text-body-s text-text-tertiary">
                {counts.marked} of {counts.total} marked
              </p>
            </div>
            <ProgressBar
              value={counts.total ? counts.marked / counts.total : 0}
              label="Questions marked"
              className="mt-3"
              fillClassName="bg-success-600"
            />
            <SegmentedControl
              fill
              segments={SEGMENTS}
              value={filter}
              onChange={choose}
              label="Show questions"
              className="mt-4"
            />
            <div className="-mx-2 mt-3">
              <QuestionList
                questions={view.questions}
                numberOf={(questionId) =>
                  data.questions.findIndex((question) => question.id === questionId) + 1
                }
                currentId={current?.id}
                onPick={setIndex}
              />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
