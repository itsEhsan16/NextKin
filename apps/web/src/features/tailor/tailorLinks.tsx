'use client';

import type { Route } from 'next';
import { createContext, useContext } from 'react';

import { tailorPath, targetPageHref, type TailorQuery, type TailorTargetRef } from './tailorTarget';

/**
 * Where the tailor flow's steps live, and where "back to the job" goes. On its own page that is
 * `/jobs/<id>/tailor` and the job's page. On Jobs the same steps open in a drawer over the list
 * (owner, 2026-12-13, as Jobright does), so there each step is a `/jobs?tailor=` address and
 * "back" closes the drawer: `TailorJobDrawer` provides those.
 */
export type TailorLinks = {
  path: (ref: TailorTargetRef, query?: TailorQuery) => Route;
  page: (ref: TailorTargetRef) => Route;
};

const PAGE_LINKS: TailorLinks = { path: tailorPath, page: targetPageHref };

const TailorLinksContext = createContext<TailorLinks>(PAGE_LINKS);

export const TailorLinksProvider = TailorLinksContext.Provider;

export const useTailorLinks = (): TailorLinks => useContext(TailorLinksContext);
