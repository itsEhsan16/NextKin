import type { StyleProp, ViewStyle } from 'react-native';

import type { Resume } from '@/data/models';
import { Pill, type PillTone } from '@/ui/Pill';

import { docPillLabel, docPillTone, type DocPillTone } from '../docMeta';

export type DocTypePillProps = {
  resume: Resume;
  style?: StyleProp<ViewStyle>;
};

const TONE: Record<DocPillTone, PillTone> = { base: 'solid', cover: 'brand', tailored: 'neutral' };

/**
 * "Base" (filled), "Tailored · Stripe" (grey) or "Cover letter" (brand tint) — the type pill in
 * every card footer (Figma 1:1422 / 1:1450 / 1:1496). Decorative: the card folds its copy into
 * the card-level accessibility label. The shared `Pill` (UX audit K1).
 */
export function DocTypePill({ resume, style }: DocTypePillProps) {
  return (
    <Pill label={docPillLabel(resume)} tone={TONE[docPillTone(resume)]} decorative style={style} />
  );
}

/**
 * Amber "Update available" pill overlaid on stale documents (Figma 1:1440).
 *
 * Silent to screen readers by default, because a library card already says it in its own label.
 * `announce` is for a page that has no such label to carry it — the editor's meta strip.
 */
export function UpdateAvailablePill({
  announce = false,
  style,
}: {
  announce?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pill
      label="Update available"
      tone="warning"
      icon="RefreshCw01"
      decorative={!announce}
      style={style}
    />
  );
}
