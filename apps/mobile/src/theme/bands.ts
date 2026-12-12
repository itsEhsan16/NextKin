import type { ColorToken } from './tokens';

/** A match or ATS score band. Both models use the same four names. */
export type ScoreBand = 'strong' | 'good' | 'fair' | 'weak';

/**
 * The one meaning of a band's colour (UX audit Phase 6, V1; owner 2026-12-07): strong is green,
 * good is amber, fair and weak are grey — red is kept for real errors. Every pill, ring and bar
 * that shows a band reads these two maps.
 */
export const BAND_TONE = {
  strong: 'success',
  good: 'warning',
  fair: 'neutral',
  weak: 'neutral',
} as const satisfies Record<ScoreBand, 'success' | 'warning' | 'neutral'>;

/** The same bands as a ring or bar colour. */
export const BAND_COLOR: Record<ScoreBand, ColorToken> = {
  strong: 'success',
  good: 'warningAccent',
  fair: 'iconDefault',
  weak: 'iconDefault',
};
