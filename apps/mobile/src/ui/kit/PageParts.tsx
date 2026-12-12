import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Image } from 'expo-image';

import { useTheme } from '@/theme';
import { ILLUSTRATIONS, type IllustrationName } from '@/ui/illustrations';
import { SectionHeader } from '@/ui/SectionHeader';

/**
 * A heading over a group of cards. It draws through `SectionHeader`, so every section in the app
 * reads the same: title3 and a "View all" link (UX audit Phase 1, DS-1).
 */
export function KitSection({
  title,
  actionLabel,
  onAction,
  children,
  style,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { spacing } = useTheme();
  return (
    <View style={[{ gap: spacing.heading }, style]}>
      <SectionHeader
        title={title}
        {...(actionLabel ? { actionLabel } : {})}
        {...(onAction ? { onAction } : {})}
      />
      {children}
    </View>
  );
}

/** A redesign illustration by name, decorative, at a square size (390 units). */
export function Illustration({ name, size = 140 }: { name: IllustrationName; size?: number }) {
  const { motion, u } = useTheme();
  // A sized box around the image: on web expo-image's own wrapper collapsed to no height (§178).
  return (
    <View style={{ width: u(size), height: u(size) }}>
      <Image
        source={ILLUSTRATIONS[name]}
        style={{ width: '100%', height: '100%' }}
        contentFit="contain"
        accessible={false}
        // Decoded once and kept; a short fade instead of a pop when it first draws (§191).
        cachePolicy="memory"
        transition={motion.durations.imageFade}
      />
    </View>
  );
}
