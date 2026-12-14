import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { a11yButton, a11yHeader, hitSlopFor } from '@/lib';
import { useTheme, type TypographyRole } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

export type SectionHeaderProps = {
  title: string;
  /** Kept for callers; every section heading reads as title3 (UX audit DS-1). */
  variant?: Extract<TypographyRole, 'title3' | 'title2'>;
  /** Trailing link ("View all"). Rendered only when `onAction` is set. */
  actionLabel?: string;
  onAction?: () => void;
  /** A control in the link's place (a sort button). Ignored when `onAction` is set. */
  trailing?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Section title row with an optional trailing text link. */
export function SectionHeader({
  title,
  variant = 'title3',
  actionLabel = 'View all',
  onAction,
  trailing,
  style,
}: SectionHeaderProps) {
  const { colors, spacing, s } = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing[3],
        },
        style,
      ]}
    >
      {/* Every section reads as the redesign’s title3 (§176); `variant` is kept for callers. */}
      <Text {...a11yHeader(title)} variant="title3" numberOfLines={1} style={{ flexShrink: 1 }}>
        {title}
      </Text>
      {onAction ? (
        <Pressable
          {...a11yButton(`${actionLabel} ${title}`)}
          feedback="subtle"
          // The link is ~38pt tall on its own; 22 lifts the target to the 44pt minimum.
          hitSlop={hitSlopFor(s(22))}
          onPress={onAction}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: s(2) }}>
            <Text variant="footnote" color="brand">
              {actionLabel}
            </Text>
            <Icon name="ChevronRight" size={s(14)} color={colors.brand} />
          </View>
        </Pressable>
      ) : (
        (trailing ?? null)
      )}
    </View>
  );
}
