import * as Sentry from '@sentry/nextjs';

import { startAnalytics } from '@/lib/analytics';

/**
 * Runs in the browser before the app hydrates (toreview §302): Sentry for errors, PostHog for
 * usage. Each is off unless its NEXT_PUBLIC_ key was set when the app was built.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_APP_ENV ?? process.env.NODE_ENV,
    tracesSampleRate: 0,
    // No account, address or page query leaves with a report (privacy policy, toreview §322).
    beforeSend: (event) => ({
      ...event,
      user: undefined,
      request: event.request?.url ? { url: event.request.url.split(/[?#]/)[0] } : undefined,
    }),
  });
}

startAnalytics();

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
