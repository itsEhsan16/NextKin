'use client';

import type { ApplicationStatus, ApplicationWithJob } from '@nextkin/shared/models';
import Link from 'next/link';
import { useState } from 'react';

import { JobMetaRow } from '@/features/jobs/components/JobMetaRow';
import { jobHref } from '@/features/jobs/jobHref';
import { cn } from '@/lib/cn';
import { useReveal } from '@/lib/useReveal';
import { CompanyLogo } from '@/ui/CompanyLogo';
import { DetailCardSkeleton } from '@/ui/DetailCardSkeleton';
import { emptyDetail } from '@/ui/EmptyPanel';
import { PickHint } from '@/ui/PickHint';
import { StateView } from '@/ui/StateView';
import { UnderlineTabs, type UnderlineTab } from '@/ui/UnderlineTabs';
import { HugeArrowRight } from '@/ui/hugeIcons';

import { stageOf } from '../applicationStage';
import { ApplicationOverviewTab } from './ApplicationOverviewTab';
import { ApplicationStatusBadge } from './ApplicationStatusBadge';
import { ApplicationSubmissionTab } from './ApplicationSubmissionTab';
import { FollowUp } from './FollowUp';
import { UpdateStatusMenu } from './UpdateStatusMenu';
import { cardSurface, cardSurfaceLoading } from '@/ui/Card';
import { BUTTON_VARIANT } from '@/ui/buttonStyles';

type ApplicationDetailTab = 'overview' | 'application';

/** The board's tabs (286:1584) less Follow-ups and Notes, which have no model behind them yet. */
const APPLICATION_DETAIL_TABS: readonly UnderlineTab<ApplicationDetailTab>[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'application', label: 'Application' },
];

export type ApplicationDetailPanelProps = {
  row?: ApplicationWithJob;
  /** `'empty'`: nothing to show — no application picked, or none at all (`hasAny`). */
  status: 'pending' | 'error' | 'success' | 'empty';
  hasAny: boolean;
  onRetry: () => void;
  onUpdateStatus: (status: ApplicationStatus) => void;
  /** A status change is being saved. */
  saving?: boolean;
};

/** The card surface every state shares — the Jobs detail card's. */
const CARD = cardSurface;

/** The right column (286:1550), in the same four states as the Jobs detail card. */
export function ApplicationDetailPanel({
  row,
  status,
  hasAny,
  onRetry,
  onUpdateStatus,
  saving = false,
}: ApplicationDetailPanelProps) {
  const reveal = useReveal(status === 'success', row?.application.id);

  // Empty, the card is still the card: as tall as its column, with one quiet line in it. The
  // drawing and the way onward are the list's (owner, 2026-11-15).
  if (status === 'empty') {
    return (
      <div className={emptyDetail}>
        {hasAny ? (
          <PickHint
            art="applications"
            title="Select an application"
            message="Choose one from the list to see where it stands and what comes next."
            note="Every reply starts with one application 📨"
          />
        ) : (
          <PickHint
            art="applications"
            title="Nothing to track yet"
            message="Apply to a job and it will show here."
            note="Every reply starts with one application 📨"
          />
        )}
      </div>
    );
  }

  if (status === 'pending') {
    return (
      // Shrinks to the column and clips, as the loaded card does on a short window.
      <div className={cn(cardSurfaceLoading, 'min-h-0 overflow-hidden p-6')}>
        <DetailCardSkeleton lines={11} />
      </div>
    );
  }

  if (status === 'error' || !row) {
    return (
      <div className={cn(CARD, 'p-6')}>
        <StateView
          tone="danger"
          title="Couldn't load this application"
          message="Check your connection and try again."
          actionLabel="Try again"
          onAction={onRetry}
        />
      </div>
    );
  }

  // Keyed so switching applications resets to Overview and the card's scroll to the top.
  return (
    <ApplicationDetailBody
      key={row.application.id}
      row={row}
      reveal={reveal}
      onUpdateStatus={onUpdateStatus}
      saving={saving}
    />
  );
}

/**
 * The whole card, in the board's order (286:1550): the listing's header with where the
 * application stands, "View Job" and "Update Status" straight under its meta line, as on the Jobs
 * card, then the tabs. Like the Jobs card it keeps its natural height
 * and scrolls as one unit only when the window is shorter than it.
 */
function ApplicationDetailBody({
  row,
  reveal,
  onUpdateStatus,
  saving,
}: {
  row: ApplicationWithJob;
  /** Fade the card's contents in: they replace a skeleton, or another application's details. */
  reveal: boolean;
  onUpdateStatus: (status: ApplicationStatus) => void;
  saving: boolean;
}) {
  const [tab, setTab] = useState<ApplicationDetailTab>('overview');
  const switched = useReveal(true, tab);
  const { application, job } = row;
  const stage = stageOf(row);

  return (
    <section
      aria-label={`${job.title} at ${job.company}`}
      // The frame stays put; its contents fade in (`toreview.md` §84).
      className={cn(CARD, 'min-h-0 overflow-y-auto p-6', reveal && '*:animate-reveal')}
    >
      <div className="flex items-start justify-between">
        <CompanyLogo company={job.company} logoUrl={job.companyLogoUrl} variant="plain" />
        <ApplicationStatusBadge stage={stage} />
      </div>

      <h2 className="mt-4 text-h1 text-text-primary">{job.title}</h2>
      <p className="mt-1 text-body-m text-text-company">{job.company}</p>
      <JobMetaRow job={job} className="mt-3" />

      <div className="mt-5 grid grid-cols-2 gap-3">
        <Link
          href={jobHref(job.id)}
          className={cn(
            BUTTON_VARIANT.primary,
            'h-control-lg gap-2 rounded-md text-body-l font-semibold',
          )}
        >
          View Job
          {/* An app page, not a new tab (AP-12). */}
          <HugeArrowRight className="size-4" />
        </Link>
        <UpdateStatusMenu status={application.status} onChange={onUpdateStatus} saving={saving} />
      </div>
      <FollowUp row={row} />

      <UnderlineTabs
        tabs={APPLICATION_DETAIL_TABS}
        active={tab}
        onChange={setTab}
        label="Application detail"
        className="mt-6"
      />

      {/* Keyed by tab: after the first switch, each tab's content fades in (`toreview.md` §84). */}
      <div key={tab} className={cn('pt-5', switched && 'animate-reveal')}>
        {tab === 'overview' && <ApplicationOverviewTab row={row} stage={stage} />}
        {tab === 'application' && <ApplicationSubmissionTab row={row} stage={stage} />}
      </div>
    </section>
  );
}
