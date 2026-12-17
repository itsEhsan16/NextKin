import Svg, { Path } from 'react-native-svg';

import { board } from '../board';
import { scaledSheet, useTheme } from '@/theme';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

export type AppleButtonProps = {
  height: number;
  logo: number;
  gap: number;
  onPress: () => void;
};

/** Apple's logo mark, as Apple's guidelines draw it on a sign-in button. */
const APPLE_MARK =
  'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701';

/**
 * "Continue with Apple", iPhone only (App Store guideline 4.8: the app offers Google, so it offers
 * Apple too). Not on the auth boards: it takes the Google pill's size and shape, in Apple's black
 * style with a white mark and label, which Apple's guidelines allow for a custom button. Black on
 * white is at least as prominent as the Google pill, as the guidelines ask.
 */
export function AppleButton({ height, logo, gap, onPress }: AppleButtonProps) {
  const { colors, radii, s } = useTheme();
  const styles = useStyles();
  const mark = s(board(logo));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Continue with Apple"
      onPress={onPress}
      style={[
        styles.pill,
        {
          height: s(board(height)),
          borderRadius: radii.full,
          gap: s(board(gap)),
          backgroundColor: colors.onboardingInk,
        },
      ]}
    >
      <Svg width={mark} height={mark} viewBox="0 0 24 24" accessible={false}>
        <Path d={APPLE_MARK} fill={colors.textOnBrand} />
      </Svg>
      <Text variant="buttonLabel" color="textOnBrand">
        Continue with Apple
      </Text>
    </Pressable>
  );
}

const useStyles = scaledSheet(() => ({
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
}));
