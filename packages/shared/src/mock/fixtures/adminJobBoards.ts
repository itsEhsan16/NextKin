import type {
  AdminBoardCompany,
  AdminCategoryGaps,
  AdminJobBoardSummary,
  AdminJobCategory,
} from '../../models/adminJobBoards';

/**
 * Sample state for the admin Job boards page (toreview §288). The companies are a few of the 50
 * boards tested in §287; counts are sample values that only show the format.
 */

/** Fetch times stay relative to now, so "3 h ago" reads true whenever the mock runs. */
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

const company = (
  over: Partial<AdminBoardCompany> & Pick<AdminBoardCompany, 'id' | 'source' | 'token' | 'name'>,
): AdminBoardCompany => ({
  enabled: true,
  origin: 'seed',
  nextFetchAt: hoursFromNow(9),
  lastFetchedAt: hoursFromNow(-3),
  lastStatus: 'ok',
  lastError: null,
  lastJobCount: 120,
  failures: 0,
  disabledReason: null,
  openJobs: 6,
  ...over,
});

export const adminBoardCompaniesFixture: AdminBoardCompany[] = [
  company({
    id: 'jbc_01',
    source: 'greenhouse',
    token: 'stripe',
    name: 'Stripe',
    lastJobCount: 512,
    openJobs: 18,
  }),
  company({
    id: 'jbc_02',
    source: 'greenhouse',
    token: 'figma',
    name: 'Figma',
    lastJobCount: 164,
    openJobs: 9,
  }),
  company({
    id: 'jbc_03',
    source: 'greenhouse',
    token: 'robinhood',
    name: 'Robinhood',
    lastJobCount: 141,
    openJobs: 7,
  }),
  company({
    id: 'jbc_04',
    source: 'lever',
    token: 'palantir',
    name: 'Palantir',
    lastJobCount: 280,
    openJobs: 12,
  }),
  company({
    id: 'jbc_05',
    source: 'lever',
    token: 'spotify',
    name: 'Spotify',
    lastJobCount: 96,
    openJobs: 4,
  }),
  company({
    id: 'jbc_06',
    source: 'ashby',
    token: 'ramp',
    name: 'Ramp',
    lastJobCount: 88,
    openJobs: 8,
  }),
  company({
    id: 'jbc_07',
    source: 'ashby',
    token: 'notion',
    name: 'Notion',
    lastJobCount: 71,
    openJobs: 5,
  }),
  company({
    id: 'jbc_08',
    source: 'ashby',
    token: 'linear',
    name: 'Linear',
    lastStatus: 'empty',
    lastJobCount: 0,
    openJobs: 0,
  }),
  company({
    id: 'jbc_09',
    source: 'greenhouse',
    token: 'acmeapp',
    name: 'Acme',
    origin: 'link',
    enabled: false,
    lastStatus: 'gone',
    lastError: 'HTTP 404',
    lastJobCount: null,
    openJobs: 0,
    failures: 1,
    disabledReason: 'The board no longer exists (404).',
  }),
  company({
    id: 'jbc_10',
    source: 'lever',
    token: 'brex',
    name: 'Brex',
    lastStatus: 'failed',
    lastError: 'HTTP 503',
    failures: 2,
    nextFetchAt: hoursFromNow(1),
  }),
];

export const adminJobCategoriesFixture: AdminJobCategory[] = [
  {
    id: 'jcat_01',
    slug: 'full-stack',
    label: 'Full stack',
    origin: 'seed',
    enabled: true,
    usersWanting: 14,
    openJobs: 121,
    ruleCount: 1,
    createdAt: '2026-12-14T00:00:00Z',
  },
  {
    id: 'jcat_02',
    slug: 'java-full-stack',
    label: 'Java full stack',
    origin: 'seed',
    enabled: true,
    usersWanting: 6,
    openJobs: 14,
    ruleCount: 2,
    createdAt: '2026-12-14T00:00:00Z',
  },
  {
    id: 'jcat_03',
    slug: 'frontend',
    label: 'Frontend',
    origin: 'seed',
    enabled: true,
    usersWanting: 9,
    openJobs: 54,
    ruleCount: 2,
    createdAt: '2026-12-14T00:00:00Z',
  },
  {
    id: 'jcat_04',
    slug: 'data-engineer',
    label: 'Data Engineer',
    origin: 'auto',
    enabled: true,
    usersWanting: 3,
    openJobs: 22,
    ruleCount: 1,
    createdAt: '2026-12-14T03:00:00Z',
  },
];

export const adminCategoryGapsFixture: AdminCategoryGaps = {
  threshold: 2,
  roles: [
    { role: 'product manager', example: 'Senior Product Manager', users: 1, canMake: true },
    { role: 'devops engineer', example: 'DevOps Engineer', users: 1, canMake: true },
    { role: 'engineer', example: 'Engineer', users: 1, canMake: false },
  ],
};

export const adminJobBoardSummaryFixture: AdminJobBoardSummary = {
  openJobs: 211,
  closedJobs: 17,
  companies: { total: 50, enabled: 49, failing: 2 },
  lastDay: { boards: 50, stored: 228, closed: 17 },
  runs: [
    {
      startedAt: '2026-12-14T09:42:00Z',
      boards: 7,
      failedBoards: 0,
      jobsSeen: 640,
      jobsStored: 31,
      jobsClosed: 2,
    },
    {
      startedAt: '2026-12-14T09:41:00Z',
      boards: 7,
      failedBoards: 1,
      jobsSeen: 512,
      jobsStored: 24,
      jobsClosed: 0,
    },
    {
      startedAt: '2026-12-14T09:40:00Z',
      boards: 6,
      failedBoards: 0,
      jobsSeen: 388,
      jobsStored: 17,
      jobsClosed: 1,
    },
  ],
  settings: { categoryMinUsers: 2, cycleHours: 12 },
  aiSort: {
    waiting: 46,
    sorted: 38,
    none: 112,
    failed: 0,
    lastRun: { mode: 'batch', submittedAt: hoursFromNow(-20), endedAt: hoursFromNow(-19) },
    month: {
      tokens: { input: 214_000, output: 3_100, cacheRead: 1_020_000, cacheWrite: 1_800 },
      costUsd: 0.0167,
    },
  },
  matching: { usersMatched: 128, usersDue: 3, matches: 21_440, lastMatchedAt: hoursFromNow(0) },
};
