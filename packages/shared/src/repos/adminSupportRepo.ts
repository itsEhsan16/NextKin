import { simulate } from '../mock/delay';
import { adminOperationsFixture, adminTicketsFixture } from '../mock/fixtures/adminSupport';
import {
  APP_PLATFORM_LABEL,
  compareAppVersions,
  type AdminOperations,
  type AdminTicket,
  type AdminTicketPage,
  type AppPlatform,
  type SupportTicketFilter,
  type SupportTicketStatus,
} from '../models/adminSupport';

import { auditRef, recordAdminAudit } from './adminAuditLog';
import { onAdminMockReset } from './adminMockReset';
import { clone, NotFoundError } from './state';

export const TICKETS_PAGE_SIZE = 20;

/** The support queue and the platform switches of the admin portal (audit A4, M30). */
export interface AdminSupportRepo {
  tickets(filter: SupportTicketFilter, page: number): Promise<AdminTicketPage>;
  ticket(id: string): Promise<AdminTicket>;
  /** Saves the reply and emails it. Refused while the ticket is closed. */
  replyToTicket(id: string, message: string): Promise<AdminTicket>;
  setTicketStatus(id: string, status: SupportTicketStatus): Promise<AdminTicket>;

  operations(): Promise<AdminOperations>;
  /** Turns every AI feature off, or back on. */
  setAiEnabled(input: { enabled: boolean; reason: string }): Promise<AdminOperations>;
  setAppVersions(input: {
    platform: AppPlatform;
    minimum: string;
    latest: string;
  }): Promise<AdminOperations>;
}

export function createMockAdminSupportRepo(): AdminSupportRepo {
  let tickets = clone(adminTicketsFixture);
  let operations = clone(adminOperationsFixture);
  onAdminMockReset(() => {
    tickets = clone(adminTicketsFixture);
    operations = clone(adminOperationsFixture);
  });
  const now = () => new Date().toISOString();
  const find = (id: string) => {
    const ticket = tickets.find((t) => t.id === id);
    if (!ticket) throw new NotFoundError('Ticket', id);
    return ticket;
  };

  return {
    tickets: (filter, page) =>
      simulate<AdminTicketPage>(
        () => {
          const open = tickets.filter((t) => t.status === 'open');
          const counts = {
            open: open.length,
            closed: tickets.length - open.length,
            all: tickets.length,
          };
          const pages = Math.max(1, Math.ceil(counts[filter] / TICKETS_PAGE_SIZE));
          const at = Math.min(Math.max(1, page), pages);
          const rows = tickets
            .filter((t) => filter === 'all' || t.status === filter)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice((at - 1) * TICKETS_PAGE_SIZE, at * TICKETS_PAGE_SIZE)
            .map((t) => ({
              id: t.id,
              topic: t.topic,
              excerpt: t.message.slice(0, 160),
              userId: t.userId,
              status: t.status,
              createdAt: t.createdAt,
              replies: t.replies.length,
            }));
          const oldestOpenAt = open.map((t) => t.createdAt).sort()[0] ?? null;
          return { rows, page: at, pages, counts, oldestOpenAt };
        },
        {
          empty: () => ({
            rows: [],
            page: 1,
            pages: 1,
            counts: { open: 0, closed: 0, all: 0 },
            oldestOpenAt: null,
          }),
        },
      ),
    ticket: (id) => simulate(() => clone(find(id))),
    replyToTicket: (id, message) =>
      simulate(() => {
        const ticket = find(id);
        if (ticket.status !== 'open') throw new Error('This ticket is closed. Reopen it to reply.');
        ticket.replies.push({
          id: `reply_${ticket.replies.length + 1}_${id}`,
          staff: 'Ehsan',
          message,
          createdAt: now(),
          emailedAt: null,
        });
        recordAdminAudit('Replied to a ticket', 'user', auditRef('ticket', id));
        return clone(ticket);
      }),
    setTicketStatus: (id, status) =>
      simulate(() => {
        const ticket = find(id);
        if (ticket.status !== status) {
          ticket.status = status;
          ticket.closedAt = status === 'closed' ? now() : null;
          recordAdminAudit(
            status === 'closed' ? 'Closed a ticket' : 'Reopened a ticket',
            'user',
            auditRef('ticket', id),
          );
        }
        return clone(ticket);
      }),

    operations: () => simulate(() => clone(operations)),
    setAiEnabled: ({ enabled, reason }) =>
      simulate(() => {
        operations.ai = { enabled, changedAt: now() };
        recordAdminAudit(enabled ? 'Turned AI on' : 'Turned AI off', 'user', 'platform ai', reason);
        return clone(operations);
      }),
    setAppVersions: ({ platform, minimum, latest }) =>
      simulate(() => {
        if (compareAppVersions(minimum, latest) > 0) {
          throw new Error('The oldest version can’t be newer than the one in the store.');
        }
        operations.versions[platform] = { minimum, latest };
        recordAdminAudit(
          'Changed app versions',
          'user',
          `platform ${APP_PLATFORM_LABEL[platform]}`,
        );
        return clone(operations);
      }),
  };
}
