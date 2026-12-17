import type { OfferChipTone, OfferPopup } from '@nextkin/shared/billing/offerPopups';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { a11yButton, hitSlopLink } from '@/lib';
import { scaledSheet, useTheme, type ColorToken } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

/**
 * The offer popup's card (Figma For-Next-Kin "Offer popups 2026-12", boards M1–M3, toreview §301):
 * a Pro card tucked into an envelope, the title and line under it, the ink pill and a quiet way
 * out. The words come from `pickOfferPopup`; `OfferPopupHost` opens it and runs the button.
 */

// The board's envelope, in its own 342 × 220 units, stretched to the dialog's width.
const HERO_W = 342;
const HERO_H = 220;

const CHIP: Record<OfferChipTone, { bg: ColorToken; fg: ColorToken }> = {
  warning: { bg: 'warningSurface', fg: 'warningStrong' },
  brand: { bg: 'surfaceSheet', fg: 'brand' },
  success: { bg: 'successSurface', fg: 'success' },
};

function OfferHero({ offer }: { offer: OfferPopup }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const chip = CHIP[offer.card.chip.tone];
  return (
    <View style={styles.hero} accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${HERO_W} ${HERO_H}`}
        preserveAspectRatio="none"
        style={styles.fill}
      >
        <Defs>
          <LinearGradient id="offerSky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#E9E3FF" />
            <Stop offset="1" stopColor="#F6F3FF" />
          </LinearGradient>
        </Defs>
        <Rect width={HERO_W} height={HERO_H} fill="url(#offerSky)" />
        <Path d={`M0 110 L68 92 L68 ${HERO_H} L0 ${HERO_H} Z`} fill="#D9D0FF" />
        <Path d={`M${HERO_W} 110 L274 92 L274 ${HERO_H} L${HERO_W} ${HERO_H} Z`} fill="#D9D0FF" />
      </Svg>
      <View style={styles.card}>
        <Svg
          width="100%"
          height="100%"
          style={styles.fill}
          preserveAspectRatio="none"
          viewBox="0 0 100 100"
        >
          <Defs>
            <LinearGradient id="offerCard" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#FBFAFF" />
              <Stop offset="1" stopColor="#D8CEFF" />
            </LinearGradient>
          </Defs>
          <Rect width="100" height="100" fill="url(#offerCard)" />
        </Svg>
        <View style={styles.cardTop}>
          <View style={styles.pro}>
            <View style={[styles.diamond, { backgroundColor: colors.brand }]} />
            <Text variant="title3">Pro</Text>
          </View>
          <View style={[styles.chip, { backgroundColor: colors[chip.bg] }]}>
            <Text variant="microStrong" color={chip.fg}>
              {offer.card.chip.label}
            </Text>
          </View>
        </View>
        <Text variant="numberLg" align="center" style={styles.value}>
          {offer.card.value}
        </Text>
        <Text variant="footnote" color="textSecondary" align="center">
          {offer.card.sub}
        </Text>
      </View>
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${HERO_W} ${HERO_H}`}
        preserveAspectRatio="none"
        style={styles.fill}
      >
        <Path
          d={`M0 158 Q${HERO_W / 2} 116 ${HERO_W} 158 L${HERO_W} ${HERO_H} L0 ${HERO_H} Z`}
          fill={colors.surfaceSheet}
        />
        <Path
          d={`M0 158 Q${HERO_W / 2} 116 ${HERO_W} 158`}
          fill="none"
          stroke="#E2DAFF"
          strokeWidth={1.5}
        />
      </Svg>
    </View>
  );
}

export type OfferPopupBodyProps = {
  offer: OfferPopup;
  busy?: boolean;
  onAccept: () => void;
  onDismiss: () => void;
};

export function OfferPopupBody({ offer, busy = false, onAccept, onDismiss }: OfferPopupBodyProps) {
  const styles = useStyles();
  return (
    <View style={styles.shell}>
      <OfferHero offer={offer} />
      <View style={styles.body}>
        <Text variant="title2" align="center" accessibilityRole="header">
          {offer.title}
        </Text>
        <Text variant="bodyLg" color="textSecondary" align="center">
          {offer.body}
        </Text>
        <View style={styles.actions}>
          <Button label={offer.cta} size="xl" block loading={busy} onPress={onAccept} />
          <Pressable
            {...a11yButton(offer.dismiss)}
            hitSlop={hitSlopLink}
            onPress={onDismiss}
            disabled={busy}
          >
            <Text variant="bodyLgStrong" align="center">
              {offer.dismiss}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/** The round × under the card, on the scrim, as the board draws it. */
export function OfferPopupClose({ onPress }: { onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable {...a11yButton('Close')} feedback="scale" onPress={onPress} style={styles.close}>
      <Icon name="XClose" size="sm" color="#FFFFFF" />
    </Pressable>
  );
}

const useStyles = scaledSheet((s) => ({
  shell: { borderRadius: s(28), overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  hero: { height: s(HERO_H), overflow: 'hidden' },
  card: {
    position: 'absolute',
    left: '14%',
    right: '14%',
    top: s(22),
    height: s(190),
    borderRadius: s(20),
    borderWidth: 2,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    paddingHorizontal: s(18),
    paddingTop: s(14),
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pro: { flexDirection: 'row', alignItems: 'center', gap: s(9) },
  diamond: { width: s(10), height: s(10), borderRadius: 2, transform: [{ rotate: '45deg' }] },
  chip: { borderRadius: 999, paddingHorizontal: s(10), paddingVertical: s(4) },
  value: { marginTop: s(10) },
  body: { paddingHorizontal: s(24), paddingTop: s(2), paddingBottom: s(24), gap: s(8) },
  actions: { marginTop: s(14), gap: s(14) },
  close: {
    width: s(44),
    height: s(44),
    borderRadius: s(22),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.85)',
  },
}));
