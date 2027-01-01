import { sql } from 'kysely';

import type { SupportTopic } from '@nextkin/shared/models/support';

import type { Database } from '../../db/database';
import { errors } from '../../http/errors';
import { enqueue } from '../../outbox/outbox';
import { writeAudit, type RequestMeta } from './audit';
import { dbRole, type Staff } from './permissions';

/**
 * The support queue (audit A4): the messages people send from Help, newest first. Staff read one,
 * answer it by email, and close or reopen it. Replies live in `support_replies`, which only staff and
 * the system role can read, so they never reach a data export; deleting the account removes them with
 * the ticket. The audit log records that a reply went out, never what it said.
 */

export const TICKET_PAGE = 20;
export type TicketStatus = 'open' | 'closed';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const staffDb = (staff: Staff) => ({ userId: staff.identity.userId, role: dbRole(staff) });
const iso = (value: Date | string) => new Date(value).toISOString();

export interface TicketRow {
  id: string;
  topic: SupportTopic;
  excerpt: string;
  userId: string;
  status: TicketStatus;
  createdAt: string;
  replies: number;
}

export interface TicketQuery {
  status: TicketStatus | 'all';
  page: number;
}

export interface TicketList {
  rows: TicketRow[];
  page: number;
  pages: number;
  counts: { open: number; closed: number; all: number };
  /** The oldest open ticket, for the sidebar's queue line. */
  oldestOpenAt: string | null;
}

export async function listTickets(db: Database, staff: Staff, q: TicketQuery): Promise<TicketList> {
  return db.withStaff(staffDb(staff), 'admin: the support queue', async (tx) => {
    const n = await tx
      .selectFrom('support_tickets')
      .select([sql<number>`count(*) filter (where status = 'open')::int`.as('open'), sql<number>`count(*)::int`.as('all'), sql<Date | null>`min(created_at) filter (where status = 'open')`.as('oldest')])
      .executeTakeFirstOrThrow();
    const counts = { open: n.open, closed: n.all - n.open, all: n.all };
    const pages = Math.max(1, Math.ceil(counts[q.status] / TICKET_PAGE));
    const page = Math.min(Math.max(1, q.page), pages);
    let query = tx
      .selectFrom('support_tickets as t')
      .select(['t.id', 't.topic', 't.user_id', 't.status', 't.created_at', sql<string>`left(t.message, 160)`.as('excerpt'), sql<number>`(select count(*)::int from app.support_replies r where r.ticket_id = t.id)`.as('replies')])
      .orderBy('t.created_at', 'desc')
      .orderBy('t.id', 'desc')
      .limit(TICKET_PAGE)
      .offset((page - 1) * TICKET_PAGE);
    if (q.status !== 'all') query = query.where('t.status', '=', q.status);
    const rows = await query.execute();
    return {
      rows: rows.map((r) => ({ id: r.id, topic: r.topic as SupportTopic, excerpt: r.excerpt, userId: r.user_id, status: r.status as TicketStatus, createdAt: iso(r.created_at), replies: r.replies })),
      page,
      pages,
      counts,
      oldestOpenAt: n.oldest ? iso(n.oldest) : null,
    };
  });
}

export interface TicketDetail extends Omit<TicketRow, 'excerpt' | 'replies'> {
  message: string;
  /** Where a reply goes; null once the account is deleted. */
  email: string | null;
  requestId: string | null;
  closedAt: string | null;
  replies: { id: string; staffId: string; message: string; createdAt: string; emailedAt: string | null }[];
}

export async function readTicket(db: Database, staff: Staff, id: string): Promise<TicketDetail> {
  if (!UUID.test(id)) throw errors.notFound('ticket');
  return db.withStaff(staffDb(staff), 'admin: a support ticket', async (tx) => {
    const t = await tx
      .selectFrom('support_tickets as t')
      .innerJoin('users as u', 'u.id', 't.user_id')
      .select(['t.id', 't.topic', 't.message', 't.user_id', 't.status', 't.request_id', 't.created_at', 't.closed_at', 'u.email', 'u.status as user_status'])
      .where('t.id', '=', id)
      .executeTakeFirst();
    if (!t) throw errors.notFound('ticket');
    const replies = await tx.selectFrom('support_replies').select(['id', 'staff_id', 'message', 'created_at', 'emailed_at']).where('ticket_id', '=', id).orderBy('created_at').orderBy('id').execute();
    return {
      id: t.id,
      topic: t.topic as SupportTopic,
      message: t.message,
      userId: t.user_id,
      email: t.user_status === 'deleted' ? null : t.email,
      status: t.status as TicketStatus,
      requestId: t.request_id,
      createdAt: iso(t.created_at),
      closedAt: t.closed_at ? iso(t.closed_at) : null,
      replies: replies.map((r) => ({ id: r.id, staffId: r.staff_id, message: r.message, createdAt: iso(r.created_at), emailedAt: r.emailed_at ? iso(r.emailed_at) : null })),
    };
  });
}

/** Saves the reply and queues its email in one transaction, so a mail outage delays it, never loses it. */
export async function replyToTicket(db: Database, staff: Staff, id: string, message: string, meta: RequestMeta): Promise<TicketDetail> {
  if (!UUID.test(id)) throw errors.notFound('ticket');
  await db.withSystem(`admin ${staff.identity.userId}: reply to a support ticket`, async (tx) => {
    const t = await tx
      .selectFrom('support_tickets as t')
      .innerJoin('users as u', 'u.id', 't.user_id')
      .select(['t.user_id', 't.status', 'u.status as user_status'])
      .where('t.id', '=', id)
      .forUpdate('t')
      .executeTakeFirst();
    if (!t) throw errors.notFound('ticket');
    if (t.user_status === 'deleted') throw errors.conflict('This person deleted their account, so there is no address to reply to.');
    if (t.status !== 'open') throw errors.conflict('This ticket is closed. Reopen it to reply.');
    const reply = await tx.insertInto('support_replies').values({ ticket_id: id, staff_id: staff.identity.userId, message }).returning('id').executeTakeFirstOrThrow();
    await enqueue(tx, { queue: 'maintenance', groupId: `support:${id}`, type: 'support.email', payload: { kind: 'reply', id: reply.id }, correlationId: meta.requestId ?? null });
    await writeAudit(tx, staff, { action: 'support.reply', targetType: 'support_ticket', targetId: id, after: { replyId: reply.id, userId: t.user_id } }, meta);
  });
  return readTicket(db, staff, id);
}

export async function setTicketStatus(db: Database, staff: Staff, id: string, status: TicketStatus, meta: RequestMeta): Promise<TicketDetail> {
  if (!UUID.test(id)) throw errors.notFound('ticket');
  await db.withSystem(`admin ${staff.identity.userId}: ${status === 'closed' ? 'close' : 'reopen'} a support ticket`, async (tx) => {
    const t = await tx.selectFrom('support_tickets').select(['status', 'user_id']).where('id', '=', id).forUpdate().executeTakeFirst();
    if (!t) throw errors.notFound('ticket');
    if (t.status === status) return; // pressed twice, or a colleague got there first
    await tx.updateTable('support_tickets').set({ status, closed_at: status === 'closed' ? sql`now()` : null }).where('id', '=', id).execute();
    await writeAudit(tx, staff, { action: status === 'closed' ? 'support.close' : 'support.reopen', targetType: 'support_ticket', targetId: id, before: { status: t.status }, after: { status, userId: t.user_id } }, meta);
  });
  return readTicket(db, staff, id);
}
