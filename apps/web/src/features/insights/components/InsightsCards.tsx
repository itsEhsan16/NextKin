import type { CareerInsights } from '@nextkin/shared/models';
import type { Route } from 'next';
import Link from 'next/link';
import {
  createContext,
  useContext,
  type ComponentType,
  type ReactNode,
  type SVGProps,
} from 'react';

import { cn } from '@/lib/cn';
import { Check } from '@/ui/lineIcons';
import { cardPad, cardSurface } from '@/ui/Card';
import { ProgressBar } from '@/ui/ProgressBar';

/** An Insights card with the one padding every card takes (toreview §132). */
export const insightPanel = cn(cardSurface, cardPad);

/** A card's heading and the line under it (462:3, 462:4). */
export function CardHead({
  id,
  title,
  subtitle,
  aside,
}: {
  id: string;
  title: string;
  subtitle: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 id={id} className="text-title-l text-text-primary">
          {title}
        </h2>
        <p className="mt-1 text-body-s text-text-tertiary">{subtitle}</p>
      </div>
      {aside}
    </div>
  );
}

/** A card head's way onward, styled as Home's "View all" (`SectionHeader`). */
export function CardLink({ href, children }: { href: Route; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="shrink-0 rounded-sm text-body-s font-semibold text-text-brand transition-opacity duration-press ease-standard hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
    >
      {children}
    </Link>
  );
}

/** One of the four stats (461:88): the board's art, the name, the figure and the line that
 * says what it counts. */
export function StatCard({
  Art,
  label,
  value,
  outOf,
  footnote,
}: {
  Art: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  /** A dash where there is nothing to average yet. */
  value: number | null;
  outOf?: number;
  footnote: string;
}) {
  return (
    <section aria-label={label} className={cn(insightPanel, 'flex items-center gap-4')}>
      <Art aria-hidden className="h-auto w-13 shrink-0" />
      <div className="min-w-0">
        <p className="text-body-m font-medium text-text-secondary">{label}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-display-l text-text-primary">
            {value ?? '–'}
            {outOf != null && value != null && (
              <span className="ml-1 text-title-l font-medium text-neutral-400">/ {outOf}</span>
            )}
          </span>
        </p>
        <p className="mt-0.5 text-body-s font-medium text-text-tertiary">{footnote}</p>
      </div>
    </section>
  );
}

/**
 * Whether the dashboard's bars sweep up as they appear (§196): only when the dashboard has just
 * replaced its skeleton. Opened again from the cache, the bars are simply there.
 */
export const InsightsSweep = createContext(false);

/** A labelled bar out of 100: the funnel's stages and the skill and role shares. */
function Bar({ pct, label, strong }: { pct: number; label: string; strong?: boolean }) {
  const sweep = useContext(InsightsSweep);
  return (
    <ProgressBar
      value={pct / 100}
      label={label}
      sweep={sweep}
      className="h-3 flex-1 rounded-sm bg-brand-50"
      fillClassName={cn('rounded-sm', strong ? 'bg-brand-600' : 'bg-border-selected')}
    />
  );
}

/** Where the window's applications stand today: each stage's count beside its share of them. */
export function StagesCard({ stages }: { stages: CareerInsights['stages'] }) {
  const rows: [string, number][] = [
    ['Waiting', stages.waiting],
    ['In review', stages.inReview],
    ['Interview', stages.interview],
    ['Offer', stages.offer],
    ['Closed', stages.closed],
  ];
  const sent = rows.reduce((sum, [, count]) => sum + count, 0);
  return (
    <section aria-labelledby="insights-stages" className={insightPanel}>
      <CardHead
        id="insights-stages"
        title="Where they stand"
        subtitle="The applications you sent, as they are today."
      />
      <dl className="mt-8 flex flex-col gap-6">
        {rows.map(([stage, count]) => (
          <div key={stage} className="flex items-center gap-3">
            <dt className="w-[72px] shrink-0 text-body-m font-medium text-text-primary">{stage}</dt>
            <dd className="flex flex-1 items-center gap-3">
              <Bar
                pct={sent === 0 ? 0 : (count / sent) * 100}
                label={`${stage}: ${count} of ${sent}`}
                strong={stage === 'Interview' || stage === 'Offer'}
              />
              <span className="w-6 text-right text-body-l font-bold text-text-primary">
                {count}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The skills the jobs read in the window ask for, and whether the profile has each. */
export function SkillsCard({ skills, jobs }: { skills: CareerInsights['skills']; jobs: number }) {
  return (
    <section aria-labelledby="insights-skills" className={insightPanel}>
      <CardHead
        id="insights-skills"
        title="Skills your jobs ask for"
        subtitle={`From the ${jobs} ${jobs === 1 ? 'job' : 'jobs'} you analyzed.`}
        aside={<CardLink href={'/profile#skills' as Route}>Your skills</CardLink>}
      />
      <dl className="mt-7 flex flex-col gap-5">
        {skills.map(({ label, jobs: asking, onProfile }) => (
          <div key={label} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 sm:flex-nowrap">
            <dt className="w-full shrink-0 truncate sm:w-[150px] text-body-m font-medium text-text-primary">
              {label}
            </dt>
            <dd className="flex min-w-0 flex-1 basis-full items-center gap-4 sm:basis-0">
              <Bar
                pct={jobs === 0 ? 0 : (asking / jobs) * 100}
                label={`${label}: ${asking} of ${jobs} jobs`}
                strong={onProfile}
              />
              <span className="w-[74px] shrink-0 text-right text-body-s text-text-secondary">
                {asking} of {jobs}
              </span>
              <span className="w-[118px] shrink-0 text-body-s">
                {onProfile ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-success-text">
                    <Check aria-hidden className="size-3.5" />
                    On your profile
                  </span>
                ) : (
                  <span className="text-text-tertiary">Not on your profile</span>
                )}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The titles applied to in the window, by how often. */
export function RolesCard({ roles }: { roles: CareerInsights['roles'] }) {
  const most = Math.max(...roles.map((role) => role.applications), 1);
  return (
    <section aria-labelledby="insights-roles" className={insightPanel}>
      <CardHead
        id="insights-roles"
        title="Roles you applied for"
        subtitle="By job title, most often first."
        aside={<CardLink href={'/applications' as Route}>View all</CardLink>}
      />
      {roles.length === 0 ? (
        <p className="mt-7 text-body-m text-text-secondary">
          Mark a job as applied and its title shows here.
        </p>
      ) : (
        <dl className="mt-7 flex flex-col gap-5">
          {roles.map(({ label, applications }, index) => (
            <div key={label} className="flex items-center gap-3">
              <dt className="w-[140px] shrink-0 truncate text-body-m font-medium text-text-primary">
                {label}
              </dt>
              <dd className="flex flex-1 items-center gap-3">
                <Bar
                  pct={(applications / most) * 100}
                  label={`${label}: ${applications}`}
                  strong={index === 0}
                />
                <span className="w-6 text-right text-body-l font-bold text-text-primary">
                  {applications}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
