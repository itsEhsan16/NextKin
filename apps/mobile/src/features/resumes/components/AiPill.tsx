import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import SparkleIcon from '../../../../assets/icons/ai-sparkle-trio.svg';
import { a11yButton, hitSlopFor } from '@/lib';
import { useTheme } from '@/theme';
import { Pill } from '@/ui/Pill';
import { Pressable } from '@/ui/Pressable';
import { useLoop } from '@/ui/motion';

// The "✦ AI" pill at 390 (RESUMES 06 577:6987, RESUMES 09 577:9469), in artboard units.
const HEIGHT = 23 / 0.75;
const SPARKLE_W = 12 / 0.75;
const SPARKLE_H = 11.7543 / 0.75;

export type AiPillProps = {
  /**
   * What pressing it does — "Rewrite Skills with AI". Without one the pill is a static mark, as in
   * Fix with AI's header (577:9469).
   */
  actionLabel?: string;
  onPress?: () => void;
  disabled?: boolean;
  /**
   * The AI is working on what this pill started: it stays bright (busy, not unavailable) and its
   * sparkle swells and settles until the work lands.
   */
  working?: boolean;
};

/** The brand-tinted "✦ AI" pill the redesigned resume boards draw on AI actions: the shared `Pill` (UX audit K1). */
export function AiPill({ actionLabel, onPress, disabled = false, working = false }: AiPillProps) {
  const { motion, opacity, s } = useTheme();
  const beat = useLoop(working, motion.loops.twinkle);
  const grow = motion.scales.twinkle - 1;
  const swell = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + Math.sin(Math.PI * beat.value) * grow }],
  }));

  const pill = (
    <Pill
      label="AI"
      tone="brand"
      decorative
      leading={
        <Animated.View style={swell}>
          <SparkleIcon width={s(SPARKLE_W)} height={s(SPARKLE_H)} />
        </Animated.View>
      }
    />
  );

  if (!onPress) return pill;

  return (
    <Pressable
      {...a11yButton(actionLabel ?? 'AI')}
      accessibilityState={{ disabled, busy: working }}
      feedback="scale"
      hitSlop={hitSlopFor(s(HEIGHT))}
      disabled={disabled}
      onPress={onPress}
      style={[
        { alignSelf: 'flex-start' },
        disabled && !working ? { opacity: opacity.disabled } : null,
      ]}
    >
      {pill}
    </Pressable>
  );
}
