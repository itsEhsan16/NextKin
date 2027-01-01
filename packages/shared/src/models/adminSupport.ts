import type { SupportTopic } from './support';

/**
 * The admin portal's support queue (audit A4, `services/admin/supportTickets.ts`) and its platform
 * switches (Settings › Operations, `services/admin/operations.ts`).
 */

export type SupportTicketStatus = 'open' | 'closed';
export type SupportTicketFilter = SupportTicketStatus | 'all';

/** One row of the queue. The list shows no address; opening a ticket does. */
export type AdminTicketRow = {
  id: string;
  topic: SupportTopic;
  /** The start of the message. */
  excerpt: string;
  userId: string;
  status: SupportTicketStatus;
  createdAt: string;
  /** How many replies staff have sent. */
  replies: number;
};

export type AdminTicketPage = {
  rows: AdminTicketRow[];
  page: number;
  pages: number;
  counts: { open: number; closed: number; all: number };
  oldestOpenAt: string | null;
};

export type AdminTicketReply = {
  id: string;
  /** The staff member's name, or a masked id where the name isn't known. */
  staff: string;
  message: string;
  createdAt: string;
  /** When the email went out; `null` while it is still on its way. */
  emailedAt: string | null;
};

export type AdminTicket = Omit<AdminTicketRow, 'excerpt' | 'replies'> & {
  message: string;
  /** Where a reply goes; `null` once the account is deleted. */
  email: string | null;
  requestId: string | null;
  closedAt: string | null;
  replies: AdminTicketReply[];
};

export type AppPlatform = 'ios' | 'android';
export const APP_PLATFORM_LABEL: Record<AppPlatform, string> = { ios: 'iPhone', android: 'Android' };

export type AppVersions = {
  /** Below this, the app shows only "Update". `null` while nothing is set. */
  minimum: string | null;
  latest: string | null;
};

export type AdminOperations = {
  ai: { enabled: boolean; changedAt: string | null };
  versions: Record<AppPlatform, AppVersions>;
  /** Every version of the published documents, newest first per document. */
  legal: { key: 'terms' | 'privacy' | 'faq'; version: number; publishedAt: string | null }[];
};

export const APP_VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/** Negative when `a` is the older version, 0 when they are the same. */
export function compareAppVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
