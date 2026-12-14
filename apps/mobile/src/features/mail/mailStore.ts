import type { ApplicationWithJob } from '@nextkin/shared/models';
import {
  buildSuggestions,
  domainOf,
  FIRST_SCAN_DAYS,
  gmailQueries,
  parseGmailMessage,
  type MailApplication,
  type MailSuggestion,
} from '@nextkin/shared/mail';
import { useEffect } from 'react';
import { create } from 'zustand';

import { clearDeviceMail, readDeviceMail, writeDeviceMail, type DeviceMail } from './deviceMail';
import {
  getMailboxAddress,
  getMessage,
  GmailAuthExpired,
  inBatches,
  listMessageIds,
} from './gmailClient';
import {
  connectGoogle,
  disconnectGoogle,
  forgetGmailToken,
  GmailAccessFailure,
  gmailAccessToken,
  GmailGrantLost,
  type GmailAccessError,
} from './googleAuth';

/**
 * The Gmail scan's state on this phone, shared by the Gmail settings screen and the Applied list
 * (the web app's `mailStore.ts`, with a refresh token in place of the browser's popup). Cards live
 * in memory; only what `deviceMail` lists is kept. Nothing in this file talks to NextKin's API: a
 * card becomes a status change only through the screen's own status call, when the person taps
 * Update.
 */
export type MailPhase = 'idle' | 'connecting' | 'scanning' | 'done' | 'expired' | 'error';

type MailState = {
  userId?: string;
  device: DeviceMail;
  phase: MailPhase;
  error?: GmailAccessError;
  suggestions: MailSuggestion[];
};

export const useMailStore = create<MailState>(() => ({
  device: { handled: [] },
  phase: 'idle',
  suggestions: [],
}));

const { getState, setState } = useMailStore;

/** Points the store at the signed-in account, loading what this phone remembers for it. */
export function useMailAccount(userId: string | undefined): void {
  useEffect(() => {
    if (userId && getState().userId !== userId) {
      setState({ userId, device: readDeviceMail(userId), phase: 'idle', suggestions: [] });
    }
  }, [userId]);
}

/** The matcher's view of the applications: who, what, and the company's own web domain. */
export const toMailApplications = (rows: readonly ApplicationWithJob[]): MailApplication[] =>
  rows.map(({ application, job }) => ({
    id: application.id,
    status: application.status,
    company: job.company,
    title: job.title,
    companyDomain: domainOf(job.companyWebsite) ?? domainOf(job.applyUrl),
    appliedAt: application.appliedAt,
    ...(application.interviewAt ? { interviewAt: application.interviewAt } : {}),
  }));

const reasonOf = (error: unknown): GmailAccessError =>
  error instanceof GmailAccessFailure ? error.reason : 'failed';

export async function connectGmail(userId: string): Promise<boolean> {
  setState({ phase: 'connecting', error: undefined });
  try {
    const token = await connectGoogle(userId);
    const mailbox = await getMailboxAddress(token);
    setState({ device: writeDeviceMail(userId, { mailbox }), phase: 'idle' });
    return true;
  } catch (error) {
    const reason = reasonOf(error);
    setState({ phase: reason === 'cancelled' ? 'idle' : 'error', error: reason });
    return false;
  }
}

export async function disconnectGmail(userId: string): Promise<void> {
  clearDeviceMail(userId);
  setState({ device: { handled: [] }, phase: 'idle', error: undefined, suggestions: [] });
  await disconnectGoogle(userId);
}

/** The oldest card still waiting, so the next scan looks back far enough to bring it back. */
const oldestPending = (cards: MailSuggestion[]): string | undefined =>
  cards.map((card) => card.receivedAt).sort()[0];

/** Where a scan starts: the last one, or an unanswered card's email, or the first application. */
function scanStart(device: DeviceMail, applications: MailApplication[], now: number): string {
  const floor = new Date(now - FIRST_SCAN_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const first = applications.map((a) => a.appliedAt).sort()[0] ?? floor;
  const candidates = [device.lastScanAt ?? (first > floor ? first : floor)];
  if (device.oldestPending) candidates.push(device.oldestPending);
  return candidates.sort()[0] ?? floor;
}

/** Most messages one scan reads, newest first. */
const SCAN_LIMIT = 150;

/** Reads new hiring mail and turns it into cards. Never opens Google's page: it uses the grant. */
export async function scanGmail(
  userId: string,
  rows: readonly ApplicationWithJob[],
): Promise<void> {
  const { device, phase } = getState();
  if (!device.mailbox || phase === 'scanning' || phase === 'connecting' || rows.length === 0) {
    return;
  }
  setState({ phase: 'scanning', error: undefined });
  try {
    let token = await gmailAccessToken(userId);
    const applications = toMailApplications(rows);
    const startedAt = new Date().toISOString();
    const handled = new Set(device.handled);
    const ids: string[] = [];
    const list = async (q: string) => {
      try {
        return await listMessageIds(token, q, SCAN_LIMIT);
      } catch (error) {
        // An access token Google retired early: one fresh token, then give up.
        if (!(error instanceof GmailAuthExpired)) throw error;
        forgetGmailToken();
        token = await gmailAccessToken(userId);
        return listMessageIds(token, q, SCAN_LIMIT);
      }
    };
    for (const q of gmailQueries(applications, scanStart(device, applications, Date.now()))) {
      for (const id of await list(q)) {
        if (!handled.has(id) && !ids.includes(id)) ids.push(id);
      }
    }
    const fetched = await inBatches(ids.slice(0, SCAN_LIMIT), 5, (id) => getMessage(token, id));
    const fresh = buildSuggestions(fetched.map(parseGmailMessage), applications);
    const carded = new Set(fresh.map((card) => card.messageId));

    // One card per application: a newer email replaces a waiting one.
    const byApplication = new Map(getState().suggestions.map((card) => [card.applicationId, card]));
    for (const card of fresh) {
      const waiting = byApplication.get(card.applicationId);
      if (!waiting || waiting.receivedAt <= card.receivedAt) {
        byApplication.set(card.applicationId, card);
      }
    }
    const suggestions = [...byApplication.values()].sort((a, b) =>
      b.receivedAt.localeCompare(a.receivedAt),
    );
    const next = writeDeviceMail(userId, {
      lastScanAt: startedAt,
      oldestPending: oldestPending(suggestions),
      handled: [...device.handled, ...ids.filter((id) => !carded.has(id))],
    });
    setState({ device: next, suggestions, phase: 'done' });
  } catch (error) {
    if (error instanceof GmailGrantLost || error instanceof GmailAuthExpired) {
      forgetGmailToken();
      setState({ phase: 'expired' });
      return;
    }
    setState({ phase: 'error', error: reasonOf(error) });
  }
}

/** The person answered a card (Update or Not right): it goes, and its email won't make another. */
export function resolveSuggestion(userId: string, messageId: string): void {
  const { device, suggestions } = getState();
  const remaining = suggestions.filter((card) => card.messageId !== messageId);
  setState({
    suggestions: remaining,
    device: writeDeviceMail(userId, {
      handled: [...device.handled, messageId],
      oldestPending: oldestPending(remaining),
    }),
  });
}
