'use client';

import { EMPTY_JOB_FILTERS, type Job, type JobFilters, type JobSort } from '@nextkin/shared/models';
import {
  queryPhase,
  useApplications,
  useCurrentUser,
  useJobCatalogue,
  useJobCount,
  useJobs,
  useJob,
  useSavedJobs,
} from '@nextkin/shared/queries';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import { cn } from '@/lib/cn';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { PageHeader } from '@/navigation/PageHeader';
import { pageFillInBar, pageFillMin, pageFrameInBar } from '@/ui/pageFrame';
import { ResultsBar } from '@/ui/ResultsBar';
import { SegmentedControl, type Segment } from '@/ui/SegmentedControl';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';

import { JobDetailPanel } from '../components/JobDetailPanel';
import { JobFilterChipsRow } from '../components/JobFilterChipsRow';
import { JobList } from '../components/JobList';
import { JobsSearchBar } from '../components/JobsSearchBar';
import { useSaveJob } from '../hooks/useSaveJob';
import { jobPageHref } from '../jobPageLibrary';
import { WEB_JOB_SORT_LABEL } from '../jobSort';
import { openApplyPage } from '../openApplyPage';

const NO_JOBS: Job[] = [];

type JobsView = 'all' | 'saved';
const VIEWS: readonly Segment<JobsView>[] = [
  { id: 'all', label: 'All jobs' },
  { id: 'saved', label: 'Saved' },
];

export type JobsScreenProps = {
  /**
   * A job to open on arrival: `/jobs?job=<id>`, which is how an application's "View Job" lands
   * here. It stays open even when the list doesn't hold it (a closed listing, or one on a later
   * page) until the user picks a job or changes what the list shows.
   */
  initialJobId?: string;
  /** Words to search on arrival: `/jobs?q=…`, from the top bar's search (redesign R4). */
  initialQuery?: string;
  /** The jobs they saved instead of the search: `/jobs?view=saved` (audit H14). */
  initialView?: JobsView;
};

/**
 * "02 · Jobs" (304:2332) — a master-detail layout: the filtered/searched/paginated list and a
 * detail card for whichever job is selected, in the board's 56:44 split. At the compact density
 * (`toreview.md` §16) rather than the board's raw pixels, and fluid rather than a fixed 660/511,
 * so it holds from 1024 up: below 1280 the sidebar is the rail (`toreview.md` §84).
 *
 * The page never scrolls — it is exactly the window's height under the top bar. The header, the
 * search bar, the filter chips and the results bar stay put, and the job list is the one list that
 * scrolls. The detail card stays in place too, at its natural height, and scrolls as a whole only
 * when a job's details are taller than the window.
 *
 * Selection lives in local `useState`, not a URL param — see `toreview.md` §15.1 for why. The
 * one way in from a URL is `?job=`, which `JobsRoute` reads and hands over as `initialJobId`.
 */
