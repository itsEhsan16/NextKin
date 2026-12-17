import { memo } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInRight } from 'react-native-reanimated';

import type { AssistantMessage } from '@/data/models';
import { useAssistantReply } from '@/data/queries';
import { useAiReportStore } from '@/features/aiReport';
import { a11yButton, copyToClipboard, useReducedMotion } from '@/lib';
import { motion, scaledSheet, useTheme } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Pill } from '@/ui/Pill';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { showAppToast } from '@/ui/Toast';
import { TypingDots } from '@/ui/motion';

import AiSparkle from '../../../../assets/icons/ai-sparkle-trio.svg';
import { plainText } from '../assistantPrompts';
import { RichText } from './RichText';

export type MessageBubbleProps = {
  message: AssistantMessage;
  /** Re-sends the user turn this reply answered. Only offered on a reply that failed mid-way. */
  onRetry?: () => void;
  /** The resume this answer was written against, named under it so the reader knows. */
  contextTitle?: string;
  /**
   * Arrive rather than appear: a sent turn slides in from its side, a reply's first words rise.
   * Only for a turn new on screen; a settled reply swapping in for its streaming copy must not.
   */
  enter?: boolean;
};

const sentIn = FadeInRight.duration(motion.durations.base);
const replyIn = FadeInDown.duration(motion.durations.base);
const statusIn = FadeIn.duration(motion.durations.fast);

const STOPPED_LINE = 'That answer stopped part-way.';
/** A reply that failed before any of it came: there is no "part" to speak of (toreview §262). */
const NO_ANSWER_LINE = 'No answer came back. Ask again.';

/**
 * The assistant's mark, as the web chat draws it (owner, 2026-12-13): the three-colour sparkle on
 * a lavender disc with a brand hairline. Decorative; the row says who spoke.
 */
export function AssistantAvatar({ size = 30 }: { size?: number }) {
  const { colors, u } = useTheme();
  const mark = u(size * 0.56);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: u(size),
        height: u(size),
        borderRadius: u(size) / 2,
        backgroundColor: colors.brandSurface,
        borderWidth: 1,
        borderColor: colors.brandBorder,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AiSparkle width={mark} height={mark * (21.5496 / 22)} />
    </View>
  );
}

/**
 * One turn (V2 §7.16, redesigned §188). Yours sits right on the brand fill; the assistant's reads
 * as text on the page beside its mark, with bold and lists drawn properly, the resume it used
 * named under it, Copy, and Report (Play's AI-generated content policy; toreview §306). A refusal is the same voice with an "Out of scope" pill, never a red
 * error. `memo` over an immutable message: while a reply streams only its own leaf re-renders.
 */
