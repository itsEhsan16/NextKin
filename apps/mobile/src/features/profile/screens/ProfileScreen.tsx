import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { RefreshControl, View, type ScrollViewInstance } from 'react-native';

import { qk, useCurrentUser, useProfile } from '@/data/queries';
import { useTheme } from '@/theme';
import { IconButton } from '@/ui/IconButton';
import { ListRow, RowGroup } from '@/ui/ListRow';
import { Screen } from '@/ui/Screen';
import { StateView } from '@/ui/StateView';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { Text } from '@/ui/Text';

import { CompletenessCard } from '../components/CompletenessCard';
import { GapInterviewCard } from '../components/GapInterviewCard';
import { ProfileIdentity } from '../components/ProfileIdentity';
import { ProfileIdentitySkeleton, ProfileSkeleton } from '../components/ProfileSkeleton';
import { ProfileStatsCard } from '../components/ProfileStatsCard';
import { useProfileActions } from '../hooks/useProfileActions';
import { PROFILE_ROW_ART as ART } from '../profileRowArt';

// The page rhythm (UX audit Phase 3): spacing.section between every block, header included.

/**
 * PROFILE 01 + 02 (Figma 95:2390 / 95:2514) — one scroll screen; the second artboard is this
 * screen scrolled. Preference pickers and the two confirms are sheets raised through
 * profileStore; everything else links out (undesigned flows land on placeholders).
 */
export function ProfileScreen() {
  const { sizes, spacing } = useTheme();
  const actions = useProfileActions();
  const queryClient = useQueryClient();

  const user = useCurrentUser();
  const profile = useProfile();

  const scrollRef = useRef<ScrollViewInstance>(null);

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.profile.all }),
        queryClient.invalidateQueries({ queryKey: qk.user.all }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);

  // Opened from Home's greeting since §195, not a tab: the pushed-page header, with Back
  // returning there and no bell of its own (UX audit P2, DS-2).
  // Settings, Support and Account live on their own page behind the gear (UX audit Phase 4, N5).
  const titleRow = (
    <ScreenHeader
      title="Profile"
      onBack={actions.leaveProfile}
      trailing={
        <IconButton
          icon="Settings01"
          label="Settings"
          variant="outline"
          onPress={actions.openSettings}
        />
      }
    />
  );

  // The loaded page's header box and spacing (§191): the identity row stands in the header as a
  // block and the cards below it, so nothing moves when the profile lands.
  const headerStyle = {
    gap: sizes.titleRowGap,
    paddingBottom: spacing.section,
  };

  if (user.isPending || profile.isPending) {
    return (
      <Screen
        scroll
        edges={['top', 'bottom']}
        header={
          <>
            {titleRow}
            <ProfileIdentitySkeleton />
          </>
        }
        headerStyle={headerStyle}
        contentContainerStyle={{ gap: spacing.section }}
      >
        <ProfileSkeleton />
      </Screen>
    );
  }

  // Data-first: a failed background refresh keeps the profile on screen — only a query with
  // nothing to show is an error.
  if (!user.data || !profile.data) {
    return (
      <Screen header={titleRow}>
        <StateView
          tone="danger"
          icon="AlertTriangle"
          title="Couldn’t load your profile"
          message="Check your connection and try again."
          actionLabel="Try again"
          onAction={() => {
            void user.refetch();
            void profile.refetch();
          }}
        />
      </Screen>
    );
  }

  const current = profile.data;

  return (
    <Screen
      scroll
      edges={['top', 'bottom']}
      scrollRef={scrollRef}
      // A fragment, not a View: fragments are not host nodes, so both rows become direct flex
      // children of the header box and its `gap` spaces them the way the container's did.
      header={
        <>
          {titleRow}
          <ProfileIdentity user={user.data} profile={current} onEdit={actions.editProfile} />
        </>
      }
      // `paddingBottom` rather than a `paddingTop` on the content, though both draw 15 at rest:
      // the completeness badge is absolutely positioned 7.5 *below* ProfileIdentity's own box, and
      // as content padding that ink would fall over the scroller — a later sibling, so it paints
      // on top, and Android clips it outright. Keeping it here also means no `overflow: 'hidden'`.
      headerStyle={headerStyle}
      // The device pass that once widened this to 28 (groups read as one wall) is now answered by
      // the board itself: 31 between cards, 37 before each group.
      contentContainerStyle={{ gap: spacing.section }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <ProfileStatsCard stats={current.stats} />

      {/* The next-step chips only; the ring above carries the percentage (UX audit P1). */}
      <CompletenessCard profile={current} onOpenStep={actions.openNextStep} />

      <GapInterviewCard onOpen={actions.openGapInterview} />

      {/* Rows carry icon and title only (toreview.md 38.2) — the board hides every value. */}
      <RowGroup title="Career profile" inset="art">
        <ListRow art={ART.experience} label="Work experience" onPress={actions.openExperience} />
        <ListRow art={ART.education} label="Education" onPress={actions.openEducation} />
        <ListRow art={ART.skills} label="Skills" onPress={actions.openSkills} />
        <ListRow
          art={ART.certifications}
          label="Certifications"
          onPress={actions.openCertifications}
        />
        <ListRow art={ART.links} label="Links" onPress={actions.openLinks} />
      </RowGroup>

      <View style={{ gap: spacing.heading }}>
        <RowGroup title="Job preferences" inset="art">
          <ListRow
            art={ART.desiredRoles}
            label="Desired roles"
            onPress={actions.openDesiredRoles}
          />
          <ListRow art={ART.locations} label="Locations & remote" onPress={actions.openLocations} />
          <ListRow art={ART.minSalary} label="Minimum salary" onPress={actions.openMinSalary} />
          <ListRow art={ART.availability} label="Availability" onPress={actions.openAvailability} />
        </RowGroup>
        <Text variant="footnote" color="textSecondary">
          Only used for matching — never shown on your resume.
        </Text>
      </View>
    </Screen>
  );
}
