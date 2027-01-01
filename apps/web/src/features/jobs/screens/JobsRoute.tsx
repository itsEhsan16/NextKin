'use client';

import { useSearchParams } from 'next/navigation';

import { TailorJobDrawer } from '../components/TailorJobDrawer';
import { JobsScreen } from './JobsScreen';

/**
 * `/jobs?job=<id>` opens that job on arrival (`src/features/jobs/jobHref.ts`).
 *
 * The parameter is read here, in the browser, rather than by the page on the server: a page that
 * awaits `searchParams` is rendered per request, so every click into it waited on the server.
 * Read on the client, the route is static and Next prefetches all of it (`toreview.md` §84).
 */
export function JobsRoute() {
  const params = useSearchParams();
  const job = params.get('job');
  // `?q=` is the top bar's search (redesign R4). A new search starts the page afresh.
  const q = params.get('q') ?? '';
  // `?view=saved` opens the saved jobs (audit H14).
  const view = params.get('view') === 'saved' ? 'saved' : 'all';
  return (
    <>
      <JobsScreen
        key={`${view}:${q}`}
        initialJobId={job ?? undefined}
        initialQuery={q || undefined}
        initialView={view}
      />
      {/* `?tailor=<id>`: "Tailor with AI" in a drawer over the list (owner, 2026-12-13). */}
      <TailorJobDrawer />
    </>
  );
}
