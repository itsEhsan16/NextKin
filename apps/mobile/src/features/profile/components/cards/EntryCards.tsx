import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { a11yButton, hitSlopFor } from '@/lib';
import { scaledSheet, useTheme } from '@/theme';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

import { EntryTile, type EntryTileContent } from './EntryTile';
import { CARD_RADIUS, ProfileCard } from './ProfileCard';
import { Icon, type LineIconName } from '@/ui/Icon';

// The list cards at 390 (PROFILE 04 573:47, PROFILE 12 577:9050), in artboard units.
const CARD_GAP = 10 / 0.75;
const HEADER_GAP = 12 / 0.75;
const LINE_GAP = 2 / 0.75;
const CHIP_GAP = 6 / 0.75;
const CHIP_PAD_X = 10 / 0.75;
const CHIP_PAD_Y = 4 / 0.75;
const ACTION = 36 / 0.75;
const ADD_MIN_HEIGHT = 86 / 0.75;
const ADD_DISC = 40 / 0.75;
const ADD_BORDER = 1 / 0.75;

export type EntryCardProps = {
  tile: EntryTileContent;
  title: string;
  /** The company or school, in the body grey (573:51). */
  subtitle?: string;
  /** The dates, a step quieter (573:52). */
  meta?: string;
  /** "Current" (573:44), at the header's end. */
  pill?: ReactNode;
  /** The skills or field under the header (573:54). */
  chips?: readonly string[];
  /** A second target at the end — the Links list's Open (577:9048). Replaces the chevron. */
  action?: { icon: LineIconName; label: string; onPress: () => void };
  /** Under the card's press target, so it can hold a target of its own (toreview §146.3). */
  footer?: ReactNode;
  onPress: () => void;
};

/**
 * One entry on a profile list. The card opens the entry's editor; a Links card also carries an
 * Open button, which is its own labelled target rather than a hidden half of the card.
 */
export function EntryCard({
  tile,
  title,
  subtitle,
  meta,
  pill,
  chips,
  action,
  footer,
  onPress,
}: EntryCardProps) {
  const { colors, radii, spacing, s } = useTheme();
  const styles = useStyles();

  const summary = [title, subtitle, meta].filter(Boolean).join(', ');

  const header = (
    <View style={styles.header}>
      <EntryTile tile={tile} />
      <View style={styles.text}>
        <Text variant="title3" numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" color="textBody" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {meta ? (
          <Text variant="micro" color="textSecondary" numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
      {pill}
      {action ? null : <Icon name="ChevronRight" size="sm" color={colors.iconChevron} />}
    </View>
  );

  const chipRow =
    chips && chips.length > 0 ? (
      <View style={styles.chips}>
        {chips.map((chip) => (
          <View
            key={chip}
            style={[
              styles.chip,
              { borderRadius: radii.full, backgroundColor: colors.surfaceSubtle },
            ]}
          >
            <Text variant="micro" color="textBody" numberOfLines={1}>
              {chip}
            </Text>
          </View>
        ))}
      </View>
    ) : null;

  if (action) {
    return (
      <ProfileCard style={[styles.row, { padding: spacing[5] }]}>
        <Pressable
          {...a11yButton(summary, 'Opens this entry')}
          feedback="subtle"
          onPress={onPress}
          style={styles.grow}
        >
          {header}
        </Pressable>
        <Pressable
          {...a11yButton(action.label)}
          feedback="scale"
          hitSlop={hitSlopFor(s(ACTION))}
          onPress={action.onPress}
          style={[
            styles.action,
            { borderRadius: radii.full, backgroundColor: colors.surfaceSubtle },
          ]}
        >
          <Icon name={action.icon} size="sm" color={colors.textPrimary} />
        </Pressable>
      </ProfileCard>
    );
  }

  const label = chips && chips.length > 0 ? `${summary}, ${chips.join(', ')}` : summary;

  if (footer) {
    return (
      <ProfileCard style={{ padding: spacing[5], gap: s(CARD_GAP) }}>
        <Pressable
          {...a11yButton(label, 'Opens this entry')}
          feedback="subtle"
          onPress={onPress}
          style={{ gap: s(CARD_GAP) }}
        >
          {header}
          {chipRow}
        </Pressable>
        {footer}
      </ProfileCard>
    );
  }

  return (
    <Pressable {...a11yButton(label, 'Opens this entry')} feedback="subtle" onPress={onPress}>
      <ProfileCard style={{ padding: spacing[5], gap: s(CARD_GAP) }}>
        {header}
        {chipRow}
      </ProfileCard>
    </Pressable>
  );
}

/** The dashed lavender card that ends a list (573:113): a black plus disc and what it adds. */
export function AddCard({
  title,
  caption,
  onPress,
  style,
}: {
  title: string;
  caption: string;
  onPress: () => void;
  /** Where a board draws the tile at another height — Interview prep's is 90 (577:984). */
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, radii, spacing, s } = useTheme();
  const styles = useStyles();

  return (
    <Pressable
      {...a11yButton(title, caption)}
      feedback="scale"
      onPress={onPress}
      style={[
        styles.add,
        {
          paddingHorizontal: spacing[5],
          borderRadius: s(CARD_RADIUS),
          borderWidth: s(ADD_BORDER),
          borderColor: colors.borderDashed,
          backgroundColor: colors.surfaceNewDoc,
        },
        style,
      ]}
    >
      <View
        style={[styles.disc, { borderRadius: radii.full, backgroundColor: colors.surfaceInverse }]}
      >
        <Icon name="Plus" size="lg" color={colors.textOnDark} />
      </View>
      <View style={styles.text}>
        <Text variant="title3">{title}</Text>
        <Text variant="micro" color="textSecondary">
          {caption}
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = scaledSheet((s) => ({
  header: { flexDirection: 'row', alignItems: 'center', gap: s(HEADER_GAP) },
  text: { flex: 1, gap: s(LINE_GAP) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: s(CHIP_GAP) },
  chip: { paddingHorizontal: s(CHIP_PAD_X), paddingVertical: s(CHIP_PAD_Y) },
  row: { flexDirection: 'row', alignItems: 'center', gap: s(HEADER_GAP) },
  grow: { flex: 1 },
  action: {
    width: s(ACTION),
    height: s(ACTION),
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: s(ADD_MIN_HEIGHT),
    gap: s(HEADER_GAP),
    borderStyle: 'dashed',
  },
  disc: { width: s(ADD_DISC), height: s(ADD_DISC), alignItems: 'center', justifyContent: 'center' },
}));
