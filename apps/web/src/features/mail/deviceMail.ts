/**
 * What this browser remembers about Gmail, per NextKin account: which mailbox is connected, when it
 * was last checked, and which emails were already dealt with so their cards don't come back. It
 * stays in this browser's storage; none of it is sent to NextKin. No email text is ever kept.
 */
export type DeviceMail = {
  /** The connected Gmail address, as Gmail reported it. */
  mailbox?: string;
  /** ISO-8601, the start of the last scan. */
  lastScanAt?: string;
  /** ISO-8601, the oldest unanswered card's email, so the next scan reaches back to it. */
  oldestPending?: string;
  /** Gmail message ids already turned into a card the person answered, or into nothing. */
  handled: string[];
};

const KEY = 'nextkin.gmail.v1';
/** Enough to cover months of hiring mail; the oldest drop off first. */
const HANDLED_LIMIT = 1000;
const EMPTY: DeviceMail = { handled: [] };

type Stored = Record<string, DeviceMail>;

function readAll(): Stored {
  if (typeof window === 'undefined') return {};
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Stored) : {};
  } catch {
    return {};
  }
}

export function readDeviceMail(userId: string): DeviceMail {
  const stored = readAll()[userId];
  return stored ? { ...EMPTY, ...stored, handled: stored.handled ?? [] } : EMPTY;
}

export function writeDeviceMail(userId: string, patch: Partial<DeviceMail>): DeviceMail {
  const all = readAll();
  const next = { ...readDeviceMail(userId), ...patch };
  next.handled = next.handled.slice(-HANDLED_LIMIT);
  all[userId] = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the scan still works, it just may show a card again.
  }
  return next;
}

/** Disconnecting forgets everything this browser knew about the mailbox. */
export function clearDeviceMail(userId: string): void {
  const all = readAll();
  delete all[userId];
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Nothing to do.
  }
}
