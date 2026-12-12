import { storage } from '@/lib/storage';

/**
 * What this phone remembers about Gmail, per NextKin account: which mailbox is connected, when it
 * was last checked, and which emails were already dealt with so their cards don't come back. It
 * stays in the app's own storage; none of it is sent to NextKin, and no email text is ever kept.
 * The refresh token is not here: it is in the keychain (`googleAuth.ts`).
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

/** Enough to cover months of hiring mail; the oldest drop off first. */
const HANDLED_LIMIT = 1000;
const EMPTY: DeviceMail = { handled: [] };

const keyFor = (userId: string) => `nextkin.gmail.v1.${userId}`;

export function readDeviceMail(userId: string): DeviceMail {
  const stored = storage.get<Partial<DeviceMail>>(keyFor(userId));
  return stored ? { ...EMPTY, ...stored, handled: stored.handled ?? [] } : EMPTY;
}

export function writeDeviceMail(userId: string, patch: Partial<DeviceMail>): DeviceMail {
  const next = { ...readDeviceMail(userId), ...patch };
  next.handled = next.handled.slice(-HANDLED_LIMIT);
  storage.set(keyFor(userId), next);
  return next;
}

/** Disconnecting forgets everything this phone knew about the mailbox. */
export function clearDeviceMail(userId: string): void {
  storage.remove(keyFor(userId));
}
