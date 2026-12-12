import Animated from 'react-native-reanimated';

import type { Profile } from '@/data/models';
import { a11yButton, useReducedMotion } from '@/lib';
import { scaledSheet, useTheme } from '@/theme';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { itemExit, layoutTransition } from '@/ui/motion';

import { nextStepHint } from '../nextSteps';
import { Icon } from '@/ui/Icon';

export type CompletenessCardProps = {
  profile: Profile;
  /** Opens the editor that answers the step (`useProfileActions().openNextStep`). */
  onOpenStep: (id: string) => void;
};

/**
 * The profile's next steps as chips (Figma 1:2217's chip row). The percentage and its bar are
 * gone: the identity ring above already shows the same completeness (UX audit P1). A chip opens
 * the editor that answers it (§85); once that data is saved the step leaves the profile, its chip
 * exits and the ring animates up. Nothing renders once every step is done.
 */
export function CompletenessCard({ profile, onOpenStep }: CompletenessCardProps) {
  const { colors, radii, spacing } = useTheme();
  const styles = useStyles();
  const reduced = useReducedMotion();

  if (profile.nextSteps.length === 0) return null;

  return (
    <Animated.View layout={layoutTransition(reduced)} style={[styles.chips, { gap: spacing[2] }]}>
      {profile.nextSteps.map((step) => (
        <Animated.View key={step.id} exiting={itemExit(reduced)} layout={layoutTransition(reduced)}>
          <Pressable
            {...a11yButton(step.label, nextStepHint(step.id))}
            feedback="scale"
            onPress={() => onOpenStep(step.id)}
            style={[
              styles.chip,
              {
                gap: spacing[1] + 2,
                borderRadius: radii.full,
                borderColor: colors.borderDefault,
                backgroundColor: colors.surfaceCard,
              },
            ]}
          >
            <Icon name="Plus" size="xs" color={colors.textPrimary} />
            <Text variant="footnoteStrong">{step.label}</Text>
          </Pressable>
        </Animated.View>
      ))}
    </Animated.View>
  );
}

const useStyles = scaledSheet((s) => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: s(1),
    paddingHorizontal: s(14),
    paddingVertical: s(7),
  },
}));
