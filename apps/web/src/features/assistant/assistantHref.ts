import type { Route } from 'next';

/**
 * The assistant with something already attached (`toreview.md` §102): the resume an
 * ATS score is about. Jobs come back with the assistant's own attachments (toreview §321). `AssistantRoute` reads the parameter and the
 * screen attaches the item once it has loaded.
 */
export function assistantHref(about?: { resume?: string }): Route {
  if (about?.resume) return `/assistant?resume=${encodeURIComponent(about.resume)}` as Route;
  return '/assistant' as Route;
}
