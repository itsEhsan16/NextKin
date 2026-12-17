/**
 * The reference content behind the Support and Legal rows on the Profile tab: help and contact,
 * which enter from the Support rows Figma PROFILE 02 draws and have no spec section of their own
 * (§7.14 is Skills Explorer), and the legal documents and the rights they describe (V2 §8.5).
 *
 * No artboard covers any of the screens themselves (plan §8, phase 9G). Both
 * halves are reference data the server will own: the FAQ and the two legal documents are read,
 * never written, and a support ticket is the one thing this file lets the app send.
 */

/** The filter row above the FAQ. Ordered as the help screen draws them. */
export type FaqTopic = 'getting_started' | 'resumes' | 'jobs' | 'billing' | 'account';

export const FAQ_TOPIC_LABEL: Record<FaqTopic, string> = {
  getting_started: 'Getting started',
  resumes: 'Resumes',
  jobs: 'Jobs',
  billing: 'Billing',
  account: 'Account',
};

export const FAQ_TOPIC_ORDER: readonly FaqTopic[] = [
  'getting_started',
  'resumes',
  'jobs',
  'billing',
  'account',
];

export type FaqItem = {
  id: string;
  topic: FaqTopic;
  question: string;
  /** One or two short paragraphs. Plain text — the answer body renders as prose, not markup. */
  answer: string;
};

/**
 * What a ticket is about. Deliberately not the same union as `FaqTopic`: a person writing to us
 * is usually reporting something rather than browsing a category, so "Something is broken" and
 * "Feedback" exist here and nowhere else.
 */
export type SupportTopic = 'question' | 'bug' | 'billing' | 'account' | 'feedback' | 'ai_report';

export const SUPPORT_TOPIC_LABEL: Record<SupportTopic, string> = {
  question: 'A question',
  bug: 'Something is broken',
  billing: 'Billing or my plan',
  account: 'My account or data',
  feedback: 'Feedback or an idea',
  ai_report: 'A reported AI answer',
};

export const SUPPORT_TOPIC_ORDER: readonly SupportTopic[] = [
  'question',
  'bug',
  'billing',
  'account',
  'feedback',
];

/**
 * Reporting what the AI wrote (Google Play's AI-generated content policy; toreview §306). A report
 * is a support ticket with its own topic, filed from the AI output itself, never from the contact
 * form's picker (which lists `SUPPORT_TOPIC_ORDER` only). It carries the reported text so staff
 * can judge it without opening the account.
 */
export type AiReportReason = 'offensive' | 'harmful' | 'false' | 'other';

export const AI_REPORT_REASON_LABEL: Record<AiReportReason, string> = {
  offensive: 'Offensive or hateful',
  harmful: 'Harmful or unsafe',
  false: 'False or made up',
  other: 'Something else',
};

export const AI_REPORT_REASON_ORDER: readonly AiReportReason[] = [
  'offensive',
  'harmful',
  'false',
  'other',
];

/** Where the reported text came from. */
export type AiReportSurface = 'assistant' | 'resume' | 'cover_letter';

export type AiReportInput = {
  surface: AiReportSurface;
  reason: AiReportReason;
  /** The assistant message's or the document's id, so staff can find it. */
  ref: string;
  /** The reported text itself, as the person saw it. Cut to fit the ticket. */
  excerpt: string;
};

const AI_REPORT_SURFACE_LABEL: Record<AiReportSurface, string> = {
  assistant: 'Assistant answer',
  resume: 'Resume',
  cover_letter: 'Cover letter',
};

/** The longest stretch of reported text a ticket carries (the ticket itself allows 5000). */
export const AI_REPORT_EXCERPT_MAX = 4000;

/** The ticket body for an AI report: what, why, where, then the text. */
export function aiReportMessage(input: AiReportInput): string {
  const excerpt = input.excerpt.trim();
  const cut =
    excerpt.length > AI_REPORT_EXCERPT_MAX
      ? `${excerpt.slice(0, AI_REPORT_EXCERPT_MAX)}…`
      : excerpt;
  return [
    `Reason: ${AI_REPORT_REASON_LABEL[input.reason]}`,
    `Where: ${AI_REPORT_SURFACE_LABEL[input.surface]} (${input.ref})`,
    '',
    cut.length > 0 ? cut : '(no text)',
  ].join('\n');
}

/** The reply window the product publishes. The contact screen promises this and nothing shorter. */
export const SUPPORT_REPLY_WINDOW = 'We reply within 2 business days.';

/** The longest message the form accepts; the counter under the field reads against it. */
export const SUPPORT_MESSAGE_MAX = 2000;

export type TicketInput = {
  topic: SupportTopic;
  message: string;
};

export type SupportTicket = {
  id: string;
  topic: SupportTopic;
  message: string;
  /** The account address the reply goes to; the form shows it read-only rather than asking. */
  email: string;
  /** ISO-8601 */
  createdAt: string;
};

/** The two documents §8.5 requires to be readable in-product, not only on the web. */
export type LegalDocKey = 'terms' | 'privacy';

export const LEGAL_DOC_TITLE: Record<LegalDocKey, string> = {
  terms: 'Terms of service',
  privacy: 'Privacy policy',
};

export const isLegalDocKey = (value: string): value is LegalDocKey =>
  value === 'terms' || value === 'privacy';

export type LegalSection = {
  id: string;
  heading: string;
  /** Plain-English prose. One or more paragraphs, joined by blank lines. */
  body: string;
};

export type LegalDoc = {
  key: LegalDocKey;
  title: string;
  /** ISO-8601 — the "Last updated" line §8.5 asks every version to carry. */
  updatedAt: string;
  /** The one-paragraph summary that stands above the sections. */
  intro: string;
  sections: LegalSection[];
  /** Where the canonical copy lives; the header's external-link action opens it. */
  url: string;
};
