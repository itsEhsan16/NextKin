import type { ApplicationStatus } from '../models/job';

import { classifyMessage } from './classify';
import { extractInterviewDate } from './dates';
import { matchApplication } from './match';
import type {
  MailApplication,
  MailDateParts,
  MailKind,
  MailMessage,
  MailSuggestion,
} from './types';

/** How far along each status is. An email may only move an application forward. */
const RANK: Record<ApplicationStatus, number> = {
  applied: 0,
  viewed: 1,
  in_review: 2,
  interview: 3,
  offer: 4,
  not_selected: 5,
  withdrawn: 5,
};

/** Settled: no email reopens these. */
const SETTLED: readonly ApplicationStatus[] = ['offer', 'not_selected', 'withdrawn'];

const STATUS_FOR: Record<Exclude<MailKind, 'other'>, ApplicationStatus> = {
  confirmation: 'applied',
  assessment: 'in_review',
  interview: 'interview',
  rejection: 'not_selected',
  offer: 'offer',
};

const sameDay = (iso: string | undefined, parts: MailDateParts | undefined): boolean =>
  !!iso &&
  !!parts &&
  Number(iso.slice(0, 4)) === parts.year &&
  Number(iso.slice(5, 7)) === parts.month &&
  Number(iso.slice(8, 10)) === parts.day;

/**
 * The status an email offers for an application, or undefined when it offers nothing new.
 * Forward only, never out of a settled status; a rejection closes any open stage. An interview
 * email for an application already at Interview offers its new day, if it names a different one.
 */
export function suggestStatus(
  current: ApplicationStatus,
  kind: MailKind,
  options: { interviewAt?: string; interviewDate?: MailDateParts } = {},
): ApplicationStatus | undefined {
  if (kind === 'other' || SETTLED.includes(current)) return undefined;
  const next = STATUS_FOR[kind];
  if (kind === 'interview' && current === 'interview') {
    return options.interviewDate && !sameDay(options.interviewAt, options.interviewDate)
      ? 'interview'
      : undefined;
  }
  return RANK[next] > RANK[current] ? next : undefined;
}

/**
 * Cards for a batch of emails, newest first, at most one per application: the latest email about
 * it is where it stands. Messages already seen or dismissed are left out by the caller.
 */
export function buildSuggestions(
  messages: readonly MailMessage[],
  applications: readonly MailApplication[],
): MailSuggestion[] {
  const newest = [...messages].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const decided = new Set<string>();
  const cards: MailSuggestion[] = [];

  for (const message of newest) {
    const application = matchApplication(message, applications);
    if (!application || decided.has(application.id)) continue;
    // Mail from before they applied is about something else.
    if (message.receivedAt < application.appliedAt.slice(0, 10)) continue;
    const { kind, confidence, evidence } = classifyMessage(message);
    if (kind === 'other') continue;
    // The newest email about an application speaks for it, even when it offers no change.
    decided.add(application.id);
    const interviewDate =
      kind === 'interview' ? extractInterviewDate(message.text, message.receivedAt) : undefined;
    const status = suggestStatus(application.status, kind, {
      interviewAt: application.interviewAt,
      interviewDate,
    });
    if (!status) continue;
    cards.push({
      messageId: message.id,
      threadId: message.threadId,
      applicationId: application.id,
      kind,
      status,
      confidence,
      evidence,
      ...(interviewDate ? { interviewDate } : {}),
      receivedAt: message.receivedAt,
    });
  }
  return cards;
}
