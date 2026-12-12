import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { scaledSheet, useTheme, type ColorToken } from '@/theme';
import { Icon, type LineIconName } from '@/ui/Icon';
import { Text } from '@/ui/Text';

export type PillTone =
  'neutral' | 'brand' | 'solid' | 'success' | 'warning' | 'danger' | 'outline' | 'plain';

export type PillProps = {
  label: string;
  tone?: PillTone;
  /** A dot before the label, in the label's colour — an application's status, a count of marks. */
  dot?: boolean;
  /** A line icon before the label, in the label's colour. */
  icon?: LineIconName;
  /** Artwork before the label that carries its own colours (the match sparkle, the AI sparkle). */
  leading?: ReactNode;
  /** True when the row around it already says what the pill says, so a reader hears it once. */
  decorative?: boolean;
  style?: StyleProp<ViewStyle>;
};

// At 390: 10 either side, 4 above and below, 4 between the mark and the label (UX audit K1).
const PAD_X = 10 / 0.75;
const PAD_Y = 4 / 0.75;
const GAP = 4 / 0.75;
const DOT = 6 / 0.75;

type Look = { bg: ColorToken | 'transparent'; fg: ColorToken; border?: ColorToken };

const TONES: Record<PillTone, Look> = {
  neutral: { bg: 'surfaceSubtle', fg: 'textBody' },
  brand: { bg: 'brandSurface', fg: 'brand' },
  /** The filled pill: a base resume's "Base" tag. */
  solid: { bg: 'surfaceSelected', fg: 'textOnBrand' },
  success: { bg: 'successSurface', fg: 'success' },
  warning: { bg: 'warningSurface', fg: 'warningStrong' },
  danger: { bg: 'dangerSurface', fg: 'danger' },
  outline: { bg: 'transparent', fg: 'textSecondary', border: 'borderDefault' },
  /** White on a grey surface — the assistant's "Out of scope" (577:6537). */
  plain: { bg: 'surfaceCard', fg: 'textBody' },
};

/**
 * The one status pill (UX audit Phase 5, K1): fully rounded, a 12pt bold label, one size and a
 * fixed set of tones. Static — a pill that does something is a chip or a button (or wraps this one
 * in a Pressable, as the AI pill does). Feature pills only map their domain onto a tone.
 */
export function Pill({
  label,
  tone = 'neutral',
  dot = false,
  icon,
  leading,
  decorative = false,
  style,
}: PillProps) {
  const { colors, radii } = useTheme();
  const styles = useStyles();
  const look = TONES[tone];

  return (
    <View
      accessibilityElementsHidden={decorative}
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
      style={[
        styles.pill,
        {
          borderRadius: radii.full,
          backgroundColor: look.bg === 'transparent' ? 'transparent' : colors[look.bg],
        },
        look.border ? { borderWidth: 1, borderColor: colors[look.border] } : null,
        style,
      ]}
    >
      {leading}
      {dot ? (
        <View
          style={[styles.dot, { borderRadius: radii.full, backgroundColor: colors[look.fg] }]}
        />
      ) : null}
      {icon ? <Icon name={icon} size="xs" color={colors[look.fg]} /> : null}
      <Text variant="microStrong" color={look.fg} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const useStyles = scaledSheet((s) => ({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 1,
    gap: s(GAP),
    paddingHorizontal: s(PAD_X),
    paddingVertical: s(PAD_Y),
  },
  dot: { width: s(DOT), height: s(DOT) },
}));
