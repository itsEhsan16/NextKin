import type { StyleProp, ViewStyle } from 'react-native';

import StrongSparkleIcon from '../../../../assets/icons/score/strong-sparkle.svg';
import { ATS_BAND_LABEL, type AtsBand } from '@/data/models';
import { useTheme, BAND_TONE } from '@/theme';
import { Pill } from '@/ui/Pill';

export type ScoreBandPillProps = {
  band: AtsBand;
  style?: StyleProp<ViewStyle>;
};

/** The sparkle "Strong match" leads with (Figma 533:2), 15 wide at 390. */
const SPARKLE = { w: 15 / 0.75, h: 14.59 / 0.75 } as const;

/** "Strong match" / "Good match" / "Fair match" on the score page: the shared `Pill` (UX audit K1). */
export function ScoreBandPill({ band, style }: ScoreBandPillProps) {
  const { s } = useTheme();
  return (
    <Pill
      label={`${ATS_BAND_LABEL[band]} match`}
      tone={BAND_TONE[band]}
      leading={
        band === 'strong' ? <StrongSparkleIcon width={s(SPARKLE.w)} height={s(SPARKLE.h)} /> : null
      }
      style={style}
    />
  );
}
