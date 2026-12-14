'use client';

import type { Route } from 'next';
import { useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

import type { TailorQuery } from '../tailor/tailorTarget';

/** What the tailor drawer adds to a Jobs address: which job, and the flow's own place. */
export const DRAWER_PARAMS = ['tailor', 'step', 'resumeId', 'run', 'mode'] as const;

/**
 * Jobs with the tailor drawer open on a job (owner, 2026-12-13): `/jobs?tailor=<id>&step=…`. The
 * rest of the address (the search, the open job) is kept, so the list under the drawer stays as
 * it was and closing lands on it unchanged.
 */
export function jobsTailorHref(
  current: URLSearchParams,
  jobId: string,
  query: TailorQuery = {},
): Route {
  const params = new URLSearchParams(current);
  DRAWER_PARAMS.forEach((key) => params.delete(key));
  params.set('tailor', jobId);
  if (query.run) params.set('run', query.run);
  if (query.resumeId) params.set('resumeId', query.resumeId);
  if (query.step) params.set('step', query.step);
  if (query.mode) params.set('mode', query.mode);
  return `/jobs?${params.toString()}` as Route;
}

/** The Jobs address with the drawer closed. */
export function jobsWithoutDrawer(current: URLSearchParams): Route {
  const params = new URLSearchParams(current);
  DRAWER_PARAMS.forEach((key) => params.delete(key));
  const search = params.toString();
  return (search ? `/jobs?${search}` : '/jobs') as Route;
}

/** For the Jobs page's "Tailor with AI" buttons: opens the drawer on that job. */
export function useJobsTailorHref(): (jobId: string) => Route {
  const params = useSearchParams();
  return useCallback(
    (jobId: string) => jobsTailorHref(new URLSearchParams(params.toString()), jobId),
    [params],
  );
}
