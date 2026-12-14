import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { NewBoardCompany } from '../models/adminJobBoards';
import { repos } from '../repos';

/**
 * Query hooks for the admin Job boards page (toreview §288). Keys sit under
 * `['admin', 'job-boards']`, so `qk.admin.all` still sweeps them.
 */
export const qkAdminJobBoards = {
  all: ['admin', 'job-boards'] as const,
  summary: () => ['admin', 'job-boards', 'summary'] as const,
  companies: () => ['admin', 'job-boards', 'companies'] as const,
  categories: () => ['admin', 'job-boards', 'categories'] as const,
  gaps: () => ['admin', 'job-boards', 'gaps'] as const,
};

export function useAdminJobBoardSummary() {
  return useQuery({
    queryKey: qkAdminJobBoards.summary(),
    queryFn: () => repos.adminJobBoards.summary(),
  });
}

export function useAdminBoardCompanies() {
  return useQuery({
    queryKey: qkAdminJobBoards.companies(),
    queryFn: () => repos.adminJobBoards.companies(),
  });
}

export function useAdminJobCategories() {
  return useQuery({
    queryKey: qkAdminJobBoards.categories(),
    queryFn: () => repos.adminJobBoards.categories(),
  });
}

export function useAdminCategoryGaps() {
  return useQuery({
    queryKey: qkAdminJobBoards.gaps(),
    queryFn: () => repos.adminJobBoards.gaps(),
  });
}

/** Any change can move the summary, both lists and the gaps, so it refreshes the whole page. */
function useBoardsChanged() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: qkAdminJobBoards.all });
}

export function useAddBoardCompany() {
  const changed = useBoardsChanged();
  return useMutation({
    mutationFn: (input: NewBoardCompany) => repos.adminJobBoards.addCompany(input),
    onSuccess: changed,
  });
}

export function useSetBoardCompanyEnabled() {
  const changed = useBoardsChanged();
  return useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      repos.adminJobBoards.setCompanyEnabled(id, enabled),
    onSuccess: changed,
  });
}

export function useFetchBoardCompanyNow() {
  const changed = useBoardsChanged();
  return useMutation({
    mutationFn: (id: string) => repos.adminJobBoards.fetchCompanyNow(id),
    onSuccess: changed,
  });
}

export function useAddJobCategory() {
  const changed = useBoardsChanged();
  return useMutation({
    mutationFn: ({ label, role }: { label: string; role?: string }) =>
      repos.adminJobBoards.addCategory(label, role),
    onSuccess: changed,
  });
}

export function useSetJobCategoryEnabled() {
  const changed = useBoardsChanged();
  return useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      repos.adminJobBoards.setCategoryEnabled(id, enabled),
    onSuccess: changed,
  });
}
