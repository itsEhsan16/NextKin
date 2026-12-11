import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import type { ListRowArt } from './ListRow';

/**
 * The one size every illustrated section icon is drawn at, at 390 (owner, 2026-12-10): card
 * headers on the resume, profile, support, billing and company screens, and the Profile/Settings
 * rows. Before this each place picked its own width (19.5 to 36), so the same icon looked a
 * different size from screen to screen.
 */
export const ART_ICON_BOX = 32;

/**
 * An illustrated icon fitted inside a square `ART_ICON_BOX` box, centred, keeping its own shape:
 * a wide icon fills the width, a tall one the height. The box is always the same size, so titles
 * beside it line up the same way everywhere.
 */
export function ArtIcon({ art, style }: { art: ListRowArt; style?: StyleProp<ViewStyle> }) {
  const { u } = useTheme();
  const fit = Math.min(ART_ICON_BOX / art.w, ART_ICON_BOX / art.h);
  return (
    <View
      style={[
        {
          width: u(ART_ICON_BOX),
          height: u(ART_ICON_BOX),
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <art.Icon width={u(art.w * fit)} height={u(art.h * fit)} />
    </View>
  );
}
