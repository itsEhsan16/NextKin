import { Image } from 'expo-image';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { resolveImageSource } from '@/assets';
import type { Resume } from '@/data/models';
import { a11yButton, formatPercent, formatRelativeTimeLong } from '@/lib';
import { useTheme } from '@/theme';
import { Card } from '@/ui/Card';
import { Pressable } from '@/ui/Pressable';
import { ProgressBar, ScoreRing } from '@/ui/Progress';
import { SectionHeader } from '@/ui/SectionHeader';
import { StateView } from '@/ui/StateView';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';

import { ResumeProgressSkeleton } from './ResumeProgressSkeleton';

export type ResumeProgressCardProps = {
  resume: Resume | undefined;
  status: 'pending' | 'error' | 'success';
  onViewAll: () => void;
  onPressResume: (resume: Resume) => void;
  onCreateResume: () => void;
  onRetry: () => void;
};

const THUMB = { width: 80, height: 96 } as const;
const RING = 80;

const CHECKS: readonly { key: keyof NonNullable<Resume['validation']>; label: string }[] = [
  { key: 'timelineValid', label: 'Timeline Valid' },
  { key: 'atsOptimized', label: 'ATS Optimized' },
  { key: 'jdMatched', label: 'JD Matched' },
];

/**
 * One accessible label for the whole row: the meters inside are collapsed by the parent
 * Pressable, so their values have to travel here or a screen reader never hears them.
 */
function resumeSummary(resume: Resume): string {
  const parts = [resume.title];
  if (resume.completeness != null) parts.push(`${formatPercent(resume.completeness)} complete`);
  if (resume.atsScore != null) parts.push(`ATS score ${resume.atsScore}`);
  parts.push(`last updated ${formatRelativeTimeLong(resume.updatedAt)}`);
  return parts.join(', ');
}

/** Figma 1:154 — latest resume: thumbnail, title, freshness, completeness bar, ATS ring, checks. */
export function ResumeProgressCard({
  resume,
  status,
  onViewAll,
  onPressResume,
  onCreateResume,
  onRetry,
}: ResumeProgressCardProps) {
  const { colors, motion, radii, spacing, s } = useTheme();
  const thumb = { width: s(THUMB.width), height: s(THUMB.height) };
  const ring = s(RING);
  // Resolve once: for a remote URL this allocates a new { uri } object per call, which would
  // make expo-image re-run its source-change path on every parent render.
  const thumbSource = useMemo(
    () => resolveImageSource(resume?.thumbnailUrl),
    [resume?.thumbnailUrl],
  );

  return (
    // The heading sits above the card like every other Home section (UX audit H2, DS-1).
    <View style={{ gap: spacing.heading }}>
      <SectionHeader title="Your resume progress" onAction={onViewAll} />
      <Card loading={status === 'pending'} padding={spacing.cardPadLg} style={{ gap: spacing[4] }}>
        {status === 'pending' ? (
          // The row's silhouette: thumbnail, lines, ring (§196).
          <ResumeProgressSkeleton />
        ) : status === 'error' ? (
          <StateView
            compact
            tone="danger"
            icon="AlertTriangle"
            title="Couldn’t load your resumes"
            actionLabel="Try again"
            onAction={onRetry}
          />
        ) : !resume ? (
          <StateView
            compact
            icon="File06"
            title="No resume yet"
            message="Tailor your first resume to a job in about a minute."
            actionLabel="Create resume"
            onAction={onCreateResume}
          />
        ) : (
          <>
            <Pressable
              {...a11yButton(resumeSummary(resume))}
              feedback="subtle"
              onPress={() => onPressResume(resume)}
              style={[styles.row, { gap: spacing[4] }]}
            >
              <View
                style={{
                  width: thumb.width,
                  height: thumb.height,
                  borderRadius: radii.xs,
                  borderWidth: s(1),
                  borderColor: colors.borderDefault,
                  overflow: 'hidden',
                  backgroundColor: colors.surfaceSubtle,
                }}
              >
                {thumbSource ? (
                  <Image
                    source={thumbSource}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    recyclingKey={resume.thumbnailUrl}
                    transition={motion.durations.imageFade}
                    cachePolicy="memory-disk"
                  />
                ) : null}
              </View>

              <View style={{ flex: 1 }}>
                <Text variant="bodyLgStrong" color="ink" numberOfLines={1}>
                  {resume.title}
                </Text>
                <Text variant="footnote" color="textSecondary" numberOfLines={1}>
                  Last updated {formatRelativeTimeLong(resume.updatedAt)}
                </Text>
                <ProgressBar
                  value={resume.completeness ?? 0}
                  memoryKey={`completeness:${resume.id}`}
                  accessibilityLabel="Resume completeness"
                  style={{ marginTop: s(13) }}
                />
              </View>

              {resume.atsScore != null ? (
                // `ringCaption` is sized to clear the ring stroke and tracks it down; the shared
                // small roles run right up against it. See src/theme/typography.ts.
                <ScoreRing
                  score={resume.atsScore}
                  memoryKey={`ats:${resume.id}`}
                  label="ATS Score"
                  size={ring}
                  labelVariant="ringCaption"
                  numberVariant="homeRingValue"
                />
              ) : null}
            </Pressable>

            {resume.validation ? (
              <View style={[styles.checks, { gap: spacing[4] }]}>
                {CHECKS.map(({ key, label }) => {
                  const ok = resume.validation?.[key] ?? false;
                  return (
                    <View
                      key={key}
                      accessible
                      accessibilityLabel={`${label}: ${ok ? 'passed' : 'pending'}`}
                      style={[styles.row, { gap: s(4) }]}
                    >
                      <Icon
                        name={ok ? 'CheckCircle' : 'Circle'}
                        size="xs"
                        color={ok ? colors.successIcon : colors.iconMuted}
                      />
                      <Text variant="footnote" color="textSecondary">
                        {label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  checks: { flexDirection: 'row', flexWrap: 'wrap' },
});
