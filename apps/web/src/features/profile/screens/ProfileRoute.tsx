'use client';

import { useSearchParams } from 'next/navigation';

import { sectionFromQuery } from '../profileLibrary';
import { ProfileScreen } from './ProfileScreen';

/**
 * `/profile?tab=<section>` scrolls to that section on arrival (toreview §295).
 *
 * Read here, in the browser, rather than by the page on the server: a page that awaits
 * `searchParams` is rendered per request, so every click into it waited on the server. Read on
 * the client, the route is static and Next prefetches all of it (`toreview.md` §84).
 */
export function ProfileRoute() {
  return <ProfileScreen initialSection={sectionFromQuery(useSearchParams().get('tab'))} />;
}
