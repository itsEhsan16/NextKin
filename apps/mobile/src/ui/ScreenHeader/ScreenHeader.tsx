import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { a11yHeader } from '@/lib';
import { useTheme } from '@/theme';
import { IconButton } from '@/ui/IconButton';
import { Text } from '@/ui/Text';

export type ScreenHeaderProps = {
  title: string;
  onBack?: () => void;
  backLabel?: string;
  /** Right-hand action; occupies the slot that otherwise balances the back button. */
  trailing?: ReactNode;
  /**
   * False leaves the centre of the row empty, for a page whose own hero names it (RESUMES 06
   * 577:6937 draws the editor's title slot blank). The hero then carries the page's header role,
   * so the row adds no second one.
   */
  showTitle?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * The header a pushed screen wears: the outline back button, the screen's name centred in that
 * row (as ATS score draws it — Figma 1:2109) and an optional trailing action. The one pushed-page
 * header (UX audit DS-2); its large-title variant had no callers and went in Phase 4 (N7). Phase 9A; the two screens above predate it
 * and are pixel-checked against their artboards, so they keep their hand-rolled rows.
 *
 * The centred title is `headline` (16.5 bold at 390), the size the designed back-button screens
 * draw it — NOTIF 01 (95:2603) and the ATS score panel (95:2313) — so the screens without a
 * board match the ones with one (toreview.md 54).
 *
 * No horizontal gutter of its own. `Screen` already frames it, by whichever route its branch takes:
 * the scroll branch wraps the `header` slot in `frameStyle`, and the static branch's root spreads
 * the same gutter, width cap and centring over the whole page as `contentStyle`. Adding one here
 * would draw it twice and push the header off the rows below it.
 */
export function ScreenHeader({
  title,
  onBack,
  backLabel = 'Back',
  trailing,
  showTitle = true,
  style,
}: ScreenHeaderProps) {
  const { sizes, spacing } = useTheme();

  // Both slots are one back button wide whether or not anything is in them: that symmetry is the
  // only thing holding the centred title on the screen's centre line rather than the row's.
  const slot: ViewStyle = { width: sizes.iconButton };

  return (
    <View style={[styles.row, { paddingTop: spacing.headerTopPushed }, style]}>
      {onBack ? (
        // The redesign's round outline back button (§176), as the create flows draw it.
        <IconButton icon="ArrowLeft" label={backLabel} variant="outline" onPress={onBack} />
      ) : (
        <View style={slot} />
      )}
      {showTitle ? (
        <Text
          {...a11yHeader()}
          variant="title3"
          align="center"
          numberOfLines={1}
          style={styles.centre}
        >
          {title}
        </Text>
      ) : (
        <View style={styles.centre} />
      )}
      {/* At least one button wide, so a lone action balances the back button; wider for two
          (Job detail’s share and save), so neither falls outside the slot’s touch area. */}
      <View style={[styles.trailing, { minWidth: sizes.iconButton }]}>{trailing}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  centre: { flex: 1 },
  trailing: { alignItems: 'flex-end' },
});
