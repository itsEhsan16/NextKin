import Constants from 'expo-constants';
import { View } from 'react-native';

import { useSubscription } from '@/data/queries';
import { gmailConfigured } from '@/features/mail';
import { a11yButton } from '@/lib';
import { scaledSheet, useTheme } from '@/theme';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { ListRow, RowGroup } from '@/ui/ListRow';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { SkeletonListRow } from '@/ui/Skeleton';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { Text } from '@/ui/Text';

import { PlanRow } from '../components/PlanRow';
import { useProfileActions } from '../hooks/useProfileActions';
import { PROFILE_ROW_ART as ART } from '../profileRowArt';

/** Real build metadata arrives with EAS (plan §Phase 7); the build number is the artboard's. */
const VERSION_LINE = `NextKin ${Constants.expoConfig?.version ?? '1.0.0'} (build 128)`;

/**
 * Settings, opened from the gear in Profile's header (UX audit Phase 4, N5). The groups and rows
 * are PROFILE 02's (95:2514) lower half, moved as they were drawn, so Profile keeps the career data
 * and job preferences it is named for. Its sheets (appearance, language, the two confirms) are
 * still raised through profileStore and hosted by `ProfileSheetsHost`.
 */
export function SettingsScreen() {
  const { sizes, spacing, s } = useTheme();
  const styles = useStyles();
  const actions = useProfileActions();
  const subscription = useSubscription();

  return (
    <Screen
      scroll
      edges={['top', 'bottom']}
      header={<ScreenHeader title="Settings" onBack={actions.goBack} />}
      headerStyle={{ paddingBottom: spacing.section }}
      contentContainerStyle={{ gap: spacing.section }}
    >
      <RowGroup title="Preferences" inset="art">
        <ListRow
          art={ART.notifications}
          label="Notification preferences"
          onPress={actions.openNotificationPrefs}
        />
        {/* Appearance and Language are hidden while the app is light-only and English-only
            (owner, 2026-12-13: rows that do nothing come off). Their sheets stay in the host. */}
        {/* Shown once Google has issued this platform a client (§275). */}
        {gmailConfigured() ? (
          <ListRow art={ART.contact} label="Gmail" onPress={actions.openGmail} />
        ) : null}
      </RowGroup>

      <RowGroup title="Support" inset="art">
        <ListRow art={ART.help} label="Help & FAQ" onPress={actions.openHelp} />
        <ListRow art={ART.contact} label="Contact support" onPress={actions.openContact} />
        <ListRow art={ART.rate} label="Rate NextKin" onPress={actions.openRate} />
        <ListRow art={ART.terms} label="Terms of service" onPress={actions.openTerms} />
        <ListRow art={ART.privacy} label="Privacy policy" onPress={actions.openPrivacy} />
      </RowGroup>

      <RowGroup title="Account" inset="art">
        {/* The plan is the group’s first row, not a card above the rows (UX audit P1). Wrapped:
            `openUpgrade` takes an optional reason, and the row has none to give (§85). */}
        {subscription.data ? (
          <PlanRow subscription={subscription.data} onUpgrade={() => actions.openUpgrade()} />
        ) : subscription.isPending ? (
          // Held open while the plan loads, so the rows under it never jump (UX audit F7).
          <SkeletonListRow
            height={sizes.listRow}
            thumb={s(32)}
            lines={1}
            style={{ paddingHorizontal: spacing.cardPad }}
          />
        ) : null}
        <ListRow
          art={ART.emailPassword}
          label="Email & password"
          onPress={actions.openAccountEmail}
        />
        <ListRow art={ART.exportData} label="Export my data" onPress={actions.openExportData} />
        <ListRow
          art={ART.deleteAccount}
          label="Delete account"
          tone="danger"
          accessibilityHint="Asks to confirm"
          onPress={actions.deleteAccount}
        />
      </RowGroup>

      <View style={{ gap: spacing.stack }}>
        {/* The artboard centres this one (95:2586), so it isn’t a ListRow. */}
        <Card radius="card" padding={0}>
          <Pressable
            {...a11yButton('Sign out', 'Asks to confirm')}
            feedback="subtle"
            onPress={actions.signOut}
            style={[styles.signOut, { minHeight: sizes.listRow, gap: spacing[2] + 2 }]}
          >
            <SignOutIcon />
            <Text variant="title3" color="danger">
              Sign out
            </Text>
          </Pressable>
        </Card>
        <Text variant="micro" color="textTertiary" align="center">
          {VERSION_LINE}
        </Text>
      </View>
    </Screen>
  );
}

function SignOutIcon() {
  const { colors } = useTheme();
  return <Icon name="LogOut01" size="sm" color={colors.danger} />;
}

const useStyles = scaledSheet(() => ({
  // The height comes from sizes.listRow at the call site: a raw 58 here takes the flat scale
  // factor and lands at 43.5dp, under the 44pt floor.
  signOut: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
