import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { a11yButton, useReducedMotion } from '@/lib';
import { motion, scaledSheet, useTheme } from '@/theme';
import { Illustration } from '@/ui/kit';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

import SparkleIcon from '../../../../assets/icons/ai-sparkle-trio.svg';
import type { StarterPrompt } from '../assistantPrompts';

/**
 * An empty chat (§188, §198): the assistant's robot, a greeting by name, and four questions made
 * from what this person has, one full-width chip each. One tap asks.
 */
export function AssistantWelcome({
  firstName,
  prompts,
  onAsk,
  disabled,
}: {
  firstName?: string;
  prompts: readonly StarterPrompt[];
  onAsk: (prompt: string) => void;
  disabled: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const reduced = useReducedMotion();

  return (
    <View style={styles.root}>
      <View style={styles.head}>
        {/* Web’s welcome robot, so both apps greet with the same art (owner, 2026-12-02). */}
        <Illustration name="assistantRobot" size={112} />
        <Text variant="title1" color="ink" align="center" accessibilityRole="header">
          {firstName ? `Hi ${firstName}, how can I help?` : 'How can I help?'}
        </Text>
      </View>
      {/* One full-width chip per question, text from the left, so the sparkles line up down the
          list however long each question runs (owner, 2026-12-02). One tap asks. The lede and the
          "Try asking" heading are gone: the chips say what the assistant is for (UX audit A1). */}
      <View style={styles.tryBlock}>
        <View style={styles.chips}>
          {prompts.map((item, index) => (
            <Animated.View
              key={item.prompt}
              entering={
                reduced
                  ? undefined
                  : FadeInDown.delay(
                      Math.min(index, motion.stagger.maxItems) * motion.stagger.row,
                    ).duration(motion.durations.base)
              }
              // The wrapper is what the row wraps, so it too stops at the screen's width.
              style={styles.chipWrap}
            >
              <Pressable
                {...a11yButton(`Ask: ${item.prompt}`)}
                feedback="scale"
                disabled={disabled}
                onPress={() => onAsk(item.prompt)}
                style={[
                  styles.tryChip,
                  { backgroundColor: colors.surfaceCard, borderColor: colors.borderDefault },
                ]}
              >
                <ChipSparkle />
                <Text variant="callout" color="textBody" style={styles.chipText}>
                  {item.prompt}
                </Text>
              </Pressable>
            </Animated.View>
          ))}
        </View>
      </View>
    </View>
  );
}

/** The next questions under a finished answer: one tap asks. */
export function FollowUpChips({
  prompts,
  onAsk,
}: {
  prompts: readonly string[];
  onAsk: (prompt: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  if (prompts.length === 0) return null;
  return (
    <View style={styles.follow}>
      {prompts.map((prompt) => (
        <Pressable
          key={prompt}
          {...a11yButton(`Ask: ${prompt}`)}
          feedback="subtle"
          onPress={() => onAsk(prompt)}
          style={[styles.chip, { borderColor: colors.brandBorder }]}
        >
          <ChipSparkle />
          <Text variant="footnote" color="ink" style={styles.grow}>
            {prompt}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The web chips' three-star sparkle (the owner's ask, 2026-12-02), at the line's height. */
const SPARKLE_W = 16;
const SPARKLE_H = SPARKLE_W * (21.5496 / 22);

function ChipSparkle() {
  const { s } = useTheme();
  return <SparkleIcon width={s(SPARKLE_W)} height={s(SPARKLE_H)} />;
}

const useStyles = scaledSheet((_s, u, _space, r) => ({
  root: { gap: u(24), paddingTop: u(16) },
  head: { alignItems: 'center', gap: u(10) },
  tryBlock: { gap: u(12) },
  chips: { gap: u(8) },
  tryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(8),
    paddingHorizontal: u(16),
    paddingVertical: u(12),
    borderRadius: r.full,
    borderWidth: 1,
  },
  chipWrap: { alignSelf: 'stretch' },
  chipText: { flexShrink: 1 },
  grow: { flexShrink: 1 },
  follow: { gap: u(8), paddingLeft: u(42), alignItems: 'flex-start' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(8),
    paddingHorizontal: u(12),
    paddingVertical: u(8),
    borderRadius: r.full,
    borderWidth: 1,
    maxWidth: '100%',
  },
}));
