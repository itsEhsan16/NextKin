import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import {
  matchBasisCaption,
  type FitLabel,
  type MatchBand,
  type MatchBasis,
  type MatchCriterion,
  type MatchCriterionState,
} from '@/data/models';
import { a11yButton, useReducedMotion, hitSlopLink } from '@/lib';
import { useTheme, type ColorToken } from '@/theme';
import { Card } from '@/ui/Card';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

import { FitLabelRows } from './FitLabels';
import { MatchPill } from './JobPills';
import { Icon, type LineIconName } from '@/ui/Icon';

export type MatchReasonsCardProps = {
  band: MatchBand;
  criteria: MatchCriterion[];
  /** What the band rests on (G16); spec-derived until an artboard draws it (toreview §105.18). */
  basis?: MatchBasis;
  onSeeFullCriteria: () => void;
  /** How the job sits with the candidate's preferences, drawn under a rule (UX audit D2). */
  fit?: FitLabel[];
};

// The drawing beside the criteria (Figma 443:120) was removed at the owner's request (§182).

/** Each state gets its own glyph and colour, so the row is legible without relying on colour. */
const CRITERION_ICON: Record<MatchCriterionState, { name: LineIconName; color: ColorToken }> = {
  met: { name: 'CheckCircle', color: 'success' },
  partial: { name: 'CheckCircle', color: 'success' },
  missing: { name: 'XCircle', color: 'danger' },
  optional: { name: 'Circle', color: 'iconMuted' },
};

/** Read out instead of the glyph, which a screen reader would otherwise skip entirely. */
const CRITERION_A11Y: Record<MatchCriterionState, string> = {
  met: 'Met',
  partial: 'Partly met',
  missing: 'Missing',
  optional: 'Optional',
};

/**
 * "Why you match" (Figma 1:851, redrawn as 443:23 with the illustration and a glyph on the pill). Criteria stagger in on first paint per the motion spec; each row
 * is one accessibility element so the state is announced with its label rather than as a bare icon.
 */
export function MatchReasonsCard({
  band,
  criteria,
  basis,
  onSeeFullCriteria,
  fit,
}: MatchReasonsCardProps) {
  const { colors, spacing, motion } = useTheme();
  const reduced = useReducedMotion();

  return (
    <Card style={{ gap: spacing[3] }}>
      <View style={styles.headerRow}>
        <Text variant="title3" color="ink" accessibilityRole="header">
          Why you match
        </Text>
        <MatchPill band={band} icon="BarChart07" />
      </View>
      {/* One line under the title: what the band rests on (G16). UX audit D5. */}
      {basis ? (
        <Text variant="micro" color="textSecondary">
          {matchBasisCaption(basis)}
        </Text>
      ) : null}

      <View style={{ gap: spacing[3] }}>
        {criteria.map((criterion, index) => {
          const icon = CRITERION_ICON[criterion.state];
          const row = (
            <View
              accessible
              accessibilityLabel={`${CRITERION_A11Y[criterion.state]}. ${criterion.label}`}
              style={[styles.criterion, { gap: spacing[3] }]}
            >
              <Icon name={icon.name} size="sm" color={colors[icon.color]} />
              <Text variant="calloutMedium" color="textBody" style={styles.criterionLabel}>
                {criterion.label}
              </Text>
            </View>
          );

          return reduced ? (
            <View key={criterion.id}>{row}</View>
          ) : (
            <Animated.View
              key={criterion.id}
              entering={FadeInDown.delay(
                Math.min(index, motion.stagger.maxItems) * motion.stagger.row,
              ).duration(motion.durations.base)}
            >
              {row}
            </Animated.View>
          );
        })}
      </View>

      <Pressable
        {...a11yButton('See full criteria', 'Opens the complete match breakdown')}
        feedback="subtle"
        hitSlop={hitSlopLink}
        onPress={onSeeFullCriteria}
        style={[styles.link, { gap: spacing[2] - 2 }]}
      >
        <Text variant="footnoteStrong">See full criteria</Text>
        <Icon name="ChevronRight" size="xs" color={colors.textPrimary} />
      </Pressable>

      {fit && fit.length > 0 ? (
        <View
          style={{
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.divider,
            paddingTop: spacing[4],
            marginTop: spacing[1],
          }}
        >
          <FitLabelRows labels={fit} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  criterion: { flexDirection: 'row', alignItems: 'flex-start' },
  criterionLabel: { flex: 1 },
  link: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
});
