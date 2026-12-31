import * as Sentry from '@sentry/node';

import { setErrorReporter } from './errors';

/**
 * Starts Sentry in a process of our own (the worker). Next's processes use @sentry/nextjs instead.
 * Tracing stays with OpenTelemetry (./tracing.ts): Sentry only collects errors, and leaves the
 * global tracer provider alone (its default).
 */
export function startErrorReports(options: { dsn: string | undefined; environment: string; process: string }): void {
  if (!options.dsn) return;
  Sentry.init({
    dsn: options.dsn,
    environment: options.environment,
    serverName: options.process,
    tracesSampleRate: 0,
    // No account, address or page query leaves with a report (privacy policy, toreview §322).
    beforeSend: (event) => ({ ...event, user: undefined, request: undefined }),
  });
  setErrorReporter((error, context) => Sentry.captureException(error, { extra: context }));
}

/** Waits for queued reports to leave before the process exits. */
export async function flushErrorReports(): Promise<void> {
  await Sentry.flush(2000).catch(() => false);
}
