import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { a11yButton, useReducedMotion } from '@/lib';
import { motion, scaledSheet, useTheme } from '@/theme';
import { Illustration } from '@/ui/kit';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

import SparkleTip from '../../../../assets/icons/sparkle-tip.svg';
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
      {/* "Try asking" as the web's assistant panel sets it (owner's reference, 2026-12-13): the
          sparkle and a small caps label, then grey pills that wrap from the left, each led by
          the same sparkle. One tap asks. */}
      <View style={styles.tryBlock}>
        <View style={styles.tryHead} accessibilityRole="header">
          <TipSparkle width={16} />
          <Text variant="eyebrow" color="textTertiary">
            TRY ASKING
          </Text>
        </View>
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
                style={[styles.chip, { backgroundColor: colors.surfaceSubtle }]}
              >
                <TipSparkle width={12} />
                <Text variant="footnote" color="ink" style={styles.chipText}>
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

/** The next questions under a finished answer, in the same grey pills: one tap asks. */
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
          style={[styles.chip, { backgroundColor: colors.surfaceSubtle }]}
        >
          <TipSparkle width={12} />
          <Text variant="footnote" color="ink" style={styles.chipText}>
            {prompt}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The web's "Try asking" sparkle (`SparkleTipIllustration`), one brand colour. */
const TIP_RATIO = 14.6929 / 15;

function TipSparkle({ width }: { width: number }) {
  const { s } = useTheme();
  return <SparkleTip width={s(width)} height={s(width * TIP_RATIO)} />;
}

const useStyles = scaledSheet((_s, u, _space, r) => ({
  root: { gap: u(24), paddingTop: u(16) },
  head: { alignItems: 'center', gap: u(10) },
  tryBlock: { gap: u(10) },
  tryHead: { flexDirection: 'row', alignItems: 'center', gap: u(8) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: u(8) },
  chipWrap: { maxWidth: '100%' },
  chipText: { flexShrink: 1 },
  follow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: u(8),
    paddingLeft: u(42),
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(6),
    paddingLeft: u(12),
    paddingRight: u(14),
    paddingVertical: u(8),
    borderRadius: r.full,
    maxWidth: '100%',
  },
}));
