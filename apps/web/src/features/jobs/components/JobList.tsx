import type { Job } from '@nextkin/shared/models';
import type { Route } from 'next';

import { cn } from '@/lib/cn';
import { useReveal } from '@/lib/useReveal';
import { emptyList } from '@/ui/EmptyPanel';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';
import { EmptyStateArt } from '@/ui/illustrations';

import { JobCard } from './JobCard';
import { StableLabel } from '@/ui/StableLabel';

export type JobListProps = {
  jobs: Job[];
  status: 'pending' | 'error' | 'success';
  selectedId?: string;
  onSelect: (id: string) => void;
  onToggleSave: (id: string) => void;
  savingId?: string;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
  /** Clears the chips and the search, from the empty list (toreview §254). */
  onReset: () => void;
  /** Whether a search or filter is set, so an empty list can say which kind of empty it is. */
  narrowed?: boolean;
};

/** Where wanted roles are edited; browsing with nothing set shows only those roles (§294.4). */
const PREFERENCES_HREF = '/settings?tab=preferences' as Route;

/**
 * The job list, 16px between cards (gap-4). `JobsScreen` puts it in the page's only scroll container.
 * Pagination has no equivalent drawn on the board (only 5 of "124 results" fit, with no page
 * numbers or infinite-scroll affordance) — mobile's `onEndReached` has no clean web analogue
 * here, so a "Load more" button is the pragmatic substitute: existing primitives, no new visual
 * language, per the project's rule for undesigned flows.
 */
export function JobList({
  jobs,
  status,
  selectedId,
  onSelect,
  onToggleSave,
  savingId,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  onRetry,
  onReset,
  narrowed = true,
}: JobListProps) {
  // Whatever replaces the skeleton fades in; a list already cached on arrival shows at once.
  const reveal = useReveal(status !== 'pending');

  if (status === 'pending') {
    return (
      <ul className="flex flex-col gap-4">
        {Array.from({ length: 5 }, (_, index) => (
          <li key={index}>
            {/* A card with a match reason, as most are (`JobCard`). */}
            <Skeleton className="h-[255px] rounded-lg" />
          </li>
        ))}
      </ul>
    );
  }

  if (status === 'error') {
    return (
      <StateView
        className={reveal ? 'animate-reveal' : undefined}
        tone="danger"
        title="Couldn't load jobs"
        message="Check your connection and try again."
        actionLabel="Try again"
        onAction={onRetry}
      />
    );
  }

  if (jobs.length === 0) {
    return (
      // The list keeps its place as one outline, with the way on, as on the other lists (§254).
      <div className={cn(emptyList, reveal && 'animate-reveal')}>
        {narrowed ? (
          <StateView
            art={<EmptyStateArt object="monitor" />}
            title="No jobs match your filters"
            message="Try widening your search or clearing a filter."
            actionLabel="Reset filters"
            onAction={onReset}
          />
        ) : (
          // Nothing set, so nothing to reset: the list follows the roles the person wants, and
          // none of those has an open job yet (toreview §296).
          <StateView
            art={<EmptyStateArt object="monitor" />}
            title="No open jobs in your roles yet"
            message="Jobs here follow the roles in your preferences. Add a role, or search to look at every job."
            actionLabel="Edit job preferences"
            actionHref={PREFERENCES_HREF}
          />
        )}
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-4', reveal && 'animate-rise')}>
      <ul className="flex flex-col gap-4">
        {jobs.map((job) => (
          <li key={job.id}>
            <JobCard
              job={job}
              selected={job.id === selectedId}
              onSelect={() => onSelect(job.id)}
              onToggleSave={() => onToggleSave(job.id)}
              savePending={job.id === savingId}
            />
          </li>
        ))}
      </ul>
      {hasNextPage && (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={isFetchingNextPage}
          className="h-control-md rounded-full border border-border-default bg-surface-card text-body-m font-semibold text-text-primary transition-colors duration-press ease-standard hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-60"
        >
          <StableLabel label="Load more" busyLabel="Loading…" busy={isFetchingNextPage} />
        </button>
      )}
    </div>
  );
}
