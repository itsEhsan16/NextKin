'use client';

import {
  INSIGHTS_RANGE_LABEL,
  type CareerInsights,
  type InsightsRange,
} from '@nextkin/shared/models';
import { queryPhase, useInsights } from '@nextkin/shared/queries';
import type { Route } from 'next';
import { useState } from 'react';

import { cn } from '@/lib/cn';
import { useReveal } from '@/lib/useReveal';
import { PageHeader } from '@/navigation/PageHeader';
import { pageFillMin, pageFrameInBar } from '@/ui/pageFrame';
import { SelectField } from '@/ui/SelectField';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';
import { EmptyStateArt } from '@/ui/illustrations';
import {
  NavInterviewPrepIllustration,
  ProfilePaperPlaneIllustration,
  ProfileTermsIllustration,
  InsightsStarIllustration,
  SettingsCalendarIllustration,
} from '@/ui/illustrations';

import { CareerProgressChart } from '../components/CareerProgressChart';
import {
  CardHead,
  insightPanel,
  RolesCard,
  SkillsCard,
  StagesCard,
  StatCard,
  InsightsSweep,
} from '../components/InsightsCards';
import { comparedLine, RANGES, TOTAL_CAPTION } from '../insightsLibrary';

const rangeLabel = (range: InsightsRange) => INSIGHTS_RANGE_LABEL[range];

/** The applications chart (462:2), with its own window: it can look further back than the page. */
function ProgressCard({ pageRange }: { pageRange: InsightsRange }) {
  const [range, setRange] = useState<InsightsRange | null>(null);
  const shown = range ?? pageRange;
  const insights = useInsights(shown);
  const chartLoaded = useReveal(Boolean(insights.data));
  return (
    <section aria-labelledby="insights-progress" className={insightPanel}>
      <CardHead
        id="insights-progress"
        title="Applications over time"
        subtitle="How many you had sent by each day."
        aside={
          <SelectField
            label="Chart window"
            value={shown}
            options={RANGES}
            labelOf={rangeLabel}
            onChange={setRange}
            className="w-auto"
          />
        }
      />
      <div className="mt-6">
        {insights.data ? (
          <div className={cn(chartLoaded && 'animate-reveal')}>
            <CareerProgressChart progress={insights.data.progress} caption={TOTAL_CAPTION} />
          </div>
        ) : insights.isError ? (
          <StateView
            tone="danger"
            title="Couldn't load the chart"
            message="Check your connection and try again."
            actionLabel="Try again"
            onAction={() => void insights.refetch()}
          />
        ) : (
          <Skeleton className="h-[200px] rounded-md" />
        )}
      </div>
    </section>
  );
}

/** Below this many analyzed jobs there is too little to say anything about (IN-08). */
const ENOUGH = 3;

function Dashboard({ data, range }: { data: CareerInsights; range: InsightsRange }) {
  if (data.jobsAnalyzed.value < ENOUGH && data.applicationsSent.value === 0)
    return (
      <StateView
        art={<EmptyStateArt object="chart" />}
        title="Insights start after your first few jobs"
        message="Analyze a few jobs and the patterns in them show up here: the skills they ask for, the roles that fit, and how your applications move."
        actionLabel="Analyze a job"
        actionHref={'/create/build' as Route}
        className="py-16"
      />
    );
  const scored = data.atsScore.basedOn;
  return (
    <>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          Art={ProfileTermsIllustration}
          label="Jobs analyzed"
          value={data.jobsAnalyzed.value}
          footnote={comparedLine(data.jobsAnalyzed, data.range)}
        />
        <StatCard
          Art={ProfilePaperPlaneIllustration}
          label="Applications sent"
          value={data.applicationsSent.value}
          footnote={comparedLine(data.applicationsSent, data.range)}
        />
        <StatCard
          Art={NavInterviewPrepIllustration}
          label="At interview now"
          value={data.interviewsNow}
          footnote="From all your applications"
        />
        <StatCard
          Art={InsightsStarIllustration}
          label="Average ATS score"
          value={data.atsScore.average}
          outOf={100}
          // Says what it averages (IN-02): resumes, each scored against a job (D-15).
          footnote={
            scored === 0
              ? 'Score a resume against a job'
              : `Across ${scored} ${scored === 1 ? 'resume' : 'resumes'} scored`
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <ProgressCard pageRange={range} />
        <StagesCard stages={data.stages} />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <SkillsCard skills={data.skills} jobs={data.skillJobs} />
        <RolesCard roles={data.roles} />
      </div>
    </>
  );
}

/**
 * Insights (461:14), which replaced its coming-soon page: four counts, the applications over
 * time and where they stand, then the skills the jobs ask for and the roles applied to. Everything
 * is counted from the account's own activity (`toreview.md` §324). One window picker drives the page; the chart has its own.
 */
export function InsightsScreen() {
  const [range, setRange] = useState<InsightsRange>('30d');
  const insights = useInsights(range);
  const loaded = useReveal(Boolean(insights.data));

  if (queryPhase(insights) === 'error') {
    return (
      <div className={cn(pageFillMin, 'flex items-center justify-center')}>
        <StateView
          tone="danger"
          title="Something went wrong"
          message="We couldn't load your insights. Check your connection and try again."
          actionLabel="Try again"
          onAction={() => void insights.refetch()}
        />
      </div>
    );
  }

  return (
    <div className={cn(pageFrameInBar, 'flex flex-col gap-6 pb-10')}>
      <PageHeader title="Insights" />

      {/* Its own row, right-aligned over the cards: from 1280 the one-line header sits in the top
          bar's band, where a picker to the title's right ran under search and Build Resume. */}
      <div className="-mt-2 flex justify-end">
        <SelectField
          label="Insights window"
          value={range}
          options={RANGES}
          labelOf={rangeLabel}
          onChange={setRange}
          leading={<SettingsCalendarIllustration aria-hidden className="h-auto w-[19px]" />}
          className="w-auto font-semibold"
        />
      </div>

      {insights.data ? (
        <div className={cn('flex flex-col gap-6', loaded && 'animate-reveal')}>
          <InsightsSweep.Provider value={loaded}>
            <Dashboard data={insights.data} range={range} />
          </InsightsSweep.Provider>
        </div>
      ) : (
        // The dashboard's three rows at their loaded shapes, stacking below `xl` as it does.
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-2 gap-6 xl:grid-cols-4">
            {[0, 1, 2, 3].map((card) => (
              <Skeleton key={card} className="h-28 rounded-lg" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            {[0, 1].map((card) => (
              <Skeleton key={card} className="h-[310px] rounded-lg" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            {[0, 1].map((card) => (
              <Skeleton key={card} className="h-[320px] rounded-lg" />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
