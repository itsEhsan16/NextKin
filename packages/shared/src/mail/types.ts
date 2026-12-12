import type { ApplicationStatus } from '../models/job';

/**
 * Gmail application updates (owner, 2026-12-02; `toreview.md` §275). Everything in this folder
 * runs on the candidate's own device: the mail is read, matched and classified there, and nothing
 * here may be sent to NextKin's servers, logs, analytics or any AI API. The only thing that leaves
 * the device is a status the candidate chose to save, through the ordinary status call.
 *
 * Pure and phone-safe: no clock, no I/O, no `Intl`. Dates come in as ISO strings.
 */

/** One email, reduced to what the rules read. Built from a Gmail message by `parseGmailMessage`. */
export type MailMessage = {
  id: string;
  threadId: string;
  fromName: string;
  /** Lower-cased address, e.g. `no-reply@acme.com`. */
  fromAddress: string;
  subject: string;
  /** Plain text of the body: HTML stripped, whitespace collapsed, capped in length. */
  text: string;
  /** ISO-8601, when the mailbox received it. */
  receivedAt: string;
};

/** What an email says about an application. */
export type MailKind =
  'confirmation' | 'assessment' | 'interview' | 'rejection' | 'offer' | 'other';

/** An application as the matcher sees it: no resume, no listing beyond who and what. */
export type MailApplication = {
  id: string;
  status: ApplicationStatus;
  company: string;
  title: string;
  /** The company's own web domain, from the listing's website or apply link, when known. */
  companyDomain?: string;
  /** ISO-8601 */
  appliedAt: string;
  /** ISO-8601 */
  interviewAt?: string;
};

export type MailClassification = {
  kind: MailKind;
  /** 0..1, from the weight of the phrases found. */
  confidence: number;
  /** The phrases that decided it (lower-cased), for the card's "why". */
  evidence: string[];
};

/** A date and time as the email wrote it, with no time zone: the device turns it into a moment. */
export type MailDateParts = {
  year: number;
  /** 1..12 */
  month: number;
  day: number;
  hour?: number;
  minute?: number;
};

/** One card: "Acme invited you to interview. Update?" The candidate decides; nothing is saved. */
export type MailSuggestion = {
  messageId: string;
  threadId: string;
  applicationId: string;
  kind: Exclude<MailKind, 'other'>;
  /** The status the card offers. */
  status: ApplicationStatus;
  confidence: number;
  evidence: string[];
  /** For an interview, when the email names a day. */
  interviewDate?: MailDateParts;
  /** ISO-8601, when the email arrived. */
  receivedAt: string;
};
