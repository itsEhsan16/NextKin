import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';

import { jobClashes, type Application, type Job, type ProfilePreferences } from '@/data/models';
import { JOB_SORT_LABEL, SAVED_JOBS_SORT_LABEL } from '@/data/models';
import {
  queryPhase,
  useApplications,
  useCurrentUser,
  useProfile,
  useJobs,
  useSavedJobs,
  useTodaysPicks,
  useUnreadCount,
  useUpdateApplicationStatus,
} from '@/data/queries';
import { GmailUpdates, type GmailUpdatesProps } from '@/features/mail';
import { a11yButton, pluralize, useDebouncedValue, hitSlopLink } from '@/lib';
import { useTabScrollToTop } from '@/navigation';
import { useTabBarLayout, useTheme } from '@/theme';
import { FilterChip } from '@/ui/Chip';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { SegmentedControl, type Segment } from '@/ui/SegmentedControl';
import { Skeleton } from '@/ui/Skeleton';
import { SectionHeader } from '@/ui/SectionHeader';
import { SortControl } from '@/ui/SortControl';
import { StateView } from '@/ui/StateView';
import { Text } from '@/ui/Text';
import { showAppToast } from '@/ui/Toast';

import { JobCard } from '../components/JobCard';
import { JobsEmptyArt } from '../components/JobsEmptyArt';
import { JobsHeader } from '../components/JobsHeader';
import { TodaysPicks } from '../components/TodaysPicks';
import { appliedNote, discoverNote, savedNote } from '../components/jobCardMeta';
import { useJobsActions } from '../hooks/useJobsActions';
import { useSaveJob } from '../hooks/useSaveJob';
import { appliedFilterChips, isRemoteOnly, useJobsStore, type JobsSegment } from '../jobsStore';
import { sortSavedJobs } from '../sortOptions';

const SEGMENTS: readonly Segment<JobsSegment>[] = [
  { key: 'discover', label: 'Discover' },
  { key: 'saved', label: 'Saved' },
  { key: 'applied', label: 'Applied' },
];

/** Figma 1:270 / 1:406 / 1:521 — each tab searches a different set. */
const PLACEHOLDER: Record<JobsSegment, string> = {
  discover: 'Job title, company, skill',
  saved: 'Search saved jobs',
  applied: 'Search your applications',
};

const STATUS_CHIPS = [
  { key: 'all', label: 'All' },
  { key: 'in_review', label: 'In review' },
  { key: 'interview', label: 'Interview' },
  { key: 'closed', label: 'Closed' },
] as const;

const GMAIL_SAVE_FAILED = 'We couldn’t save that. Check your connection and try again.';
const NO_ROWS: never[] = [];

