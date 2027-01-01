/**
 * The web Insights page (Figma 461:14): how the job search is going over a window of time.
 *
 * Every figure is a count of something the account really did or holds: job descriptions read,
 * applications recorded, ATS reports scored, skills those jobs name (audit C2, `toreview.md` §324).
 * Where an application stands is where it stands today: no history of moves is kept, so nothing here
 * claims one. No likelihoods, no comparisons with other people.
 */

export type InsightsRange = '7d' | '30d' | '90d';

export const INSIGHTS_RANGE_DAYS: Record<InsightsRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

export const INSIGHTS_RANGE_LABEL: Record<InsightsRange, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

/** A count over the window, and the same count over the window before it. */
export type InsightsStat = { value: number; previous: number };

/** A skill the window's jobs ask for: in how many of them, and whether the profile has it. */
export type InsightsSkill = { label: string; jobs: number; onProfile: boolean };

export type CareerInsights = {
  range: InsightsRange;
  jobsAnalyzed: InsightsStat;
  applicationsSent: InsightsStat;
  /** Applications from any time that stand at Interview today. */
  interviewsNow: number;
  /** The average ATS score of resumes scored against a job in the window; null with none. */
  atsScore: { average: number | null; basedOn: number };
  /** Applications so far in the window, one point per day, oldest first. ISO dates. */
  progress: { date: string; total: number }[];
  /** Where the applications sent in the window stand today. They add up to those sent. */
  stages: { waiting: number; inReview: number; interview: number; offer: number; closed: number };
  /** The most asked for first, out of `skillJobs` jobs read in the window. */
  skills: InsightsSkill[];
  skillJobs: number;
  /** The job titles applied to in the window, the most frequent first. */
  roles: { label: string; applications: number }[];
};
