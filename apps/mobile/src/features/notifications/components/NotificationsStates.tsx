import type { FC } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SvgProps } from 'react-native-svg';

import AiResultsIcon from '../../../../assets/icons/create/tailor.svg';
import ApplicationsIcon from '../../../../assets/icons/notifications/arrive-applications.svg';
import ClosingIcon from '../../../../assets/icons/notifications/arrive-closing.svg';
import MatchesIcon from '../../../../assets/icons/notifications/arrive-matches.svg';
import EmptyBellIcon from '../../../../assets/icons/notifications/empty-bell.svg';
import CaughtUpIllustration from '../../../../assets/illustrations/notifications-caught-up.svg';
import { scaledSheet, useTheme } from '@/theme';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { StateView } from '@/ui/StateView';
import { Text } from '@/ui/Text';

/** NOTIF 05's illustration (Figma 395:1409), drawn 289.5 × 221.25 at 390. */
const CAUGHT_UP_ART = { w: 289.5 / 0.75, h: 221.25 / 0.75 } as const;

/**
 * NOTIF 05 (Figma 95:2967) — the feed with nothing left to show under the active filter. Centred
 * in the space under the filters, as the board draws it.
 */
export function NotificationsCaughtUp({ onExplore }: { onExplore: () => void }) {
  const { s } = useTheme();
  const styles = useStyles();

  // The shared empty state (UX audit F5), with the board's own illustration in its art slot.
  return (
    <View style={[styles.fill, styles.center]}>
      <StateView
        illustration={
          <CaughtUpIllustration width={s(CAUGHT_UP_ART.w)} height={s(CAUGHT_UP_ART.h)} />
        }
        title="You’re all caught up"
        message="New matches, application updates and AI results will land here."
        actionLabel="Explore today’s matches"
        onAction={onExplore}
      />
    </View>
  );
}

/** One "what arrives" row of NOTIF 06 (Figma 95:2999). */
type ArrivalRow = {
  key: string;
  /** Each row's illustrated tile (505:93 / 505:102 / 505:114 / 505:137), 39 at 390. */
  Icon: FC<SvgProps>;
  /** Drawn height over 0.75: AI results is the wand, a hair under square. */
  h: number;
  title: string;
  caption: string;
};

/** NOTIF 06's rows: a 54 pitch at 390 with 39 tiles 14.25 in and the text 12 after them. */
const ARRIVAL_ICON = 52;
const ARRIVAL_PAD_X = 14.25 / 0.75;
const ARRIVAL_PAD_Y = (54 - 39) / 2 / 0.75;
const ARRIVAL_TEXT_X = 65.25 / 0.75;

const ARRIVALS: readonly ArrivalRow[] = [
  {
    key: 'matches',
    Icon: MatchesIcon,
    h: ARRIVAL_ICON,
    title: 'New matches',
    caption: 'One batch a day, refreshed each morning',
  },
  {
    key: 'closing',
    Icon: ClosingIcon,
    h: ARRIVAL_ICON,
    title: 'Saved jobs closing',
    caption: '48 hours before the deadline',
  },
  {
    key: 'applications',
    Icon: ApplicationsIcon,
    h: ARRIVAL_ICON,
    title: 'Application updates',
    caption: 'Viewed, stage changes, decisions',
  },
  {
    key: 'ai',
    Icon: AiResultsIcon,
    h: 38.9951 / 0.75,
    title: 'AI results',
    caption: 'Scores, cover letters, tailored drafts',
  },
] as const;

/** The empty bell (505:70): 80 × 61.48 of art at 390. */
const BELL_ART = { w: 80 / 0.75, h: 61.4829 / 0.75 } as const;
/**
 * Respaced board, at 390: lede → card 32.75, card → CTA 28. The column's own gap is part of each.
 */
const CARD_TOP = 32.75 / 0.75;
const CTA_TOP = 28 / 0.75;

/** NOTIF 06 (Figma 95:2989) — the feed before anything has ever arrived. */
export function NotificationsFirstUse({ onPreferences }: { onPreferences: () => void }) {
  const { colors, spacing, s } = useTheme();
  const styles = useStyles();
  const gap = spacing[3];

  return (
    <View style={{ paddingVertical: spacing[6], gap }}>
      {/* The shared empty state (UX audit F5); the card of what arrives stays under it. */}
      <StateView
        illustration={<EmptyBellIcon width={s(BELL_ART.w)} height={s(BELL_ART.h)} />}
        title="No notifications yet"
        message="This is what NextKin will tell you about:"
        style={{ paddingVertical: 0 }}
      />

      <Card radius="card" padding={0} style={{ marginTop: s(CARD_TOP) - gap }}>
        {ARRIVALS.map((row, index) => (
          <View
            key={row.key}
            accessible
            accessibilityLabel={`${row.title}: ${row.caption}`}
            style={[
              styles.arrival,
              {
                gap: s(ARRIVAL_TEXT_X - ARRIVAL_PAD_X - ARRIVAL_ICON),
                paddingHorizontal: s(ARRIVAL_PAD_X),
                paddingVertical: s(ARRIVAL_PAD_Y),
              },
            ]}
          >
            {index > 0 ? (
              <View
                style={[
                  styles.arrivalDivider,
                  { backgroundColor: colors.divider, left: s(ARRIVAL_TEXT_X) },
                ]}
              />
            ) : null}
            <View style={[styles.center, { width: s(ARRIVAL_ICON) }]}>
              <row.Icon width={s(ARRIVAL_ICON)} height={s(row.h)} />
            </View>
            <View style={styles.arrivalText}>
              <Text variant="calloutStrong">{row.title}</Text>
              <Text variant="footnote" color="textSecondary">
                {row.caption}
              </Text>
            </View>
          </View>
        ))}
      </Card>

      <Button
        label="Choose what you get notified about"
        variant="secondary"
        size="xl"
        block
        onPress={onPreferences}
        style={{ marginTop: s(CTA_TOP) - gap }}
      />
    </View>
  );
}

const useStyles = scaledSheet((s) => ({
  center: { alignItems: 'center' },
  fill: { flex: 1, justifyContent: 'center' },
  arrival: { flexDirection: 'row', alignItems: 'center' },
  arrivalDivider: { position: 'absolute', top: 0, right: 0, height: StyleSheet.hairlineWidth },
  arrivalText: { flex: 1, gap: s(1) },
}));