/** JOBS 01–03 — Discover, Saved and Applied as three segments of one screen. */
export function JobsScreen() {
  const { sizes, spacing } = useTheme();
  const tabBar = useTabBarLayout();
  const actions = useJobsActions();
  const listRef = useRef<FlashListRef<JobRow>>(null);

  const segment = useJobsStore((state) => state.segment);
  const setSegment = useJobsStore((state) => state.setSegment);
  const queries = useJobsStore((state) => state.queries);
  const setQuery = useJobsStore((state) => state.setQuery);
  const filters = useJobsStore((state) => state.filters);
  const sort = useJobsStore((state) => state.sort);
  const savedSort = useJobsStore((state) => state.savedSort);
  const appliedStatus = useJobsStore((state) => state.appliedStatus);
  const setAppliedStatus = useJobsStore((state) => state.setAppliedStatus);
  const location = useJobsStore((state) => state.location);
  const remoteOnly = isRemoteOnly(filters);
  const toggleRemoteOnly = useJobsStore((state) => state.toggleRemoteOnly);
  const removeFilter = useJobsStore((state) => state.removeFilter);
  const clearFilters = useJobsStore((state) => state.clearFilters);

  const query = queries[segment];
  const unread = useUnreadCount();
  const picks = useTodaysPicks();
  // `mutate` is stable; the mutation object itself is new on every render, and a callback that
  // depended on it rebuilt `renderItem` — re-rendering every visible card — on each one.
  const { toggle: toggleSaveJob } = useSaveJob();

  // Discover searches server-side, so the term is debounced before it reaches the query key.
  const debouncedQuery = useDebouncedValue(query);
  const discover = useJobs({ ...filters, query: debouncedQuery || undefined }, sort);
  const saved = useSavedJobs();
  const applications = useApplications();
  const preferences = useProfile().data?.preferences;
  const userId = useCurrentUser().data?.id;
  const { mutate: updateStatus } = useUpdateApplicationStatus();
  // A Gmail card the person confirmed (§275): the same status call as a change made by hand.
  const applyFromGmail = useCallback<GmailUpdatesProps['onApply']>(
    (row, status, interviewAt) =>
      updateStatus(
        { id: row.application.id, status, ...(interviewAt ? { interviewAt } : {}) },
        { onError: () => showAppToast(GMAIL_SAVE_FAILED, 'error') },
      ),
    [updateStatus],
  );

  const chips = useMemo(() => appliedFilterChips(filters), [filters]);

  const handleToggleSave = useCallback((job: Job) => toggleSaveJob(job), [toggleSaveJob]);

  // Every segment opens at its top (owner, 2026-12-10). §191 returned each segment to where it was
  // left, but the restore raced the other segment's rows and header and often landed mid-list.
  // The second jump runs after those rows render, so a taller header cannot push the list down.
  const scrollToTop = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
    requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: false }));
  }, []);

  const selectSegment = useCallback(
    (next: JobsSegment) => {
      if (next === segment) return;
      setSegment(next);
      scrollToTop();
    },
    [scrollToTop, segment, setSegment],
  );

  // Any change to the filters — a chip removed, "Clear all", or the filters sheet applied —
  // rebuilds the Discover list, so it starts again at the top. Skips the first render.
  const lastFilters = useRef(filters);
  useEffect(() => {
    if (lastFilters.current === filters) return;
    lastFilters.current = filters;
    scrollToTop();
  }, [filters, scrollToTop]);

  // Each segment feeds the same list with its own rows.
  const rows = useMemo<JobRow[]>(() => {
    if (segment === 'discover') {
      const carousel = new Set((picks.data ?? []).map((job) => job.id));
      // A job already shown in "Today's picks" must not repeat as a row a few hundred px below.
      return (discover.data?.pages.flatMap((page) => page.items) ?? [])
        .filter((job) => !carousel.has(job.id))
        .map((job) => ({ kind: 'discover' as const, job }));
    }
    if (segment === 'saved') {
      // The repo's `listSaved(sort)` already orders these three ways; `useSavedJobs()` takes no
      // argument yet, so the ordering happens here until the hook passes the sort through.
      const items = filterByQuery(sortSavedJobs(saved.data ?? [], savedSort), query);
      return items.map((job) => ({ kind: 'saved' as const, job }));
    }
    return (applications.data ?? [])
      .filter((row) => matchesStatusChip(row.application, appliedStatus))
      .filter((row) => matchesQuery(row.job, query))
      .map((row) => ({ kind: 'applied' as const, job: row.job, application: row.application }));
  }, [
    appliedStatus,
    applications.data,
    discover.data,
    picks.data,
    query,
    saved.data,
    savedSort,
    segment,
  ]);

  const status = STATUS_OF[segment]({ discover, saved, applications });
  const activeQuery =
    segment === 'discover' ? discover : segment === 'saved' ? saved : applications;

  // Re-tapping the Jobs tab returns the list to the top (animated, unlike a segment switch —
  // here the user asked for the movement, so it should be visible).
  useTabScrollToTop(
    'jobs',
    useCallback(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }), []),
  );

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      // Only the visible segment (plus the carousel it owns) needs re-fetching.
      await Promise.all([
        activeQuery.refetch(),
        ...(segment === 'discover' ? [picks.refetch()] : []),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [activeQuery, picks, segment]);

  const { openApplication } = actions;
  // One stable handler for every applied card (§196): an arrow per row defeated JobCard's memo,
  // so each visible card re-rendered with the list.
  const applicationOf = useMemo(
    () =>
      new Map(
        rows.flatMap((row): [string, string][] =>
          row.kind === 'applied' ? [[row.job.id, row.application.id]] : [],
        ),
      ),
    [rows],
  );
  const openApplied = useCallback(
    (job: Job) => {
      const id = applicationOf.get(job.id);
      if (id) openApplication(id);
    },
    [applicationOf, openApplication],
  );
  const renderItem = useCallback(
    ({ item }: { item: JobRow }) => {
      if (item.kind === 'applied') {
        return (
          <JobCard
            job={item.job}
            variant="applied"
            application={item.application}
            footer={appliedNote(item.application)}
            onPress={openApplied}
          />
        );
      }
      const isSaved = item.kind === 'saved';
      return (
        <JobCard
          job={item.job}
          variant={isSaved ? 'saved' : 'discover'}
          {...clashOf(item.job, preferences)}
          footer={isSaved ? savedNote(item.job) : discoverNote(item.job)}
          onPress={actions.openJob}
          onToggleSave={handleToggleSave}
          onTailor={actions.tailorResume}
        />
      );
    },
    [actions.openJob, actions.tailorResume, handleToggleSave, openApplied, preferences],
  );

  // Everything the list header renders from; changing any of it must repaint the header.
  const headerState = useMemo(
    // `query` is deliberately absent: it was here only so keystrokes repainted the search
    // field, and that field is pinned outside the list now. Leaving it in would rebuild the whole
    // list header on every character for nothing.
    () => ({
      segment,
      chips,
      sort,
      savedSort,
      appliedStatus,
      remoteOnly,
      location,
      count: rows.length,
    }),
    [appliedStatus, chips, location, remoteOnly, rows.length, savedSort, segment, sort],
  );

  const picksPhase = queryPhase(picks);
  const refetchPicks = picks.refetch;
  const appliedCount = applications.data?.length ?? 0;

  // Memoised on what it draws, so a keystroke in the pinned search (or any other render) does not
  // rebuild the header — and with it the picks carousel — under the list.
  const listHeader = useMemo(
    () => (
      <View style={{ gap: spacing.stack, paddingBottom: spacing.heading }}>
        {/* Segments sit straight under the search; the location, Remote and active filter chips
            share one row below them, since they only narrow Discover (UX audit J1–J2). */}
        <SegmentedControl segments={SEGMENTS} value={segment} onChange={selectSegment} />

        {segment === 'discover' ? (
          <>
            <View style={[styles.chipRow, { gap: spacing[2] }]}>
              <FilterChip
                label={location}
                variant="picker"
                icon="MarkerPin01"
                onPress={actions.openLocationPicker}
              />
              <FilterChip
                label="Remote only"
                variant="toggle"
                selected={remoteOnly}
                onPress={toggleRemoteOnly}
              />
              {chips.map((chip) => (
                <FilterChip
                  key={chip.key}
                  label={chip.label}
                  variant="removable"
                  onPress={() => removeFilter(chip.key)}
                />
              ))}
              {chips.length > 0 ? (
                <Pressable
                  {...a11yButton('Clear all filters')}
                  feedback="subtle"
                  hitSlop={hitSlopLink}
                  onPress={clearFilters}
                >
                  <Text variant="footnoteStrong">Clear all</Text>
                </Pressable>
              ) : null}
            </View>

            {/* Picks and "All jobs" are sections: a section gap from the controls and between them. */}
            <View style={{ marginTop: spacing.section - spacing.stack, gap: spacing.section }}>
              <TodaysPicks
                picks={picks.data}
                status={picksPhase}
                onPressJob={actions.openJob}
                onToggleSave={handleToggleSave}
                onRetry={() => void refetchPicks()}
              />

              <SectionHeader
                title="All jobs"
                trailing={
                  <SortControl
                    label={JOB_SORT_LABEL[sort]}
                    hint="Changes the job order"
                    onPress={actions.openSort}
                  />
                }
              />
            </View>
          </>
        ) : segment === 'saved' ? (
          <View style={styles.filterRow}>
            <Text variant="footnote" color="textSecondary">
              {pluralize(rows.length, 'saved job')}
            </Text>
            <SortControl
              label={SAVED_JOBS_SORT_LABEL[savedSort]}
              hint="Changes the job order"
              onPress={actions.openSort}
            />
          </View>
        ) : (
          <>
            <GmailUpdates
              userId={userId}
              rows={applications.data ?? NO_ROWS}
              onApply={applyFromGmail}
            />
            <View style={[styles.chipRow, { gap: spacing[2] }]}>
              {STATUS_CHIPS.map((chip) => (
                <FilterChip
                  key={chip.key}
                  label={chip.key === 'all' ? `All · ${appliedCount}` : chip.label}
                  variant="select"
                  selected={appliedStatus === chip.key}
                  onPress={() => setAppliedStatus(chip.key)}
                />
              ))}
            </View>
          </>
        )}
      </View>
    ),
    [
      actions,
      applications.data,
      applyFromGmail,
      appliedCount,
      appliedStatus,
      chips,
      clearFilters,
      handleToggleSave,
      location,
      picks.data,
      picksPhase,
      refetchPicks,
      remoteOnly,
      removeFilter,
      rows.length,
      savedSort,
      segment,
      selectSegment,
      setAppliedStatus,
      sort,
      spacing,
      toggleRemoteOnly,
      userId,
    ],
  );

  // Stable props for the list (§191): built inline they were new every render, so the list
  // re-checked its empty state, end handler and content style on each keystroke and tick.
  const changeQuery = useCallback((value: string) => setQuery(segment, value), [segment, setQuery]);
  const loadMore = useCallback(() => {
    if (segment === 'discover' && discover.hasNextPage && !discover.isFetchingNextPage) {
      void discover.fetchNextPage();
    }
  }, [discover, segment]);
  const listContentStyle = useMemo(
    () => ({
      paddingHorizontal: spacing.gutter,
      // Search → first block, the same seam Resumes has under its search row (toreview.md 54).
      paddingTop: sizes.headerContentGap,
      paddingBottom: tabBar.contentInset,
    }),
    [sizes.headerContentGap, spacing.gutter, tabBar.contentInset],
  );
  const emptyList = (
    <ListPlaceholder
      status={status}
      segment={segment}
      onRetry={() => {
        if (segment === 'discover') void discover.refetch();
        else if (segment === 'saved') void saved.refetch();
        else void applications.refetch();
      }}
      onBrowse={() => selectSegment('discover')}
      onWidenFilters={actions.openFilters}
      onClearFilters={clearFilters}
    />
  );

  return (
    // `padded={false}` is the FlashList's doing — it owns the gutter so TodaysPicks can break
    // out of it — so the header box has to ask for the gutter back explicitly. The centring and
    // maxWidth still come from the root.
    <Screen
      padded={false}
      // The search field is in the header: the list shrinks above the keyboard rather than
      // running under it, and cards dissolve under the pinned header (the list's top padding is
      // deeper than the fade, so at rest it lies on bare page).
      keyboard
      headerFade
      headerStyle={{ paddingTop: spacing.headerTop, paddingHorizontal: spacing.gutter }}
      header={
        <JobsHeader
          query={query}
          onChangeQuery={changeQuery}
          placeholder={PLACEHOLDER[segment]}
          filterCount={segment === 'discover' ? chips.length : 0}
          hasUnread={(unread.data ?? 0) > 0}
          onPressNotifications={actions.openNotifications}
          onPressFilters={actions.openFilters}
        />
      }
    >
      <FlashList
        keyboardShouldPersistTaps="handled"
        ref={listRef}
        data={status === 'success' ? rows : []}
        renderItem={renderItem}
        keyExtractor={rowKey}
        getItemType={rowType}
        ListHeaderComponent={listHeader}
        // The header is state-driven (segment, chips, sort, query). Virtualised lists only
        // re-render their header when something they track changes, so declare it here.
        extraData={headerState}
        ListEmptyComponent={emptyList}
        ItemSeparatorComponent={RowSeparator}
        onEndReached={loadMore}
        // FlashList v2 keeps the visible row in place by default when content above it changes.
        // Here the header itself changes per segment and per filter, so that anchoring left the
        // list part-way down after a switch or a "Clear all" (owner, 2026-12-10).
        maintainVisibleContentPosition={{ disabled: true }}
        onEndReachedThreshold={0.6}
        showsVerticalScrollIndicator={false}
        // The list is the scroller here, so the tab-bar inset belongs on its content. Put it
        // on the Screen instead and the page box shrinks, leaving the background painted under
        // the floating pill and the last card cut off above it.
        contentContainerStyle={listContentStyle}
        refreshControl={
          // Only a pull shows the spinner. Tied to `isRefetching` it also span after every
          // bookmark (the save invalidates the job lists) and every Discover filter change.
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      />
    </Screen>
  );
}

type JobRow =
  | { kind: 'discover'; job: Job }
  | { kind: 'saved'; job: Job }
  | { kind: 'applied'; job: Job; application: Application };

const rowKey = (row: JobRow) => (row.kind === 'applied' ? row.application.id : row.job.id);
const rowType = (row: JobRow) => row.kind;

function RowSeparator() {
  const { spacing } = useTheme();
  return <View style={{ height: spacing.stack }} />;
}

const STATUS_OF: Record<
  JobsSegment,
  (queries: {
    discover: ReturnType<typeof useJobs>;
    saved: ReturnType<typeof useSavedJobs>;
    applications: ReturnType<typeof useApplications>;
  }) => 'pending' | 'error' | 'success'
> = {
  discover: ({ discover }) => queryPhase(discover),
  saved: ({ saved }) => queryPhase(saved),
  applied: ({ applications }) => queryPhase(applications),
};

function ListPlaceholder({
  status,
  segment,
  onRetry,
  onBrowse,
  onWidenFilters,
  onClearFilters,
}: {
  status: 'pending' | 'error' | 'success';
  segment: JobsSegment;
  onRetry: () => void;
  onBrowse: () => void;
  onWidenFilters: () => void;
  onClearFilters: () => void;
}) {
  const { spacing, s } = useTheme();

  if (status === 'pending') {
    return (
      <View style={{ gap: spacing.stack }}>
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} height={s(168)} radius="card" />
        ))}
      </View>
    );
  }

  if (status === 'error') {
    return (
      <StateView
        tone="danger"
        icon="AlertTriangle"
        title="Couldn’t load jobs"
        message="Check your connection and try again."
        actionLabel="Try again"
        onAction={onRetry}
      />
    );
  }

  const empty = EMPTY_COPY[segment];
  const discover = segment === 'discover';
  return (
    <StateView
      illustration={<JobsEmptyArt segment={segment} />}
      title={empty.title}
      message={empty.message}
      actionLabel={empty.actionLabel}
      // Discover's dead end is the filters, so its CTA opens them; the other two tabs are empty
      // because nothing has been saved or applied to yet, and the way out is the Discover list.
      onAction={discover ? onWidenFilters : onBrowse}
      // Only Discover can be "un-emptied" without leaving the tab (JOBS 06, 1:964).
      {...(discover ? { secondaryLabel: 'Clear all filters', onSecondary: onClearFilters } : {})}
      style={{ marginTop: spacing[6] }}
    />
  );
}

