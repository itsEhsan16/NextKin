import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useArtboardStore, useOverlayStore } from '@/dev';
import { a11yButton, haptics } from '@/lib';
import { useTheme } from '@/theme';
import { Screen, Text } from '@/ui';
import { DevButton, DevSection } from '@/ui/dev';
import { Icon } from '@/ui/Icon';

type GalleryRow = { href: Href; title: string; subtitle: string };

const ROWS: readonly GalleryRow[] = [
  { href: '/dev/tokens', title: 'Tokens', subtitle: 'Colours, spacing, radii, shadows' },
  { href: '/dev/typography', title: 'Typography', subtitle: 'Plus Jakarta Sans type ramp' },
  { href: '/dev/motion', title: 'Motion', subtitle: 'Springs, timings, stagger, meter' },
  { href: '/dev/mock', title: 'Mock data', subtitle: 'Latency / empty / error modes' },
  { href: '/dev/filters', title: 'Filters', subtitle: 'Filter chips and the salary range slider' },
  {
    href: '/dev/forms',
    title: 'Forms',
    subtitle: 'Text fields, headers, sticky bars, disclosures',
  },
];

export default function DevIndexRoute() {
  const { colors, spacing, radii, sizes, opacity } = useTheme();
  const router = useRouter();
  const showOverlay = useOverlayStore((s) => s.show);
  const artboard = useArtboardStore((s) => s.enabled);
  const setArtboard = useArtboardStore((s) => s.setEnabled);

  return (
    <Screen scroll edges={[]}>
      <DevSection
        title="Gallery"
        description="Phase 1 foundations. Every value comes from src/theme."
      >
        <View style={{ gap: spacing[2] }}>
          {ROWS.map((row) => (
            <Pressable
              key={row.title}
              {...a11yButton(row.title, row.subtitle)}
              onPress={() => {
                haptics.light();
                router.push(row.href);
              }}
              style={({ pressed }) => [
                styles.row,
                {
                  minHeight: sizes.listRow,
                  paddingHorizontal: spacing[4],
                  paddingVertical: spacing[3],
                  borderRadius: radii.xl,
                  backgroundColor: colors.surfaceSubtle,
                  opacity: pressed ? opacity.pressed : 1,
                },
              ]}
            >
              <View style={[styles.rowText, { gap: spacing[1] }]}>
                <Text variant="title3">{row.title}</Text>
                <Text variant="footnoteRegular" color="textSecondary">
                  {row.subtitle}
                </Text>
              </View>
              <Icon name="ChevronRight" size="sm" color={colors.iconChevron} />
            </Pressable>
          ))}
        </View>
      </DevSection>

      <DevSection
        title="Figma overlay"
        description="Lays the artboard render over the live screen at the same logical width. Opens over whatever screen you are on, so navigate first, then flip between 0% and 100% — anything that drifts jumps out."
      >
        <DevButton
          label="Show overlay"
          onPress={() => {
            showOverlay();
            router.back();
          }}
          grow
        />
      </DevSection>

      <DevSection
        title="Artboard mode"
        description="Lays the app out at the 520px artboard width and scales it to fit. Toggle it on any screen: if nothing moves the scaling is complete; anything that jumps is an unscaled 520-space literal."
      >
        <View style={[styles.segments, { gap: spacing[2] }]}>
          <DevButton label="Off" active={!artboard} onPress={() => setArtboard(false)} grow />
          <DevButton label="On" active={artboard} onPress={() => setArtboard(true)} grow />
        </View>
      </DevSection>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  rowText: { flex: 1 },
  segments: { flexDirection: 'row' },
});
