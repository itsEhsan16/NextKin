import { z } from 'zod';

import { SUPPORT_TOPIC_LABEL, type SupportTopic } from '../../models/support';
import type { AdminSupportRepo } from '../adminSupportRepo';
import { tailOf } from '../adminTrustRepo';
import { fetchStaffNames } from './adminStaffOps';
import type { HttpClient } from './client';

/**
 * `AdminSupportRepo` over `/api/v1/admin/support/*` and `/api/v1/admin/operations*`
 * (`http/routes/adminSupport.ts`, `adminOperations.ts`). Both switches send `confirm: true`: the
 * screen asks a second time before it calls them, and the server refuses a change without it.
 */
const topic = z
  .string()
  .transform((t): SupportTopic => (t in SUPPORT_TOPIC_LABEL ? (t as SupportTopic) : 'question'));
const status = z.enum(['open', 'closed']);

const pageSchema = z.object({
  rows: z.array(
    z.object({
      id: z.string(),
      topic,
      excerpt: z.string(),
      userId: z.string(),
      status,
      createdAt: z.string(),
      replies: z.number(),
    }),
  ),
  page: z.number(),
  pages: z.number(),
  counts: z.object({ open: z.number(), closed: z.number(), all: z.number() }),
  oldestOpenAt: z.string().nullable(),
});

const ticketSchema = z.object({
  id: z.string(),
  topic,
  message: z.string(),
  userId: z.string(),
  email: z.string().nullable(),
  status,
  requestId: z.string().nullable(),
  createdAt: z.string(),
  closedAt: z.string().nullable(),
  replies: z.array(
    z.object({
      id: z.string(),
      staffId: z.string(),
      message: z.string(),
      createdAt: z.string(),
      emailedAt: z.string().nullable(),
    }),
  ),
});

const versions = z.object({ minimum: z.string().nullable(), latest: z.string().nullable() });
const operationsSchema = z.object({
  ai: z.object({ enabled: z.boolean(), changedAt: z.string().nullable() }),
  versions: z.object({ ios: versions, android: versions }),
  legal: z.array(
    z.object({
      key: z.enum(['terms', 'privacy', 'faq']),
      version: z.number(),
      publishedAt: z.string().nullable(),
    }),
  ),
});

export function createHttpAdminSupportRepo(http: HttpClient): AdminSupportRepo {
  const path = (id: string) => `/admin/support/tickets/${encodeURIComponent(id)}`;
  const toTicket = async (raw: unknown) => {
    const ticket = ticketSchema.parse(raw);
    const names: Record<string, string> = ticket.replies.length
      ? await fetchStaffNames(http).catch(() => ({}))
      : {};
    return {
      ...ticket,
      replies: ticket.replies.map(({ staffId, ...reply }) => ({
        ...reply,
        staff: names[staffId] ?? `staff ···${tailOf(staffId)}`,
      })),
    };
  };

  return {
    tickets: async (filter, page) =>
      pageSchema.parse(
        await http.request('/admin/support/tickets', { query: { status: filter, page } }),
      ),
    ticket: async (id) => toTicket(await http.request(path(id))),
    replyToTicket: async (id, message) =>
      toTicket(await http.request(`${path(id)}/replies`, { body: { message } })),
    setTicketStatus: async (id, next) =>
      toTicket(await http.request(`${path(id)}/status`, { method: 'PUT', body: { status: next } })),

    operations: async () => operationsSchema.parse(await http.request('/admin/operations')),
    setAiEnabled: async (input) =>
      operationsSchema.parse(
        await http.request('/admin/operations/ai', {
          method: 'PUT',
          body: { ...input, confirm: true },
        }),
      ),
    setAppVersions: async (input) =>
      operationsSchema.parse(
        await http.request('/admin/operations/app-versions', {
          method: 'PUT',
          body: { ...input, confirm: true },
        }),
      ),
  };
}
