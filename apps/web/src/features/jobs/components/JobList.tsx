import type { Job } from '@nextkin/shared/models';
import type { Route } from 'next';

import { cn } from '@/lib/cn';
import { useNearEnd } from '@/lib/useNearEnd';
import { useReveal } from '@/lib/useReveal';
import { Button } from '@/ui/Button';
import { emptyList } from '@/ui/EmptyPanel';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';
import { EmptyStateArt } from '@/ui/illustrations';

import { JobCard } from './JobCard';

export type JobListProps = {
  jobs: Job[];
  status: 'pending' | 'error' | 'success';
  selectedId?: string;
  onSelect: (id: string) => void;
  onToggleSave: (id: string) => void;
  savingId?: string;
  /** Another page can be asked for now: there is one, and nothing is being fetched. */
  canLoadMore: boolean;
  /** The last page asked for didn't arrive. It waits for Try again instead of asking in a loop. */
  loadMoreFailed: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
  /** Clears the chips and the search, from the empty list (toreview §254). */
  onReset: () => void;
  /** Whether a search or filter is set, so an empty list can say which kind of empty it is. */
  narrowed?: boolean;
  /** The list is the jobs they saved, so an empty one says how to save (audit H14). */
  saved?: boolean;
};

/** A card with a match reason, as most are (`JobCard`). */
const CardSkeleton = () => <Skeleton className="h-[255px] rounded-lg" />;

/** Where wanted roles are edited; browsing with nothing set shows only those roles (§294.4). */
const PREFERENCES_HREF = '/settings?tab=preferences' as Route;

/**
 * The job list, 16px between cards (gap-4). `JobsScreen` puts it in the page's only scroll container.
 * The next page loads by itself before the reader reaches the end (owner, 2026-12-31: "no more
 * clicking"), as on mobile.
 */
export function JobList({
  jobs,
  status,
  selectedId,
  onSelect,
  onToggleSave,
  savingId,
  canLoadMore,
  loadMoreFailed,
  isFetchingNextPage,
  onLoadMore,
  onRetry,
  onReset,
  narrowed = true,
  saved = false,
}: JobListProps) {
  // Whatever replaces the skeleton fades in; a list already cached on arrival shows at once.
  const reveal = useReveal(status !== 'pending');
  const nearEnd = useNearEnd(canLoadMore && !loadMoreFailed, jobs.length, onLoadMore);

  if (status === 'pending') {
    return (
      <ul className="flex flex-col gap-4">
        {Array.from({ length: 5 }, (_, index) => (
          <li key={index}>
            <CardSkeleton />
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
        {saved ? (
          <StateView
            art={<EmptyStateArt object="monitor" />}
            title="No saved jobs yet"
            message="Save a job with its bookmark and it stays here, even after the listing closes."
            actionLabel="Browse jobs"
            onAction={onReset}
          />
        ) : narrowed ? (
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
    <div className={cn('relative flex flex-col gap-4', reveal && 'animate-rise')}>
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
      {/* The next page, on its way: the same card shape the first load shows. */}
      {isFetchingNextPage && (
        <div role="status" aria-label="Loading more jobs">
          <CardSkeleton />
        </div>
      )}
      {loadMoreFailed && !isFetchingNextPage && (
        <div className="flex flex-wrap items-center justify-center gap-3 py-2">
          <p role="alert" className="text-body-m text-text-secondary">
            Couldn’t load more jobs.
          </p>
          <Button variant="secondary" size="sm" onClick={onLoadMore}>
            Try again
          </Button>
        </div>
      )}
      <div
        ref={nearEnd}
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-320 max-h-full"
      />
    </div>
  );
}
