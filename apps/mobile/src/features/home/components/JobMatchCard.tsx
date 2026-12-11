import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  EMPLOYMENT_TYPE_LABEL,
  MATCH_BAND_LABEL,
  matchBandFor,
  matchBasisCaption,
  type Job,
  type MatchBand,
} from '@/data/models';
import { MatchBadge } from '@/features/jobs/components/JobPills';
import { a11yButton, formatRelativeTime } from '@/lib';
import { useTheme } from '@/theme';
import { AvatarStack } from '@/ui/Avatar';
import { Card } from '@/ui/Card';
import { Chip } from '@/ui/Chip';
import { LogoTile } from '@/ui/LogoTile';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

export type JobMatchCardProps = {
  job: Job;
  width: number;
  onPress: (job: Job) => void;
};

const applicantsCopy = (count: number | undefined) =>
  count == null ? undefined : `${count}+ applied`;

/** Job fit is shown as a word, never a percentage (owner, 2026-12-10) — the same band the Jobs tab wears. */
const bandOf = (job: Job): MatchBand | undefined =>
  job.matchBand ?? (job.matchScore != null ? matchBandFor(job.matchScore) : undefined);

/**
 * The card is one tappable element, so everything inside it (match badge, chips, social proof)
 * is collapsed for screen readers — the label has to carry those values itself.
 */
function jobSummary(job: Job): string {
  const parts = [job.title, `at ${job.company}`];
  const band = bandOf(job);
  if (band) parts.push(MATCH_BAND_LABEL[band]);
  if (job.matchScore != null && job.matchBasis) parts.push(matchBasisCaption(job.matchBasis));
  parts.push(EMPLOYMENT_TYPE_LABEL[job.employmentType]);
  parts.push(`posted ${formatRelativeTime(job.postedAt)}`);
  const applicants = applicantsCopy(job.applicantsCount);
  if (applicants) parts.push(applicants);
  return parts.join(', ');
}

/** Figma 1:101 — 288px card: logo + match band, company, role, meta chips, social proof. */
export const JobMatchCard = memo(function JobMatchCard({ job, width, onPress }: JobMatchCardProps) {
  const { spacing, s } = useTheme();
  const band = bandOf(job);

  return (
    <Pressable
      {...a11yButton(jobSummary(job))}
      feedback="scale"
      onPress={() => onPress(job)}
      style={{ width }}
    >
      <Card padding={spacing[4]} style={{ gap: 0 }}>
        <View style={[styles.topRow, { paddingBottom: spacing[3] }]}>
          <LogoTile name={job.company} logoUrl={job.companyLogoUrl} size={s(44)} />
          {band ? <MatchBadge band={band} /> : null}
        </View>
        <Text variant="cardTitle" numberOfLines={1}>
          {job.company}
        </Text>
        <Text variant="homeCardRole" color="textSecondary" numberOfLines={1}>
          {job.title}
        </Text>
        {/* What the number rests on (G16), spec-derived until an artboard draws it (toreview §105.18). */}
        {job.matchScore != null && job.matchBasis ? (
          <Text variant="microRegular" color="textSecondary" numberOfLines={1}>
            {matchBasisCaption(job.matchBasis)}
          </Text>
        ) : null}
        <View style={[styles.chips, { paddingTop: spacing[3], gap: spacing[2] }]}>
          <Chip label={EMPLOYMENT_TYPE_LABEL[job.employmentType]} labelVariant="homeCardChip" />
          <Chip label={formatRelativeTime(job.postedAt)} labelVariant="homeCardChip" />
        </View>
        <AvatarStack
          caption={applicantsCopy(job.applicantsCount)}
          style={{ paddingTop: spacing[3] }}
        />
      </Card>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
});
