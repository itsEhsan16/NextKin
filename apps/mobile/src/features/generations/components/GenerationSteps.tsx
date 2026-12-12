import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import {
  GENERATION_HINTS,
  GENERATION_STEPS,
  generationStepIndex,
  type Generation,
  type GenerationStep,
} from '@/data/models';
import { useAnnounce, useReducedMotion } from '@/lib';
import { scaledSheet, useTheme } from '@/theme';
import { Text } from '@/ui/Text';
import { StepGlyph } from '@/ui/motion';

export type GenerationStepsProps = { generation: Generation };

/** Where a row sits relative to the run: behind it, on it, or still ahead of it. */
type StepState = 'done' | 'current' | 'todo';

const CHECK = 16;
const RING = 15;
const SLOT = 20;
/** The glyph's box: the row's one-line height, so the connector starts under the glyph. */
const ROW = 28;
const LINE = 2;
/** The stepper's width, centred under the hero (owner, 2026-12-10). Fixed, so the column does
 * not shift sideways when a hint line appears or goes. */
const COLUMN = '72%';

/** A11y state per row. The percentage belongs to the hero; a row only says where it stands. */
const STATE_LABEL: Record<StepState, string> = {
  done: 'done',
  current: 'in progress',
  todo: 'waiting',
};

type StepRowProps = {
  step: GenerationStep;
  state: StepState;
  hint: string;
  index: number;
  last: boolean;
};

function StepRow({ step, state, hint, index, last }: StepRowProps) {
  const { colors, motion, spacing, s } = useTheme();
  const styles = useStyles();
  const reduced = useReducedMotion();
  // Each step that starts is spoken on iOS too (UX audit A2).
  useAnnounce(state === 'current' ? `${step.label}, ${STATE_LABEL[state]}` : null);

  // The connector under a finished step fills top to bottom, so the run reads as travelling down
  // the list rather than ticking boxes in place.
  const fill = useSharedValue(state === 'done' ? 1 : 0);
  useEffect(() => {
    const target = state === 'done' ? 1 : 0;
    fill.value = reduced ? target : withTiming(target, { duration: motion.durations.slow });
  }, [fill, motion.durations.slow, reduced, state]);
  const fillStyle = useAnimatedStyle(() => ({ height: `${fill.value * 100}%` }));

  return (
    <Animated.View
      // One element per row: the glyph is decorative and the state is spelled out in words,
      // so a reader hears "Validating, in progress" rather than "circle, Validating".
      accessible
      accessibilityLabel={
        state === 'current' && hint
          ? `${step.label}, ${STATE_LABEL[state]}. ${hint}`
          : `${step.label}, ${STATE_LABEL[state]}`
      }
      entering={
        reduced
          ? undefined
          : FadeInDown.delay(
              Math.min(index, motion.stagger.maxItems) * motion.stagger.row,
            ).duration(motion.durations.base)
      }
      style={[styles.row, { gap: spacing[3] }]}
    >
      <View style={[styles.rail, { width: s(SLOT) }]}>
        <View style={[styles.slot, { height: s(ROW) }]}>
          <StepGlyph state={state} size={s(CHECK)} ringSize={s(RING)} />
        </View>
        {last ? null : (
          <View
            style={[
              styles.line,
              { width: s(LINE), minHeight: spacing[3], backgroundColor: colors.progressTrack },
            ]}
          >
            <Animated.View
              style={[styles.lineFill, { backgroundColor: colors.brand }, fillStyle]}
            />
          </View>
        )}
      </View>

      <View style={[styles.copy, { paddingBottom: last ? 0 : spacing[3] }]}>
        <View style={[styles.label, { minHeight: s(ROW) }]}>
          <Text
            variant={state === 'current' ? 'calloutStrong' : 'callout'}
            color={state === 'todo' ? 'textTertiary' : 'textPrimary'}
          >
            {step.label}
          </Text>
        </View>
        {state === 'current' && hint ? (
          <Animated.View
            // The hint arrives with the step, so each stage announces what it is doing.
            key={step.status}
            entering={reduced ? undefined : FadeIn.duration(motion.durations.base)}
          >
            <Text variant="footnote" color="textSecondary">
              {hint}
            </Text>
          </Animated.View>
        ) : null}
      </View>
    </Animated.View>
  );
}

/**
 * The five pipeline steps of V2 §7.6 as a list, so a running job shows *which* stage it is at
 * and not merely that it is moving: a tick behind it, the turning ring on it, a hollow circle
 * ahead of it — the same `StepGlyph` every checklist in the app uses.
 *
 * No artboard exists for the generation flow (plan §8), so this is built from existing
 * primitives, tokens and motion only. Centred under the hero with a connector between the
 * glyphs that fills as each step finishes (owner, 2026-12-10). The hero above owns the percentage; this list deliberately
 * never repeats it.
 */
export function GenerationSteps({ generation }: GenerationStepsProps) {
  const currentIndex = generationStepIndex(generation.status);
  // 'ready' is the last step *and* the end of the run, so it reads as a check like the rest
  // rather than as something still happening.
  const finished = generation.status === 'ready';

  return (
    <View style={{ width: COLUMN, alignSelf: 'center' }}>
      {GENERATION_STEPS.map((step, index) => (
        <StepRow
          key={step.status}
          step={step}
          index={index}
          last={index === GENERATION_STEPS.length - 1}
          state={
            finished || index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'todo'
          }
          // Per-kind override first: 9D runs cover letters and ATS checks through this screen,
          // and "Tailoring your resume to the role" is wrong for both.
          hint={GENERATION_HINTS[generation.kind]?.[step.status] ?? step.hint}
        />
      ))}
    </View>
  );
}

const useStyles = scaledSheet((s) => ({
  row: { flexDirection: 'row', alignItems: 'stretch' },
  rail: { alignItems: 'center' },
  slot: { alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, borderRadius: s(1), overflow: 'hidden' },
  lineFill: { width: '100%' },
  copy: { flex: 1, gap: s(2) },
  label: { justifyContent: 'center' },
}));