type EmptyCopy = {
  title: string;
  message: string;
  actionLabel?: string;
};

/**
 * JOBS 06 (1:958), 07 (1:992) and 08 (1:1025), transcribed verbatim. The redraw (95:993 / 95:1058
 * / 95:1111) kept the copy and swapped each icon tile for an illustration; see `JobsEmptyArt`.
 */
const EMPTY_COPY: Record<JobsSegment, EmptyCopy> = {
  discover: {
    title: 'No jobs match these filters',
    message: 'Try removing a filter, widening your salary range, or including hybrid roles.',
    actionLabel: 'Widen my filters',
  },
  saved: {
    title: 'Nothing saved yet',
    message: 'Save jobs to compare them side by side.',
    actionLabel: 'Browse today’s picks',
  },
  // No button here (owner, 2026-12-10): the Discover tab sits right above, one tap away.
  applied: {
    title: 'No applications yet',
    message:
      'Open a job and tap “Mark as applied”. It shows up here, so you can follow it through.',
  },
};

const normalise = (value: string) => value.trim().toLowerCase();

function matchesQuery(job: Job, query: string): boolean {
  const needle = normalise(query);
  if (!needle) return true;
  return [job.title, job.company, job.location].some((field) => normalise(field).includes(needle));
}

function filterByQuery(jobs: Job[], query: string): Job[] {
  return query ? jobs.filter((job) => matchesQuery(job, query)) : jobs;
}

/** The first thing a listing states that clashes: the Jobs tab labels it, and never hides it. */
function clashOf(job: Job, preferences: ProfilePreferences | undefined): { clash?: string } {
  const [clash] = preferences ? jobClashes(job, preferences) : [];
  return clash ? { clash } : {};
}

function matchesStatusChip(application: Application, chip: string): boolean {
  switch (chip) {
    case 'in_review':
      return application.status === 'in_review' || application.status === 'viewed';
    case 'interview':
      return application.status === 'interview' || application.status === 'offer';
    case 'closed':
      return application.status === 'not_selected' || application.status === 'withdrawn';
    default:
      return true;
  }
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
