'use client';

import {
  INTERVIEW_GENERIC_LABEL,
  interviewMarkCounts,
  type InterviewSet,
} from '@nextkin/shared/models';
import Link from 'next/link';

import { cn } from '@/lib/cn';
import { formatRelativeTime, formatShortDate } from '@/lib/format';
import { cardSurface } from '@/ui/Card';
import { CompanyLogo } from '@/ui/CompanyLogo';
import { iconButton } from '@/ui/iconButton';
import { TrashIcon } from '@/ui/icons';
import { ProgressBar } from '@/ui/ProgressBar';
import { Tag } from '@/ui/Tag';

import { interviewSetHref } from '../interviewLibrary';

/**
 * One practice set (the phone's INTERVIEW 01 card): whose it is, its size and age, and the marks
 * left on it. The whole card opens it. A set written from a job title alone says so (V2 §7.15).
 */
export function InterviewSetCard({
  set,
  earlier,
  interviewAt,
  onDelete,
}: {
  set: InterviewSet;
  /** A newer set exists for the same resume or role. */
  earlier: boolean;
  /** When the interview it's for is, where an application says. */
  interviewAt?: string;
  onDelete: () => void;
}) {
  const counts = interviewMarkCounts(set);
  return (
    <div
      className={cn(
        cardSurface,
        'relative flex h-full flex-col gap-4 p-5 transition-shadow duration-press ease-standard hover:shadow-popover',
      )}
    >
      <div className="flex items-start gap-3.5">
        <CompanyLogo company={set.company ?? set.roleTitle ?? set.title} variant="tile" />
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-title-l font-semibold text-text-primary">
            <Link
              href={interviewSetHref(set.id)}
              className="after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand-600"
            >
              {set.title}
            </Link>
          </h2>
          <p className="mt-1 text-body-s text-text-tertiary">
            {counts.total} questions · {formatRelativeTime(set.createdAt)}
            {earlier && ' · Earlier set'}
          </p>
          {interviewAt && (
            <p className="mt-1 text-body-s font-semibold text-text-brand">
              Interview {formatShortDate(interviewAt)}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label={`Delete ${set.title}`}
          onClick={onDelete}
          className={cn(
            iconButton,
            'relative -mr-2 -mt-1.5 text-text-tertiary hover:text-danger-600',
          )}
        >
          <TrashIcon aria-hidden className="size-4" />
        </button>
      </div>
      <div className="mt-auto flex flex-col gap-3">
        <ProgressBar
          value={counts.total ? counts.marked / counts.total : 0}
          label="Questions marked"
          fillClassName="bg-success-600"
        />
        <div className="flex flex-wrap gap-2">
          {counts.confident > 0 && <Tag tone="success">{counts.confident} confident</Tag>}
          {counts.needsWork > 0 && (
            <Tag tone="warning">
              {counts.needsWork} {counts.needsWork === 1 ? 'needs' : 'need'} work
            </Tag>
          )}
          {counts.unmarked > 0 && <Tag tone="neutral">{counts.unmarked} to go</Tag>}
          {set.source === 'standalone' && <Tag tone="neutral">{INTERVIEW_GENERIC_LABEL}</Tag>}
        </div>
      </div>
    </div>
  );
}
