import type { SvgProps } from 'react-native-svg';

import GoodSparkle from '../../../../assets/icons/jobs/match-sparkle-good.svg';
import StrongSparkle from '../../../../assets/icons/jobs/match-sparkle-strong.svg';
import { APPLICATION_TONE, type Application, type MatchBand } from '@/data/models';
import { MATCH_BAND_LABEL } from '@/data/models';
import { formatDaysAgo, formatWeekdayDate } from '@/lib';
import { useTheme, BAND_TONE } from '@/theme';
import type { LineIconName } from '@/ui/Icon';
import { Pill } from '@/ui/Pill';

/** `icon` is the signal-bars glyph Job Detail's redraw leads the pill with (Figma 443:119). */
export function MatchPill({ band, icon }: { band: MatchBand; icon?: LineIconName }) {
  return <Pill label={MATCH_BAND_LABEL[band]} tone={BAND_TONE[band]} icon={icon} />;
}

/** The sparkle is drawn once per band, in that band's own colour (Figma 498:10 / 498:49). */
const BAND_SPARKLE: Partial<Record<MatchBand, (props: SvgProps) => React.ReactElement>> = {
  strong: (p) => <StrongSparkle {...p} />,
  good: (p) => <GoodSparkle {...p} />,
};

/** 15 × 14.59 drawn, inside a pill 22.5 tall. */
const SPARKLE = { w: 20, h: 19.4533 };

/**
 * The match pill as the redrawn job cards wear it (498:8): the same chip, with a sparkle before
 * the label.
 *
 * `fair` keeps the plain pill. The band exists in the model but no artboard has ever drawn it, so
 * there is no third sparkle to use and inventing one would be inventing a colour.
 */
export function MatchBadge({ band }: { band: MatchBand }) {
  const { s } = useTheme();
  const sparkle = BAND_SPARKLE[band];

  return (
    <Pill
      label={MATCH_BAND_LABEL[band]}
      tone={BAND_TONE[band]}

      leading={sparkle?.({ width: s(SPARKLE.w), height: s(SPARKLE.h) })}
    />
  );
}

export type MetaPillProps = { label: string; icon?: LineIconName };

/** Grey meta chip. Job Detail's redraw leads each with a glyph, 10 drawn (Figma 443:116). */
export function MetaPill({ label, icon }: MetaPillProps) {
  return <Pill label={label} icon={icon} />;
}

/**
 * A fact about the job — location, workplace, employment type, salary — in the tag row the
 * redrawn cards put under the title (498:14).
 */
export function TagPill({ label, icon }: { label: string; icon?: LineIconName }) {
  return <Pill label={label} icon={icon} />;
}

/** "Closing in 3d" — urgency on a saved job whose deadline is near (Figma 1:428). */
export function ClosingPill({ label }: { label: string }) {
  return <Pill label={label} tone="warning" />;
}

/** Bordered "Applied 12d ago" pill on the Applied tab (Figma 1:547). */
export function AppliedAgePill({ appliedAt }: { appliedAt: string }) {
  return <Pill label={`Applied ${formatDaysAgo(appliedAt)}`} tone="outline" />;
}

/** Application status with its leading dot (Figma 1:541) — copy exactly as the artboard words it. */
export function applicationStatusLabel(application: Application): string {
  switch (application.status) {
    case 'interview':
      return application.interviewAt
        ? `Interview · ${formatWeekdayDate(application.interviewAt)}`
        : 'Interview';
    case 'viewed':
      return 'Applied · Viewed';
    case 'in_review':
      return 'In review';
    case 'applied':
      return 'Applied';
    case 'offer':
      return 'Offer';
    case 'not_selected':
      return 'Not selected';
    case 'withdrawn':
      return 'Withdrawn';
  }
}

/** What clashes with the candidate's preferences, on a card that's still shown. */
export function ClashPill({ label }: { label: string }) {
  return <Pill label={label} tone="warning" />;
}

export function ApplicationStatusPill({ application }: { application: Application }) {
  return (
    <Pill
      label={applicationStatusLabel(application)}
      tone={APPLICATION_TONE[application.status]}

      dot
    />
  );
}
