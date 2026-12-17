'use client';

import posthog from 'posthog-js';

import { setEventMirror } from '@nextkin/shared/queries';

/**
 * Product analytics (PostHog, toreview §302). Off unless NEXT_PUBLIC_POSTHOG_KEY was set at build
 * time. Every usage event the app already records (`track()`) is mirrored here too, and pages are
 * counted as they change.
 */
export const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY ?? '';
export const POSTHOG_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com';

let started = false;

export function startAnalytics(): void {
  if (started || !POSTHOG_KEY || typeof window === 'undefined') return;
  started = true;
  posthog.init(POSTHOG_KEY, {
    api_host: POSTHOG_HOST,
    defaults: '2026-08-30',
    person_profiles: 'identified_only',
    capture_pageview: 'history_change',
    // The page CSP allows scripts from this origin only: nothing extra is fetched from PostHog.
    disable_external_dependency_loading: true,
    disable_session_recording: true,
    disable_surveys: true,
  });
  setEventMirror((name, properties) => posthog.capture(name, properties));
}

/** Ties this browser's events to an account, by its id alone: no email or name (toreview §306). */
export function identifyUser(userId: string): void {
  if (!started) return;
  posthog.identify(userId);
}

/** Follows the account's "Share anonymized data" setting: off stops PostHog recording anything. */
export function setAnalyticsAllowed(allowed: boolean): void {
  if (!started) return;
  if (allowed) posthog.opt_in_capturing();
  else posthog.opt_out_capturing();
}

/** Called on sign-out, so the next person on this browser starts fresh. */
export function resetAnalytics(): void {
  if (started) posthog.reset();
}
