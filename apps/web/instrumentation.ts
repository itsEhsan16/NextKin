import * as Sentry from '@sentry/nextjs';

/**
 * Sentry on the Next server (toreview §302), which also serves the API: page and route errors are
 * captured by `onRequestError`, and the API's own error handler (it answers with a 500 envelope
 * rather than throwing) reports through the reporter registered here. Off unless SENTRY_DSN is set.
 */
export function register(): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.APP_ENV ?? process.env.NODE_ENV,
    serverName: 'web',
    // The API runs its own OpenTelemetry tracing (packages/server observability/tracing.ts).
    enableOpenTelemetrySetup: false,
    tracesSampleRate: 0,
    // No account, address or page query leaves with a report (privacy policy, toreview §322).
    beforeSend: (event) => ({ ...event, user: undefined, request: undefined }),
  });
  // The slot packages/server/src/observability/errors.ts reads.
  (globalThis as Record<symbol, unknown>)[Symbol.for('nextkin.errorReporter')] = (
    error: unknown,
    context: Record<string, unknown>,
  ) => Sentry.captureException(error, { extra: context });
}

export const onRequestError = Sentry.captureRequestError;
