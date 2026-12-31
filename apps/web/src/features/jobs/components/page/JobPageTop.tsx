'use client';

import type { Job } from '@nextkin/shared/models';
import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';
import { jdHref } from '@/features/jd/jdHref';
import { buttonClass } from '@/ui/Button';
import { Edit05 } from '@/ui/lineIcons';
import { iconButton } from '@/ui/iconButton';
import { ChevronRightIcon, ExternalLinkIcon } from '@/ui/icons';
import { pressable } from '@/ui/pressable';

import { applyUrl } from '../../jobPageLibrary';
import { hasCompanyDetails } from './JobSections';
import { MarkAppliedButton } from '../MarkAppliedButton';
import { SaveButton } from '../SaveButton';
import { BUTTON_VARIANT } from '@/ui/buttonStyles';

export type JobPageTab = 'overview' | 'company';

const TABS: { id: JobPageTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'company', label: 'Company' },
];

type ListingBar = {
  variant?: 'listing';
  tab: JobPageTab;
  onTab: (tab: JobPageTab) => void;
  onToggleSave: () => void;
  savePending: boolean;
};

/** A job description's own page (toreview §110): no listing facts to show, its own actions. */
type JdBar = { variant: 'jd'; backHref: Route; backLabel: string; actions?: ReactNode };

/**
 * The card's own bar (730:4): back to the jobs, the Overview and Company tabs, Save, and Apply on
 * the employer's site. When it was posted and how many applied sit under the facts (owner,
 * 2026-11-13). The application happens there, so
 * the button opens it in a new tab.
 *
 * On a job description's page the bar keeps its back button and Apply (only when the JD came from
 * a link), drops what only a listing has — tabs, posted, applicants, Save — and carries the page's
 * own actions instead.
 */
export function JobPageTop(props: { job: Job } & (ListingBar | JdBar)) {
  const { job } = props;
  const jd = props.variant === 'jd';
  const back = jd ? props.backHref : ('/jobs' as Route);
  return (
    <div className="flex flex-wrap items-center gap-3 px-8 pt-6">
      <Link
        href={back}
        aria-label={jd ? props.backLabel : 'Back to jobs'}
        className={cn(
          iconButton,
          '-ml-1 bg-neutral-50 text-text-secondary hover:text-text-primary',
        )}
      >
        <ChevronRightIcon aria-hidden className="size-3.5 rotate-180" />
      </Link>
      {jd ? <JdBarEnd job={job} actions={props.actions} /> : <ListingBarEnd {...props} />}
    </div>
  );
}

function ApplyLink({ job }: { job: Job }) {
  return (
    <a
      href={applyUrl(job)}
      target="_blank"
      rel="noreferrer"
      className={cn(
        BUTTON_VARIANT.primary,
        'h-control-md gap-2 rounded-full px-4 text-body-m font-semibold',
      )}
    >
      {/* "Apply" alone below 1280, where the bar is the card's width beside the rail (JB-19);
          the rest stays for screen readers. */}
      <span>
        Apply<span className="max-xl:sr-only"> on company site</span>
      </span>
      <ExternalLinkIcon aria-hidden className="size-3.5" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

function JdBarEnd({ job, actions }: { job: Job; actions?: ReactNode }) {
  return (
    <>
      <span className="text-body-m font-medium text-text-secondary">Job description</span>
      <span className="flex-1" />
      {/* Correct what was read, on a good read too (redesign R5c, audit JD-01: the review was
          reachable only after a failed read). Shown when the page offers its own actions, which
          it does once reading is done. */}
      {actions && (
        <Link
          href={jdHref(job.id, { edit: true })}
          className={buttonClass({ variant: 'secondary', size: 'md', pill: true })}
        >
          <Edit05 aria-hidden className="size-4" />
          Edit details
        </Link>
      )}
      {actions}
      {job.applyUrl && <ApplyLink job={job} />}
    </>
  );
}

function ListingBarEnd({ job, tab, onTab, onToggleSave, savePending }: { job: Job } & ListingBar) {
  return (
    <>
      {/* One tab is no choice: a listing that says nothing of its employer has no Company tab. */}
      {hasCompanyDetails(job) && (
        <div role="tablist" aria-label="Job sections" className="ml-1 flex items-center gap-5">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => onTab(id)}
              className={cn(
                pressable,
                'border-b-2 py-1.5 text-body-m font-medium',
                tab === id
                  ? 'border-brand-600 text-text-brand'
                  : 'border-transparent text-text-secondary hover:text-text-primary',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {/* One group, so a narrow window moves them down together, never Apply alone. */}
      <div className="ml-auto flex items-center gap-3">
        <SaveButton saved={job.isSaved} onToggle={onToggleSave} pending={savePending} />
        <MarkAppliedButton key={job.id} jobId={job.id} pill />
        {/* A closed listing keeps its page, but there's nothing to apply to (audit JB-26); and
            without a link, Apply would have opened an empty href. */}
        {!job.unavailable && applyUrl(job) && <ApplyLink job={job} />}
      </div>
      {job.unavailable && (
        <p
          role="status"
          className="w-full rounded-md bg-feedback-warning-surface px-3 py-2 text-body-s font-medium text-feedback-warning-text"
        >
          This listing has closed. It stays in your saved jobs.
        </p>
      )}
    </>
  );
}
