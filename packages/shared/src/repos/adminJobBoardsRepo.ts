import {
  adminBoardCompaniesFixture,
  adminCategoryGapsFixture,
  adminJobBoardSummaryFixture,
  adminJobCategoriesFixture,
} from '../mock/fixtures/adminJobBoards';
import { simulate } from '../mock/delay';
import type {
  AdminBoardCompany,
  AdminCategoryGaps,
  AdminJobBoardSummary,
  AdminJobCategory,
  NewBoardCompany,
} from '../models/adminJobBoards';
import { recordAdminAudit } from './adminAuditLog';
import { onAdminMockReset } from './adminMockReset';
import { clone } from './state';

/**
 * The admin Job boards page (toreview §288). The web never fetches a board: adding one or "fetch
 * now" makes it due, and the worker fetches it within a minute.
 */
export interface AdminJobBoardsRepo {
  summary(): Promise<AdminJobBoardSummary>;
  companies(): Promise<AdminBoardCompany[]>;
  addCompany(input: NewBoardCompany): Promise<void>;
  setCompanyEnabled(id: string, enabled: boolean): Promise<void>;
  fetchCompanyNow(id: string): Promise<void>;
  categories(): Promise<AdminJobCategory[]>;
  /** A category from a role name, sorted the way automatic categories are. */
  addCategory(label: string, role?: string): Promise<void>;
  setCategoryEnabled(id: string, enabled: boolean): Promise<void>;
  gaps(): Promise<AdminCategoryGaps>;
}

export class JobBoardRefusedError extends Error {
  constructor(
    readonly code: 'invalid_token' | 'duplicate' | 'too_general' | 'not_found',
    message: string,
  ) {
    super(message);
    this.name = 'JobBoardRefusedError';
  }
}

/** The board name from its URL, as the server's route checks it. */
export const BOARD_TOKEN = /^[A-Za-z0-9._-]{1,120}$/;

const GENERIC = new Set(['engineer', 'developer', 'senior', 'lead', 'staff', 'junior', 'manager']);

const slugOf = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function createMockAdminJobBoardsRepo(): AdminJobBoardsRepo {
  const fresh = () => ({
    companies: clone(adminBoardCompaniesFixture),
    categories: clone(adminJobCategoriesFixture),
    gaps: clone(adminCategoryGapsFixture),
  });
  let state = fresh();
  onAdminMockReset(() => {
    state = fresh();
  });

  const companyOf = (id: string) => {
    const found = state.companies.find((c) => c.id === id);
    if (!found) throw new JobBoardRefusedError('not_found', 'That board is not on the list.');
    return found;
  };
  const categoryOf = (id: string) => {
    const found = state.categories.find((c) => c.id === id);
    if (!found) throw new JobBoardRefusedError('not_found', 'That category does not exist.');
    return found;
  };

  return {
    summary: () =>
      simulate(() => {
        const companies = state.companies;
        return {
          ...clone(adminJobBoardSummaryFixture),
          companies: {
            total: companies.length,
            enabled: companies.filter((c) => c.enabled).length,
            failing: companies.filter((c) => c.lastStatus === 'failed' || c.lastStatus === 'gone')
              .length,
          },
        };
      }),
    companies: () => simulate(() => clone(state.companies), { empty: () => [] }),
    addCompany: (input) =>
      simulate(() => {
        if (!BOARD_TOKEN.test(input.token)) {
          throw new JobBoardRefusedError(
            'invalid_token',
            'Use the board name from its URL, e.g. stripe.',
          );
        }
        if (state.companies.some((c) => c.source === input.source && c.token === input.token)) {
          throw new JobBoardRefusedError('duplicate', 'That board is already on the list.');
        }
        state.companies = [
          {
            id: `jbc_new_${state.companies.length + 1}`,
            ...input,
            enabled: true,
            origin: 'staff',
            nextFetchAt: new Date().toISOString(),
            lastFetchedAt: null,
            lastStatus: null,
            lastError: null,
            lastJobCount: null,
            failures: 0,
            disabledReason: null,
            openJobs: 0,
          },
          ...state.companies,
        ];
        recordAdminAudit('Added a job board', 'provider', `${input.source}:${input.token}`);
      }),
    setCompanyEnabled: (id, enabled) =>
      simulate(() => {
        const found = companyOf(id);
        found.enabled = enabled;
        found.disabledReason = enabled ? null : 'Switched off by staff.';
        if (enabled) found.failures = 0;
        recordAdminAudit(
          enabled ? 'Switched a job board on' : 'Switched a job board off',
          'provider',
          found.name,
        );
      }),
    fetchCompanyNow: (id) =>
      simulate(() => {
        const found = companyOf(id);
        found.nextFetchAt = new Date().toISOString();
        recordAdminAudit('Fetched a job board now', 'provider', found.name);
      }),
    categories: () => simulate(() => clone(state.categories), { empty: () => [] }),
    addCategory: (label, role) =>
      simulate(() => {
        const words = (role ?? label).toLowerCase().split(/\s+/).filter(Boolean);
        if (words.every((w) => GENERIC.has(w))) {
          throw new JobBoardRefusedError(
            'too_general',
            'That role is too general to make a category from. Name it more precisely.',
          );
        }
        const slug = slugOf(
          words.filter((w) => !['senior', 'junior', 'lead', 'staff', 'sr'].includes(w)).join(' '),
        );
        if (state.categories.some((c) => c.slug === slug)) {
          throw new JobBoardRefusedError('duplicate', 'A category with that name already exists.');
        }
        state.categories = [
          ...state.categories,
          {
            id: `jcat_new_${state.categories.length + 1}`,
            slug,
            label,
            origin: 'staff',
            enabled: true,
            usersWanting: 0,
            openJobs: 0,
            ruleCount: 1,
            createdAt: new Date().toISOString(),
          },
        ];
        state.gaps.roles = state.gaps.roles.filter((g) => slugOf(g.role) !== slug);
        recordAdminAudit('Added a job category', 'provider', label);
      }),
    setCategoryEnabled: (id, enabled) =>
      simulate(() => {
        const found = categoryOf(id);
        found.enabled = enabled;
        recordAdminAudit(
          enabled ? 'Switched a job category on' : 'Switched a job category off',
          'provider',
          found.label,
        );
      }),
    gaps: () =>
      simulate(() => clone(state.gaps), {
        empty: () => ({ threshold: state.gaps.threshold, roles: [] }),
      }),
  };
}
