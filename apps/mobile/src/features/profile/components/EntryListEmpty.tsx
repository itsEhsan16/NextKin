import { Image } from 'expo-image';
import { View } from 'react-native';

import type { FlowArt } from '@/features/create/components/FlowHero';
import { scaledSheet, useTheme } from '@/theme';
import type { ListRowArt } from '@/ui/ListRow';
import { StateView } from '@/ui/StateView';
import { Text } from '@/ui/Text';

import { Art, CARD_RADIUS } from './cards';

/** The list's own art, a title, why it is worth filling, and a quiet footnote. */
export type EntryListEmptyConfig = {
  art: ListRowArt;
  /** A board's drawn illustration (PROFILE 10's 680:107), in the icon's place. */
  image?: FlowArt;
  title: string;
  message: string;
  footnote?: string;
};

// PROFILE 10 (573:119) at 390: header → art, and the note under the button.
const EMPTY_TOP = 52 / 0.75;
const EMPTY_ART = 150;
const EMPTY_FOOTNOTE_TOP = 16 / 0.75;

/** A career-profile list with nothing in it yet (PROFILE 10), and the button that starts it. */
export function EntryListEmpty({
  empty,
  addLabel,
  onAdd,
}: {
  empty: EntryListEmptyConfig;
  addLabel: string;
  onAdd: () => void;
}) {
  const { motion, s } = useTheme();
  const styles = useStyles();

  const art = empty.image ? (
    <Image
      source={empty.image.source}
      contentFit="contain"
      transition={motion.durations.imageFade}
      cachePolicy="memory-disk"
      accessible={false}
      style={{
        width: s(empty.image.w / 0.75),
        height: s(empty.image.h / 0.75),
        transform: [{ translateX: s(empty.image.shiftX / 0.75) }],
      }}
    />
  ) : (
    <View style={[styles.emptyArt, { borderRadius: s(CARD_RADIUS) }]}>
      <Art art={empty.art} width={EMPTY_ART} />
    </View>
  );

  // The shared empty state (UX audit F5), with the list's own art in its slot.
  return (
    <>
      <StateView
        illustration={art}
        title={empty.title}
        message={empty.message}
        actionLabel={addLabel}
        onAction={onAdd}
        style={styles.empty}
      />
      {empty.footnote ? (
        <Text variant="micro" color="textSecondary" align="center" style={styles.emptyFootnote}>
          {empty.footnote}
        </Text>
      ) : null}
    </>
  );
}

const useStyles = scaledSheet((s) => ({
  empty: { paddingTop: s(EMPTY_TOP) },
  emptyArt: { alignItems: 'center', justifyContent: 'center' },
  emptyFootnote: { marginTop: s(EMPTY_FOOTNOTE_TOP) },
}));
