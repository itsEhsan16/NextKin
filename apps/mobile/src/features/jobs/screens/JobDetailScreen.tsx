import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Job } from '@/data/models';
import { useJob, useJobFit, useSimilarJobs } from '@/data/queries';
import { TailorResumeSheet } from '@/features/create/components/TailorResumeSheet';
import { useTheme } from '@/theme';
import { JdSectionCard } from '@/features/create/components/jd/JdSectionCard';
import { IconButton } from '@/ui/IconButton';
import { Screen } from '@/ui/Screen';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { SectionHeader } from '@/ui/SectionHeader';
import { Skeleton, SkeletonLines } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';

import { JobAboutSection } from '../components/JobAboutSection';
import { JobCompanyCard } from '../components/JobCompanyCard';
import { JobsToastHost } from '../JobsToastHost';
import { JobDetailActions } from '../components/JobDetailActions';
import { JobDetailHero } from '../components/JobDetailHero';
import { FitLabels } from '../components/FitLabels';
import { MarkAppliedButton } from '../components/MarkAppliedButton';
import { MatchReasonsCard } from '../components/MatchReasonsCard';
import { SimilarJobCard } from '../components/SimilarJobCard';
import { useApplyFlow } from '../hooks/useApplyFlow';
import { useJobsActions } from '../hooks/useJobsActions';
import { useSaveJob } from '../hooks/useSaveJob';

export type JobDetailScreenProps = { id: string };

/**
 * JOBS 05 — Job Detail (Figma 1:830, redrawn as 443:2: hero, match card and company card).
 *
 * Built on `Screen` + `ScreenHeader` like every other pushed page (UX audit D3), so back, share
 * and save stay pinned at the top. Tailor is offered once, on the pinned bar (UX audit D1).
 */
export function JobDetailScreen({ id }: JobDetailScreenProps) {
  const { spacing, s } = useTheme();
  const actions = useJobsActions();

  // Opened from a list, the page paints at once from the list's copy while the detail loads.
  const job = useJob(id, { seedFromLists: true });
  const fit = useJobFit(job.data);
  const similar = useSimilarJobs(id);
  const save = useSaveJob();
  // NextKin submits nothing: Apply opens the employer's page.
  const applyFlow = useApplyFlow(job.data);
  // TAILOR 01 (606:2): Tailor asks which resume first, over the page, then moves on.
  const [tailorOpen, setTailorOpen] = useState(false);

  const current: Job | undefined = job.data;

  const header = (
    <ScreenHeader
      title={current?.title ?? 'Job'}
      showTitle={false}
      onBack={actions.goBack}
      trailing={
        current ? (
          <View style={[styles.headerRight, { gap: spacing[3] }]}>
            <IconButton
              icon="Share07"
              label="Share this job"
              variant="outline"
              onPress={() => actions.shareJob(current)}
            />
            <IconButton
              icon="Bookmark"
              variant="outline"
              iconFilled={current.isSaved}
              label={current.isSaved ? 'Remove from saved' : 'Save job'}
              onPress={() => save.toggle(current)}
            />
          </View>
        ) : undefined
      }
    />
  );

  if (job.isPending) {
    return (
      <Screen scroll header={header} contentContainerStyle={{ gap: spacing[4] }}>
        {/* The hero traced as its logo, title and pay, in the hero’s height (§196). */}
        <View style={{ height: s(64) + s(34) + s(22) + spacing[4] * 2, gap: spacing[4] }}>
          <Skeleton width={s(64)} height={s(64)} radius="xxl" />
          <SkeletonLines widths={['78%', '40%']} title={s(26)} line={s(16)} />
        </View>
        <Skeleton height={s(294)} radius="card" style={{ marginTop: spacing[4] }} />
        <Skeleton height={s(84)} radius="card" />
      </Screen>
    );
  }

  // Data-first: a failed background refresh keeps the job on screen.
  if (!current) {
    return (
      <Screen header={header}>
        <StateView
          tone="danger"
          icon="AlertTriangle"
          title="Couldn’t load this job"
          message="Check your connection and try again."
          actionLabel="Try again"
          onAction={() => void job.refetch()}
        />
      </Screen>
    );
  }

  const hasMatch = Boolean(current.matchBand && current.matchCriteria?.length);

  return (
    <View style={styles.root}>
      <Screen
        scroll
        header={header}
        contentContainerStyle={{
          gap: spacing.section,
          paddingTop: spacing[4],
          paddingBottom: spacing[8],
        }}
        footer={<JobDetailActions onTailor={() => setTailorOpen(true)} onApply={applyFlow.apply} />}
      >
        <View style={{ gap: spacing[4] }}>
          <JobDetailHero job={current} />
          <MarkAppliedButton key={current.id} jobId={current.id} onView={actions.openApplication} />
        </View>

        {hasMatch && current.matchBand && current.matchCriteria ? (
          <MatchReasonsCard
            band={current.matchBand}
            criteria={current.matchCriteria}
            {...(current.matchBasis ? { basis: current.matchBasis } : {})}
            fit={fit}
            onSeeFullCriteria={() => actions.openFullCriteria(current)}
          />
        ) : (
          <FitLabels labels={fit} />
        )}

        <JdSectionCard title="About the role">
          <JobAboutSection
            bare
            description={current.description}
            responsibilities={current.responsibilities}
            requirements={current.requirements}
          />
        </JdSectionCard>

        <JdSectionCard title={`About ${current.company}`} icon="Building02">
          <JobCompanyCard job={current} onPress={actions.openCompany} />
        </JdSectionCard>

        <View style={{ gap: spacing[4] }}>
          <SectionHeader
            title="Similar jobs"
            actionLabel="View all"
            onAction={actions.viewAllJobs}
          />
          {similar.isPending ? (
            <View style={{ gap: spacing[3] }}>
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} height={s(88)} radius="card" />
              ))}
            </View>
          ) : similar.isError ? (
            // A failed request is said as one, never as "no similar jobs" (UX audit F6).
            <StateView
              compact
              tone="danger"
              icon="AlertTriangle"
              title="Couldn’t load similar jobs"
              message="Check your connection and try again."
              actionLabel="Try again"
              onAction={() => void similar.refetch()}
            />
          ) : similar.data?.length ? (
            <View style={{ gap: spacing[3] }}>
              {similar.data.map((item) => (
                <SimilarJobCard key={item.id} job={item} onPress={actions.openJob} />
              ))}
            </View>
          ) : (
            <StateView
              compact
              icon="Briefcase01"
              title="No similar jobs yet"
              message="We’ll surface related roles as more come in."
            />
          )}
        </View>

        <TailorResumeSheet
          open={tailorOpen}
          job={current}
          onClose={() => setTailorOpen(false)}
          onCompare={(resumeId) => {
            setTailorOpen(false);
            actions.openTailorCompare(current.id, resumeId);
          }}
          onStartFromNothing={() => {
            setTailorOpen(false);
            actions.openZeroResume(current.id);
          }}
        />
      </Screen>

      {/*
        The share fallback’s toast. Share has no screen and no visible result of its own, so
        without this a share on a device with no OS sheet is a silent tap.
      */}
      <JobsToastHost />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
});
