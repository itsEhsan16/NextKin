import type { CareerInsights, InsightsRange } from '../../models/insights';

import { daysAgo } from './time';

/** A running count ending today: `totals[i]` is the count by the i-th of the last n days. */
const series = (totals: number[]) =>
  totals.map((total, index) => ({ date: daysAgo(totals.length - 1 - index), total }));

const MONTH = [
  0, 1, 1, 2, 2, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 7, 7, 7, 7, 9, 9, 9, 10, 11, 11, 12,
];
const QUARTER = Array.from({ length: 90 }, (_, day) => Math.round(31 * (day / 89) ** 1.15));

const SKILLS: CareerInsights['skills'] = [
  { label: 'Figma', jobs: 22, onProfile: true },
  { label: 'User Research', jobs: 18, onProfile: true },
  { label: 'Design Systems', jobs: 15, onProfile: false },
  { label: 'Interaction Design', jobs: 13, onProfile: true },
  { label: 'Usability Testing', jobs: 11, onProfile: false },
];

/** Insights for each window: one account seen over a shorter and a longer stretch. */
export const insightsFixture: Record<InsightsRange, CareerInsights> = {
  '7d': {
    range: '7d',
    jobsAnalyzed: { value: 7, previous: 6 },
    applicationsSent: { value: 3, previous: 2 },
    interviewsNow: 3,
    atsScore: { average: 81, basedOn: 4 },
    progress: series([0, 0, 0, 1, 2, 2, 3]),
    stages: { waiting: 2, inReview: 1, interview: 0, offer: 0, closed: 0 },
    skills: SKILLS.map((skill) => ({ ...skill, jobs: Math.max(1, Math.round(skill.jobs / 3.5)) })),
    skillJobs: 7,
    roles: [
      { label: 'Product Designer', applications: 2 },
      { label: 'UX Designer', applications: 1 },
    ],
  },
  '30d': {
    range: '30d',
    jobsAnalyzed: { value: 24, previous: 20 },
    applicationsSent: { value: 12, previous: 9 },
    interviewsNow: 3,
    atsScore: { average: 78, basedOn: 10 },
    progress: series(MONTH),
    stages: { waiting: 5, inReview: 2, interview: 2, offer: 1, closed: 2 },
    skills: SKILLS,
    skillJobs: 24,
    roles: [
      { label: 'Product Designer', applications: 5 },
      { label: 'UX Designer', applications: 4 },
      { label: 'UI Designer', applications: 2 },
      { label: 'Product Researcher', applications: 1 },
    ],
  },
  '90d': {
    range: '90d',
    jobsAnalyzed: { value: 58, previous: 40 },
    applicationsSent: { value: 31, previous: 24 },
    interviewsNow: 3,
    atsScore: { average: 76, basedOn: 26 },
    progress: series(QUARTER),
    stages: { waiting: 12, inReview: 5, interview: 3, offer: 2, closed: 9 },
    skills: SKILLS.map((skill) => ({ ...skill, jobs: Math.round(skill.jobs * 2.3) })),
    skillJobs: 58,
    roles: [
      { label: 'Product Designer', applications: 13 },
      { label: 'UX Designer', applications: 10 },
      { label: 'UI Designer', applications: 5 },
      { label: 'Product Researcher', applications: 3 },
    ],
  },
};
