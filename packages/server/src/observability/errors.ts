/**
 * Error reports (Sentry, toreview §302). The API runs inside Next, whose own Sentry SDK
 * (apps/web/instrumentation.ts) is set up in a different bundle from this one, so the reporter is
 * kept on `globalThis` rather than in module state: whichever process starts first registers it,
 * and every copy of this module finds it. With no reporter (tests, a local run without a DSN),
 * reporting does nothing.
 */
type Reporter = (error: unknown, context: Record<string, unknown>) => void;

const KEY = Symbol.for('nextkin.errorReporter');
const slot = globalThis as unknown as { [KEY]?: Reporter };

export function setErrorReporter(reporter: Reporter | null): void {
  if (reporter) slot[KEY] = reporter;
  else delete slot[KEY];
}

/** Reports an error nobody expected. Never throws: a report must not turn into a second failure. */
export function reportError(error: unknown, context: Record<string, unknown> = {}): void {
  try {
    slot[KEY]?.(error, context);
  } catch {
    // Nothing to do: the error is already in the log.
  }
}
