import type { InterviewMark, InterviewQuestion } from '@nextkin/shared/models';

import { cn } from '@/lib/cn';
import { Check, RefreshCw01 } from '@/ui/lineIcons';

/** What a question's disc shows: its number until it is marked, then its mark. */
function Disc({ mark, number }: { mark: InterviewMark; number: number }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-full text-caption-m font-semibold',
        mark === 'confident'
          ? 'bg-feedback-success-surface text-feedback-success-text'
          : mark === 'needs_work'
            ? 'bg-feedback-warning-surface text-feedback-warning-text'
            : 'bg-surface-muted text-text-secondary',
      )}
    >
      {mark === 'confident' ? (
        <Check className="size-3.5" />
      ) : mark === 'needs_work' ? (
        <RefreshCw01 className="size-3.5" />
      ) : (
        number
      )}
    </span>
  );
}

const SAID: Record<InterviewMark, string> = {
  confident: ', confident',
  needs_work: ', needs work',
  unmarked: '',
};

/** The set's questions beside the one being answered; any of them opens with a click. */
export function QuestionList({
  questions,
  numberOf,
  currentId,
  onPick,
}: {
  questions: readonly InterviewQuestion[];
  /** Its place in the whole set, whatever the filter shows. */
  numberOf: (id: string) => number;
  currentId?: string;
  onPick: (index: number) => void;
}) {
  return (
    <ol aria-label="Questions" className="flex flex-col gap-1">
      {questions.map((question, index) => {
        const current = question.id === currentId;
        return (
          <li key={question.id}>
            <button
              type="button"
              aria-current={current || undefined}
              onClick={() => onPick(index)}
              className={cn(
                'flex w-full items-start gap-3 rounded-md px-3 py-2.5 text-left text-body-m transition-colors duration-press ease-standard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
                current
                  ? 'bg-surface-brand-strong font-semibold text-text-primary'
                  : 'text-text-secondary hover:bg-surface-muted',
              )}
            >
              <Disc mark={question.mark} number={numberOf(question.id)} />
              <span className="line-clamp-2 pt-0.5">{question.prompt}</span>
              <span className="sr-only">{SAID[question.mark]}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
