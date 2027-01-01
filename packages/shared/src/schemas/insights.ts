import { z } from 'zod';

import type { CareerInsights } from '../models/insights';

/** The Insights page on the wire: counts of the account's own activity (`toreview.md` §324). */

export const insightsRangeSchema = z.enum(['7d', '30d', '90d']);
export const insightsQuerySchema = z.object({ range: insightsRangeSchema.default('30d') });

const count = z.number().int().nonnegative();
const stat = z.object({ value: count, previous: count });

export const careerInsightsSchema = z.object({
  range: insightsRangeSchema,
  jobsAnalyzed: stat,
  applicationsSent: stat,
  interviewsNow: count,
  atsScore: z.object({ average: z.number().int().min(0).max(100).nullable(), basedOn: count }),
  progress: z.array(z.object({ date: z.string(), total: count })).max(90),
  stages: z.object({ waiting: count, inReview: count, interview: count, offer: count, closed: count }),
  skills: z.array(z.object({ label: z.string().min(1).max(200), jobs: count, onProfile: z.boolean() })).max(5),
  skillJobs: count,
  roles: z.array(z.object({ label: z.string().min(1).max(300), applications: count })).max(5),
}) satisfies z.ZodType<CareerInsights>;
