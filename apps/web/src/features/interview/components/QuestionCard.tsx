'use client';

import {
  INTERVIEW_GENERIC_LABEL,
  INTERVIEW_MARK_LABEL,
  INTERVIEW_QUESTION_KIND_LABEL,
  type InterviewMark,
  type InterviewQuestion,
} from '@nextkin/shared/models';
import { useId } from 'react';

import { cn } from '@/lib/cn';
import { Button } from '@/ui/Button';
import { cardPad, cardSurface } from '@/ui/Card';
import { AiSparkIcon, ChevronDownIcon } from '@/ui/icons';
import { Check, RefreshCw01 } from '@/ui/lineIcons';
import { Tag } from '@/ui/Tag';

type Pressed = Exclude<InterviewMark, 'unmarked'>;

/**
 * One question of practice (V2 §7.15, the phone's INTERVIEW 04 / 05): its tags, the question, the
 * model answer hidden until asked for, then the two marks. Pressing the mark that is set clears it.
 */
export function QuestionCard({
  question,
  revealed,
  generic,
  onToggleReveal,
  onMark,
}: {
  question: InterviewQuestion;
  revealed: boolean;
  /** A set written from a job title alone: §7.15 wants it labelled wherever its questions show. */
  generic: boolean;
  onToggleReveal: () => void;
  onMark: (mark: Pressed) => void;
}) {
  const answerId = useId();
  const mark = (value: Pressed, Icon: typeof Check) => {
    const selected = question.mark === value;
    return (
      <Button
        variant={selected ? 'primary' : 'secondary'}
        size="lg"
        aria-pressed={selected}
        icon={<Icon aria-hidden className="size-4" />}
        onClick={() => onMark(value)}
        className="flex-1"
      >
        {INTERVIEW_MARK_LABEL[value]}
      </Button>
    );
  };

  return (
    <section aria-label="Question" className={cn(cardSurface, cardPad)}>
      <div className="flex flex-wrap gap-2">
        <Tag tone="neutral">{INTERVIEW_QUESTION_KIND_LABEL[question.kind]}</Tag>
        {question.skill && <Tag tone="brand">{question.skill}</Tag>}
        {generic && <Tag tone="neutral">{INTERVIEW_GENERIC_LABEL}</Tag>}
      </div>
      <h2 className="mt-4 text-h1 text-text-primary">{question.prompt}</h2>

      <div className="mt-6 overflow-hidden rounded-lg border border-border-brand bg-surface-brand">
        <button
          type="button"
          aria-expanded={revealed}
          aria-controls={answerId}
          onClick={onToggleReveal}
          className="flex w-full items-center gap-3 px-5 py-4 text-left text-body-l font-semibold text-text-brand transition-opacity duration-press ease-standard hover:opacity-80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
        >
          <AiSparkIcon aria-hidden className="size-5 shrink-0" />
          <span className="flex-1">{revealed ? 'Hide model answer' : 'Show model answer'}</span>
          <ChevronDownIcon
            aria-hidden
            className={cn(
              'size-4 shrink-0 transition-transform duration-fast ease-standard',
              revealed && 'rotate-180',
            )}
          />
        </button>
        {revealed && (
          <div id={answerId} className="animate-reveal border-t border-border-brand px-5 py-5">
            <p className="text-body-l text-text-primary">{question.answer}</p>
            {question.talkingPoints.length > 0 && (
              <>
                <h3 className="mt-5 text-body-m font-semibold text-text-primary">Talking points</h3>
                <ul className="mt-2.5 flex flex-col gap-2.5">
                  {question.talkingPoints.map((point) => (
                    <li key={point} className="flex gap-2.5 text-body-m text-text-secondary">
                      <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-600" />
                      {point}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>

      <p className="mt-6 text-body-m font-semibold text-text-primary">How did that go?</p>
      <div className="mt-2.5 flex gap-3">
        {mark('confident', Check)}
        {mark('needs_work', RefreshCw01)}
      </div>
    </section>
  );
}
