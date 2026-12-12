import { View } from 'react-native';

import type { FitLabel, FitState } from '@/data/models';
import { scaledSheet, useTheme, type ColorToken } from '@/theme';
import { Card } from '@/ui/Card';
import { Icon, type LineIconName } from '@/ui/Icon';
import { Text } from '@/ui/Text';

export const FIT_TITLE = 'Against your preferences';

const LOOK: Record<FitState, { icon: LineIconName; color: ColorToken }> = {
  fits: { icon: 'CheckCircle', color: 'success' },
  clashes: { icon: 'AlertTriangle', color: 'warningStrong' },
  unknown: { icon: 'HelpCircle', color: 'textSecondary' },
};

/** The preference lines alone, for a card that already has its own frame (the match card). */
export function FitLabelRows({ labels }: { labels: FitLabel[] }) {
  const { colors, spacing } = useTheme();
  const styles = useStyles();
  return (
    <View style={{ gap: spacing[3] }}>
      <Text variant="title3" color="ink" accessibilityRole="header">
        {FIT_TITLE}
      </Text>
      {labels.map((label) => {
        const look = LOOK[label.state];
        return (
          <View key={label.kind} style={[styles.row, { gap: spacing[2] }]}>
            <Icon name={look.icon} size="sm" color={colors[look.color]} />
            <Text variant="callout" color="textBody" style={styles.text}>
              {label.text}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/**
 * How a job sits with where, how and for how much the candidate wants to work (owner, 2026-11-01,
 * toreview §147.3). The match is about skills and these only say what the listing states, so
 * they keep their own heading. When the job has a match card they are drawn inside it, under a
 * rule (UX audit D2); this standalone card is for a job without one. Spec-derived.
 */
export function FitLabels({ labels }: { labels: FitLabel[] }) {
  if (labels.length === 0) return null;
  return (
    <Card>
      <FitLabelRows labels={labels} />
    </Card>
  );
}

const useStyles = scaledSheet(() => ({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1 },
}));
