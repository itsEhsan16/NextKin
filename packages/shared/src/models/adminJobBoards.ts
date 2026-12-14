/**
 * The admin portal's Job boards page (server `routes/adminJobBoards.ts`, toreview §288): the
 * company boards we fetch (Greenhouse, Lever, Ashby), the categories their jobs are sorted into,
 * and the roles users want that no category covers yet.
 */

export const BOARD_SOURCES = ['greenhouse', 'lever', 'ashby'] as const;
export type BoardSource = (typeof BOARD_SOURCES)[number];

export const BOARD_SOURCE_LABEL: Record<BoardSource, string> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
};

/** `null` until the board's first fetch. */
export type BoardFetchStatus = 'ok' | 'empty' | 'failed' | 'gone';

export type AdminBoardCompany = {
  id: string;
  source: BoardSource;
  /** The board's name in its URL, e.g. "stripe". */
  token: string;
  name: string;
  enabled: boolean;
  /** Who added it: the seed list, staff, or a candidate's pasted job link. */
  origin: 'seed' | 'staff' | 'link' | 'auto';
  nextFetchAt: string;
  lastFetchedAt: string | null;
  lastStatus: BoardFetchStatus | null;
  lastError: string | null;
  /** Jobs on the whole board at the last fetch, before sorting. */
  lastJobCount: number | null;
  failures: number;
  disabledReason: string | null;
  /** Jobs from this board open in our store now (only those in a category are stored). */
  openJobs: number;
};

export type AdminJobCategory = {
  id: string;
  slug: string;
  label: string;
  /** Made by the seed list, automatically from users' roles, or by staff. */
  origin: 'seed' | 'auto' | 'staff';
  enabled: boolean;
  /** Active users whose desired roles this category covers, at the last daily count. */
  usersWanting: number;
  openJobs: number;
  /** How many title rules the category has; the rules themselves are edited through the API. */
  ruleCount: number;
  createdAt: string;
};

export type AdminCategoryGap = {
  /** The role as normalized ("data engineer"), with one way a user wrote it. */
  role: string;
  example: string;
  users: number;
  /** False where the role is too general to make a category from ("Engineer"). */
  canMake: boolean;
};

export type AdminBoardRun = {
  startedAt: string;
  boards: number;
  failedBoards: number;
  jobsSeen: number;
  jobsStored: number;
  jobsClosed: number;
};

export type AdminJobBoardSummary = {
  openJobs: number;
  closedJobs: number;
  companies: { total: number; enabled: number; failing: number };
  lastDay: { boards: number; stored: number; closed: number };
  runs: AdminBoardRun[];
  /** Users needed before a role becomes a category, and the hours between two fetches of a board. */
  settings: { categoryMinUsers: number; cycleHours: number };
  /**
   * The AI sort of jobs whose title names no kind of work (toreview §289): jobs waiting for it, what
   * it filed, what fit no category or got no answer, its last run, and its tokens and dollars over
   * the last 30 days.
   */
  aiSort: AdminBoardAiSort;
  /**
   * Per-user matching (toreview §290): users with stored matches, users waiting for the next run,
   * how many matches are stored, and when matching last ran.
   */
  matching: AdminBoardMatching;
};

export type AdminBoardMatching = {
  usersMatched: number;
  usersDue: number;
  matches: number;
  lastMatchedAt: string | null;
};

export type AdminBoardAiSort = {
  waiting: number;
  sorted: number;
  none: number;
  failed: number;
  lastRun: { mode: 'batch' | 'direct'; submittedAt: string; endedAt: string | null } | null;
  month: {
    tokens: { input: number; output: number; cacheRead: number; cacheWrite: number };
    costUsd: number;
  };
};

export type AdminCategoryGaps = { threshold: number; roles: AdminCategoryGap[] };

export type NewBoardCompany = { source: BoardSource; token: string; name: string };