export const MessageBubble = memo(function MessageBubble({
  message,
  onRetry,
  contextTitle,
  enter = false,
}: MessageBubbleProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const reduced = useReducedMotion();
  const openReport = useAiReportStore((state) => state.openReport);
  const animate = enter && !reduced;
  const user = message.role === 'user';
  const refusal = message.refusal != null;
  const failed = message.status === 'failed';
  const done = message.status === 'complete' && !refusal && message.text.length > 0;

  const failedLine = message.text.length > 0 ? STOPPED_LINE : NO_ANSWER_LINE;
  const label = `${user ? 'You' : 'Assistant'}${refusal ? ', out of scope' : ''}: ${plainText(message.text)}${failed ? ` ${failedLine}` : ''}`;

  if (user) {
    return (
      <Animated.View
        entering={animate ? sentIn : undefined}
        style={styles.userRow}
        accessibilityRole="text"
        accessibilityLabel={label}
      >
        <View style={[styles.userBubble, { backgroundColor: colors.brand }]}>
          <Text variant="bodyLg" color="textOnBrand">
            {message.text}
          </Text>
        </View>
      </Animated.View>
    );
  }

  const copy = async () => {
    const result = await copyToClipboard(plainText(message.text));
    showAppToast(result === 'done' ? 'Answer copied' : 'Couldn’t copy on this device');
  };

  return (
    <Animated.View entering={animate ? replyIn : undefined} style={styles.replyRow}>
      <AssistantAvatar />
      <View style={styles.reply}>
        <View accessible accessibilityRole="text" accessibilityLabel={label} style={styles.body}>
          {refusal ? <Pill label="Out of scope" tone="neutral" icon="SlashCircle01" /> : null}
          {message.text.length > 0 ? <RichText text={message.text} /> : null}
        </View>
        {failed ? (
          <View style={styles.failed}>
            <Text variant="footnote" color="textSecondary">
              {failedLine}
            </Text>
            {onRetry ? (
              <Button
                label="Try again"
                variant="outline"
                size="md"
                icon="RefreshCw01"
                onPress={onRetry}
              />
            ) : null}
          </View>
        ) : null}
        {done ? (
          <View style={styles.meta}>
            <Pressable
              {...a11yButton('Copy answer')}
              feedback="subtle"
              onPress={() => void copy()}
              style={[styles.copy, { borderColor: colors.borderSoft }]}
            >
              <Icon name="Clipboard" size="xs" color={colors.textSecondary} />
              <Text variant="footnote" color="textSecondary">
                Copy
              </Text>
            </Pressable>
            <Pressable
              {...a11yButton('Report answer', 'Tell us this answer is offensive, harmful or false')}
              feedback="subtle"
              onPress={() =>
                openReport({ surface: 'assistant', ref: message.id, text: plainText(message.text) })
              }
              style={[styles.copy, { borderColor: colors.borderSoft }]}
            >
              <Icon name="AlertTriangle" size="xs" color={colors.textSecondary} />
              <Text variant="footnote" color="textSecondary">
                Report
              </Text>
            </Pressable>
            {contextTitle ? (
              <View style={styles.source}>
                <Icon name="File04" size="xs" color={colors.iconMuted} />
                <Text variant="footnote" color="textTertiary" numberOfLines={1} style={styles.grow}>
                  {`Used ${contextTitle}`}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
});

export type StreamingBubbleProps = {
  messageId: string;
  onRetry?: () => void;
  contextTitle?: string;
};

/**
 * The one reply in flight. The sole subscriber to `useAssistantReply`, so a token re-renders this
 * leaf and nothing else; once it settles the screen swaps it for a plain `MessageBubble`.
 */
export function StreamingBubble({ messageId, onRetry, contextTitle }: StreamingBubbleProps) {
  const { u } = useTheme();
  const styles = useStyles();
  const reduced = useReducedMotion();
  const reply = useAssistantReply(messageId);
  const message = reply.data;

  if (!message) return null;
  if (message.status !== 'streaming')
    return <MessageBubble message={message} onRetry={onRetry} contextTitle={contextTitle} />;

  if (message.text.length > 0) {
    return (
      <View accessibilityLiveRegion="polite">
        <MessageBubble message={message} enter />
        <View style={[styles.status, styles.writing]}>
          <TypingDots size={u(5)} />
          <Text variant="footnote" color="textTertiary">
            Writing…
          </Text>
        </View>
      </View>
    );
  }

  return (
    <Animated.View
      entering={reduced ? undefined : statusIn}
      accessibilityLiveRegion="polite"
      style={styles.replyRow}
    >
      <AssistantAvatar />
      <View style={[styles.status, styles.thinking]}>
        <TypingDots size={u(5)} />
        {/* Never the resume’s full title: a long one ran off the screen (§198). */}
        <Text variant="footnote" color="textTertiary" numberOfLines={1} style={styles.statusText}>
          {contextTitle ? 'Reading your resume…' : 'Thinking…'}
        </Text>
      </View>
    </Animated.View>
  );
}

const useStyles = scaledSheet((_s, u, _space, r) => ({
  userRow: { flexDirection: 'row', justifyContent: 'flex-end', paddingLeft: u(48) },
  userBubble: {
    paddingHorizontal: u(16),
    paddingVertical: u(11),
    borderTopLeftRadius: u(22),
    borderTopRightRadius: u(22),
    borderBottomLeftRadius: u(22),
    borderBottomRightRadius: u(6),
  },
  replyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: u(12) },
  reply: { flex: 1, gap: u(10), paddingTop: u(4) },
  body: { gap: u(8), alignItems: 'flex-start' },
  failed: { gap: u(8), alignItems: 'flex-start' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: u(12) },
  copy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: u(6),
    paddingHorizontal: u(10),
    paddingVertical: u(5),
    borderRadius: r.full,
    borderWidth: 1,
  },
  source: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: u(6) },
  grow: { flexShrink: 1 },
  status: { flexDirection: 'row', alignItems: 'center', gap: u(8) },
  thinking: { flex: 1, minHeight: u(30) },
  statusText: { flexShrink: 1 },
  writing: { marginTop: u(8), marginLeft: u(42) },
}));
