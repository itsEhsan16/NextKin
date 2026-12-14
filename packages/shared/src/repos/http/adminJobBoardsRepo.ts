import { z } from 'zod';

import { BOARD_SOURCES, type AdminJobBoardSummary } from '../../models/adminJobBoards';
import { BOARD_TOKEN, JobBoardRefusedError, type AdminJobBoardsRepo } from '../adminJobBoardsRepo';
import type { HttpClient } from './client';

/**
 * `AdminJobBoardsRepo` over `/api/v1/admin/job-boards/*` (server `routes/adminJobBoards.ts`,
 * `services/admin/jobBoards.ts`). Every answer comes from the server; the wire is snake_case rows.
 */

const date = z.union([z.string(), z.date()]).transform((v) => new Date(v).toISOString());
const nullableDate = date.nullable();

const companySchema = z.object({
  id: z.string(),
  source: z.enum(BOARD_SOURCES),
  token: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  origin: z.enum(['seed', 'staff', 'link', 'auto']),
  next_fetch_at: date,
  last_fetched_at: nullableDate,
  last_status: z.enum(['ok', 'empty', 'failed', 'gone']).nullable(),
  last_error: z.string().nullable(),
  last_job_count: z.number().nullable(),
  failures: z.number(),
  disabled_reason: z.string().nullable(),
  open_jobs: z.number(),
});

const categorySchema = z.object({
  id: z.string(),
  slug: z.string(),
  label: z.string(),
  origin: z.enum(['seed', 'auto', 'staff']),
  enabled: z.boolean(),
  users_wanting: z.number(),
  open_jobs: z.number(),
  rules: z.array(z.unknown()),
  created_at: date,
});

const summarySchema = z.object({
  jobs: z.object({ open: z.number(), closed: z.number() }),
  companies: z.object({ total: z.number(), enabled: z.number(), failing: z.number() }),
  lastDay: z.object({ boards: z.number(), stored: z.number(), closed: z.number() }),
  runs: z.array(
    z.object({
      started_at: date,
      boards: z.number(),
      failed_boards: z.number(),
      jobs_seen: z.number(),
      jobs_stored: z.number(),
      jobs_closed: z.number(),
    }),
  ),
  settings: z.object({ categoryMinUsers: z.number(), cycleHours: z.number() }),
  aiSort: z.object({
    waiting: z.number(),
    sorted: z.number(),
    none: z.number(),
    failed: z.number(),
    lastRun: z
      .object({ mode: z.enum(['batch', 'direct']), submittedAt: date, endedAt: date.nullable() })
      .nullable(),
    month: z.object({
      tokens: z.object({
        input: z.number(),
        output: z.number(),
        cacheRead: z.number(),
        cacheWrite: z.number(),
      }),
      costUsd: z.number(),
    }),
  }),
  matching: z.object({
    usersMatched: z.number(),
    usersDue: z.number(),
    matches: z.number(),
    lastMatchedAt: date.nullable(),
  }),
});

const gapsSchema = z.object({
  threshold: z.number(),
  roles: z.array(
    z.object({ role: z.string(), example: z.string(), users: z.number(), canMake: z.boolean() }),
  ),
});

const toSummary = (raw: z.infer<typeof summarySchema>): AdminJobBoardSummary => ({
  openJobs: raw.jobs.open,
  closedJobs: raw.jobs.closed,
  companies: raw.companies,
  lastDay: raw.lastDay,
  runs: raw.runs.map((r) => ({
    startedAt: r.started_at,
    boards: r.boards,
    failedBoards: r.failed_boards,
    jobsSeen: r.jobs_seen,
    jobsStored: r.jobs_stored,
    jobsClosed: r.jobs_closed,
  })),
  settings: raw.settings,
  aiSort: raw.aiSort,
  matching: raw.matching,
});

export function createHttpAdminJobBoardsRepo(http: HttpClient): AdminJobBoardsRepo {
  const base = '/admin/job-boards';
  const patchCompany = (id: string, body: Record<string, unknown>) =>
    http.request(`${base}/companies/${encodeURIComponent(id)}`, { method: 'PATCH', body });
  const patchCategory = (id: string, body: Record<string, unknown>) =>
    http.request(`${base}/categories/${encodeURIComponent(id)}`, { method: 'PATCH', body });

  return {
    summary: async () => toSummary(summarySchema.parse(await http.request(`${base}/summary`))),
    companies: async () => {
      const { data } = z
        .object({ data: z.array(companySchema) })
        .parse(await http.request(`${base}/companies`));
      return data.map((c) => ({
        id: c.id,
        source: c.source,
        token: c.token,
        name: c.name,
        enabled: c.enabled,
        origin: c.origin,
        nextFetchAt: c.next_fetch_at,
        lastFetchedAt: c.last_fetched_at,
        lastStatus: c.last_status,
        lastError: c.last_error,
        lastJobCount: c.last_job_count,
        failures: c.failures,
        disabledReason: c.disabled_reason,
        openJobs: c.open_jobs,
      }));
    },
    addCompany: async (input) => {
      if (!BOARD_TOKEN.test(input.token)) {
        throw new JobBoardRefusedError(
          'invalid_token',
          'Use the board name from its URL, e.g. stripe.',
        );
      }
      await http.request(`${base}/companies`, { method: 'POST', body: input });
    },
    setCompanyEnabled: async (id, enabled) => {
      await patchCompany(id, { enabled });
    },
    fetchCompanyNow: async (id) => {
      await patchCompany(id, { fetchNow: true });
    },
    categories: async () => {
      const { data } = z
        .object({ data: z.array(categorySchema) })
        .parse(await http.request(`${base}/categories`));
      return data.map((c) => ({
        id: c.id,
        slug: c.slug,
        label: c.label,
        origin: c.origin,
        enabled: c.enabled,
        usersWanting: c.users_wanting,
        openJobs: c.open_jobs,
        ruleCount: c.rules.length,
        createdAt: c.created_at,
      }));
    },
    addCategory: async (label, role) => {
      await http.request(`${base}/categories`, {
        method: 'POST',
        body: role ? { label, role } : { label },
      });
    },
    setCategoryEnabled: async (id, enabled) => {
      await patchCategory(id, { enabled });
    },
    gaps: async () => gapsSchema.parse(await http.request(`${base}/gaps`)),
  };
}