export function JobsScreen({ initialJobId, initialQuery, initialView = 'all' }: JobsScreenProps) {
  const router = useRouter();
  const [view, setView] = useState<JobsView>(initialView);
  const showsSaved = view === 'saved';
  const [searchInput, setSearchInput] = useState(initialQuery ?? '');
  const [filters, setFilters] = useState<JobFilters>(EMPTY_JOB_FILTERS);
  const [sort, setSort] = useState<JobSort>('relevance');
  const [selectedId, setSelectedId] = useState<string | undefined>(initialJobId);
  const [pinnedId, setPinnedId] = useState<string | undefined>(initialJobId);
  const unpin = () => setPinnedId(undefined);

  // Search is part of the same filters object as everything else, not a separate query key —
  // debounced here first so typing doesn't mint a new key per keystroke. The salary sliders are
  // too: a drag passes through every step, and each one used to fetch a list and a count.
  const typed = useDebouncedValue(searchInput);
  // Search / Enter applies the words without waiting out the typing pause (audit JB-09).
  const [submitted, setSubmitted] = useState<string | null>(null);
  const debounced = submitted === searchInput ? submitted : typed;
  const salaryMin = useDebouncedValue(filters.salaryMin);
  const salaryMax = useDebouncedValue(filters.salaryMax);
  const effectiveFilters = useMemo<JobFilters>(
    () => ({ ...filters, salaryMin, salaryMax, query: debounced || undefined }),
    [filters, salaryMin, salaryMax, debounced],
  );

  // A new result set starts at its top, not wherever the last one was scrolled to.
  const scrollerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = 0;
  }, [effectiveFilters, sort, view]);

  // Anything narrowed, so the filter row offers Reset (toreview §254).
  const narrowed =
    searchInput.trim() !== '' ||
    JSON.stringify({ ...filters, query: undefined }) !==
      JSON.stringify({ ...EMPTY_JOB_FILTERS, query: undefined });

  const resetJobs = () => {
    unpin();
    setFilters(EMPTY_JOB_FILTERS);
    setSearchInput('');
    setSubmitted('');
  };

  const user = useCurrentUser();
  const applications = useApplications();
  const save = useSaveJob();

  const jobsQuery = useJobs(effectiveFilters, sort);
  const countQuery = useJobCount(effectiveFilters);
  const found = useMemo(
    () => jobsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [jobsQuery.data],
  );
  // Closed listings included: the bookmark is how one is removed.
  const savedQuery = useSavedJobs({ enabled: showsSaved });
  const kept = useMemo(
    () => savedQuery.data?.filter((job) => job.isSaved) ?? [],
    [savedQuery.data],
  );
  const jobs = showsSaved ? kept : found;
  // Data first: a failed background refresh leaves the list on screen (`toreview.md` §84).
  const listStatus = queryPhase(showsSaved ? savedQuery : jobsQuery);

  // Options for the Location/Company chips need the *whole* catalogue, not the filtered result —
  // the fixture set is small (two pages over `JOBS_PAGE_SIZE`), so reading it up front is cheap
  // and avoids a dedicated "distinct values" repo method for one UI need. Its own cache entry, so
  // it never pages the visible list along with it.
  const allJobs = useJobCatalogue().data ?? NO_JOBS;

  // The job actually shown never needs an effect to "sync" it — it's a plain derivation from the
  // current list and whatever the user last clicked. `selectedId` only holds an explicit pick;
  // when there isn't one, or a filter change dropped it out of the visible list, this falls back
  // to the list's own first result during render, not via a setState-in-effect cascade. A pinned
  // deep link wins over all of that until the user does something.
  const activeId =
    pinnedId ??
    (listStatus === 'success'
      ? selectedId && jobs.some((job) => job.id === selectedId)
        ? selectedId
        : jobs[0]?.id
      : selectedId);

  // Opens on the list's own copy of the job, so picking one paints its details at once instead of
  // a skeleton. Until the list arrives there is nothing to pick, and the card waits as a skeleton
  // rather than saying "Select a job" for a moment.
  const detailQuery = useJob(activeId ?? '', { seedFromLists: true });
  const detailStatus = activeId
    ? queryPhase(detailQuery)
    : listStatus === 'pending'
      ? 'pending'
      : 'empty';
  const selectedJob = detailQuery.data;

  const application = selectedJob
    ? applications.data?.find((entry) => entry.application.jobId === selectedJob.id)?.application
    : undefined;

  if (queryPhase(user) === 'error') {
    return (
      <div className={cn(pageFillMin, 'flex items-center justify-center')}>
        <StateView
          tone="danger"
          title="Something went wrong"
          message="We couldn't load your dashboard. Check your connection and try again."
          actionLabel="Try again"
          onAction={() => void user.refetch()}
        />
      </div>
    );
  }

  return (
    <div className={cn(pageFrameInBar, pageFillInBar, 'flex flex-col')}>
      {/* The page's plain name; the work starts under it (owner, 2026-12-14: headers said the same thing three times). */}
      <PageHeader
        title="Jobs"
        aside={
          <SegmentedControl
            segments={VIEWS}
            value={view}
            onChange={(next) => {
              unpin();
              setView(next);
            }}
            label="Which jobs to show"
          />
        }
      />

      {/* Two columns from 1024; below, the list is the page and a card opens the job's own page
          (redesign R5a, audit JB-01: two ~110px columns at 390). */}
      <div className="mt-4 grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[56fr_44fr]">
        <div className="relative flex min-h-0 min-w-0 flex-col gap-4">
          {showsSaved ? (
            <div className="pt-1">
              {listStatus === 'success' ? (
                <p aria-live="polite" className="text-body-l font-bold text-text-primary">
                  {jobs.length} saved {jobs.length === 1 ? 'job' : 'jobs'}
                </p>
              ) : (
                <Skeleton className="h-5 w-24" />
              )}
            </div>
          ) : (
            <>
              <JobsSearchBar
                value={searchInput}
                onChange={(value) => {
                  unpin();
                  setSearchInput(value);
                }}
                onSubmit={() => setSubmitted(searchInput)}
              />
              <JobFilterChipsRow
                filters={filters}
                onChange={(patch) => {
                  unpin();
                  setFilters((current) => ({ ...current, ...patch }));
                }}
                allJobs={allJobs}
                shownJobs={jobs}
                active={narrowed}
                onReset={resetJobs}
              />
              <ResultsBar
                count={countQuery.data}
                loading={countQuery.isPending}
                noun={{ one: 'job', other: 'jobs' }}
                sort={sort}
                sortOptions={WEB_JOB_SORT_LABEL}
                sortLabel={`Sort by: ${WEB_JOB_SORT_LABEL[sort]}`}
                onSortChange={(next) => {
                  unpin();
                  setSort(next);
                }}
              />
            </>
          )}

          {/* The page's one scroller, 8px wider than the column either side so the selected
              card's ring and shadow aren't clipped. */}
          <div
            ref={scrollerRef}
            className="-mx-2 -mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-5 pt-1"
          >
            <JobList
              jobs={jobs}
              status={listStatus}
              selectedId={activeId}
              onSelect={(id) => {
                unpin();
                if (window.matchMedia?.('(width < 64rem)').matches) {
                  router.push(jobPageHref(id));
                  return;
                }
                setSelectedId(id);
              }}
              onToggleSave={(id) => {
                const job = jobs.find((item) => item.id === id);
                if (job) save.toggle(job);
              }}
              savingId={save.savingId}
              canLoadMore={!showsSaved && jobsQuery.hasNextPage && !jobsQuery.isFetching}
              loadMoreFailed={!showsSaved && jobsQuery.isFetchNextPageError}
              isFetchingNextPage={!showsSaved && jobsQuery.isFetchingNextPage}
              onLoadMore={() => void jobsQuery.fetchNextPage()}
              onRetry={() => void (showsSaved ? savedQuery : jobsQuery).refetch()}
              onReset={showsSaved ? () => setView('all') : resetJobs}
              narrowed={narrowed}
              saved={showsSaved}
            />
          </div>
        </div>

        {/* With no job in the list the column keeps the board's empty card (322:2), worded for an
            empty list (owner 2026-12-15, toreview §299; was hidden in §296). */}
        <div className="relative flex min-h-0 min-w-0 flex-col pb-5 max-lg:hidden">
          <JobDetailPanel
            job={selectedJob}
            status={detailStatus}
            hasAny={jobs.length > 0}
            onRetry={() => void detailQuery.refetch()}
            onApply={() => selectedJob && openApplyPage(selectedJob)}
            applied={application != null}
            onToggleSave={() => selectedJob && save.toggle(selectedJob)}
            savePending={save.savingId === selectedJob?.id}
          />
        </div>
      </div>
    </div>
  );
}
