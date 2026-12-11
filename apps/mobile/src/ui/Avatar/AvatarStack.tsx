import { Image } from 'expo-image';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';
import { Text } from '@/ui/Text';

export type AvatarStackProps = {
  /** Caption after the stack, e.g. "80+ applied". */
  caption?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Three overlapping round avatar photos (Figma: 24px, 2px white ring, -8 overlap) used as social
 * proof on job cards. Decorative: the API has no applicant photos, so — like the web card and the
 * board — one stock face is repeated (owner, 2026-12-10: photos, not grey discs). The grey fills
 * stay underneath as the placeholder while the image decodes.
 */
/** Artboard size; callers pass device-space values, so the default is scaled to match. */
const DEFAULT_SIZE = 24;

const APPLICANT_PHOTO = require('../../../assets/avatars/applicant.png');

export function AvatarStack({ caption, size, style }: AvatarStackProps) {
  const { colors, radii, spacing, s } = useTheme();
  const fills = [colors.avatarStack1, colors.avatarStack2, colors.avatarStack3];
  const box = size ?? s(DEFAULT_SIZE);
  const overlap = Math.round(box / 3);

  return (
    <View
      accessible={caption != null}
      accessibilityLabel={caption}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }, style]}
    >
      <View style={{ flexDirection: 'row' }}>
        {fills.map((fill, index) => (
          <View
            key={fill}
            style={{
              width: box,
              height: box,
              borderRadius: radii.full,
              backgroundColor: fill,
              borderWidth: s(2),
              borderColor: colors.surfaceCard,
              marginLeft: index === 0 ? 0 : -overlap,
              overflow: 'hidden',
            }}
          >
            <Image
              source={APPLICANT_PHOTO}
              contentFit="cover"
              accessible={false}
              style={{ flex: 1, borderRadius: radii.full }}
            />
          </View>
        ))}
      </View>
      {caption ? (
        // "80+ applied" on the Home job card — the one caption this component renders, and one
        // the 390 board took the full 0.75 on. See `homeCardMeta` in src/theme/typography.ts.
        <Text variant="homeCardMeta" color="textSecondary">
          {caption}
        </Text>
      ) : null}
    </View>
  );
}
