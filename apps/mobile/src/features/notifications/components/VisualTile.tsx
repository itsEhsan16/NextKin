import { View } from 'react-native';

import type { Notification } from '@/data/models';
import { initialOf } from '@/lib';
import { useTheme } from '@/theme';
import { Text } from '@/ui/Text';

import { notificationIcon } from '../notificationIcon';
import { companyMark } from './companyMark';
import { Icon, lineBox } from '@/ui/Icon';

/** Feed card lead, drawn at 390: a 46 box, r12 (Figma 619:43 / 619:65). */
const TILE_AT390 = 46;
const RADIUS_AT390 = 12;
/** The bare glyph fills a little over half the box now that it has no tile around it. */
const GLYPH_SHARE = 0.56;
/** The row menu's header keeps its smaller 40pt artboard box (NOTIF 03, 95:2899). */
const COMPACT = 40;

export type VisualTileProps = {
  notification: Notification;
  /** The row menu's smaller header. */
  compact?: boolean;
};

/**
 * The lead a feed card and the row menu share (NOTIF 01 redesign, Figma 619:2). A company's
 * monogram keeps its tile — it is a logo. Everything else is an icon for its kind of news, drawn
 * bare: no icon in the app sits on a tinted background (owner, 2026-12-11).
 */
export function VisualTile({ notification, compact = false }: VisualTileProps) {
  const { colors, radii, s } = useTheme();
  const box = compact ? s(COMPACT) : s(TILE_AT390 / 0.75);
  const visual = notification.visual;

  if (visual.kind === 'logo') {
    const mark = companyMark(visual.company);
    return (
      <View
        accessibilityRole="image"
        accessibilityLabel={`${visual.company} logo`}
        style={{
          width: box,
          height: box,
          borderRadius: compact ? radii.md : s(RADIUS_AT390 / 0.75),
          backgroundColor: colors[mark.bg],
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text variant={compact ? 'logoInitial' : 'notifInitial'} color={mark.fg}>
          {mark.glyph ?? initialOf(visual.company)}
        </Text>
      </View>
    );
  }

  const { icon, color } = notificationIcon(notification);
  return (
    <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={lineBox(box * GLYPH_SHARE)} color={colors[color]} />
    </View>
  );
}
