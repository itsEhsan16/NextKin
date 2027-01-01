/**
 * Whether a failed read means the thing isn't there, as opposed to a connection that dropped or a
 * server having a bad moment (audit L4). Only the first is final; the others deserve "Try again".
 */
export const isNotFound = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'NOT_FOUND';
