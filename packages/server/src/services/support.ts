import type { FaqItem, LegalDoc, LegalDocKey, SupportTicket, TicketInput } from '@nextkin/shared/models/support';

import type { Database, Identity } from '../db/database';
import type { EmailMessage, EmailPort } from '../email/email';
import { errors } from '../http/errors';
import type { Logger } from '../observability/logger';
import { enqueue } from '../outbox/outbox';

/**
 * Support (ImBackendImplementationPlan P12-13; V2 §8.5). The FAQ and the legal documents are
 * versioned content: users read the newest published version of each, and admins publish a new
 * version rather than editing one in place (P12-05). A ticket is kept and emailed to the support
 * inbox with its request id, so a reply can find the request in the logs.
 */

export interface SupportDeps {
  db: Database;
  email: EmailPort;
  inbox: string;
  log: Logger;
  /**
   * This deployment's web app (APP_ORIGIN, e.g. https://app.nextkin.ai). A legal document's public
   * address is built from it, never read from the stored body: the first seeded version carried a
   * domain we don't own (nextkin.app), and the apps and the Play listing link to whatever is here.
   */
  appOrigin?: string;
}

async function published<T>(db: Database, key: 'faq' | 'terms' | 'privacy'): Promise<T | null> {
  const row = await db.withAnonymous((tx) => tx.selectFrom('content_documents').select('body').where('key', '=', key).where('published_at', 'is not', null).orderBy('version', 'desc').executeTakeFirst());
  return (row?.body as T | undefined) ?? null;
}

export async function listFaq(db: Database): Promise<FaqItem[]> {
  return (await published<FaqItem[]>(db, 'faq')) ?? [];
}

export async function getLegal(db: Database, key: LegalDocKey, appOrigin?: string): Promise<LegalDoc> {
  const doc = await published<LegalDoc>(db, key);
  if (!doc) throw errors.notFound('document');
  return appOrigin ? { ...doc, url: `${appOrigin.replace(/\/+$/, '')}/legal/${key}` } : doc;
}

/** The support inbox's copy of a ticket; "Reply" there goes to the person who wrote it. */
export function ticketEmail(inbox: string, t: { id: string; topic: string; message: string; email: string; requestId: string | null }): EmailMessage {
  return {
    to: inbox,
    replyTo: t.email,
    subject: `[NextKin support] ${t.topic} — ${t.id}`,
    text: [`Ticket ${t.id}`, `Topic: ${t.topic}`, `From: ${t.email}`, `Request id: ${t.requestId ?? 'none'}`, '', t.message].join('\n'),
  };
}

export async function submitTicket(deps: SupportDeps, identity: Identity, input: TicketInput, requestId: string | null): Promise<SupportTicket> {
  const { row, email } = await deps.db.withUser(identity, async (tx) => {
    const user = await tx.selectFrom('users').select('email').where('id', '=', identity.userId).executeTakeFirstOrThrow();
    const row = await tx.insertInto('support_tickets').values({ user_id: identity.userId, topic: input.topic, message: input.message, request_id: requestId }).returningAll().executeTakeFirstOrThrow();
    return { row, email: user.email };
  });
  // The ticket is stored first; an email outage delays the inbox copy but never loses the ticket
  // (R-09): a copy that can't go now is queued for the worker, which keeps trying.
  await deps.email.send(ticketEmail(deps.inbox, { id: row.id, topic: input.topic, message: input.message, email, requestId })).catch(async (error: unknown) => {
    deps.log.error({ event: 'support.email_failed', ticketId: row.id, errorName: error instanceof Error ? error.name : typeof error }, 'support ticket stored but not emailed yet');
    await deps.db
      .withUser(identity, (tx) => enqueue(tx, { queue: 'maintenance', groupId: `support:${row.id}`, type: 'support.email', payload: { kind: 'ticket', id: row.id }, correlationId: requestId }))
      .catch((queueError: unknown) => deps.log.error({ event: 'support.email_not_queued', ticketId: row.id, errorName: queueError instanceof Error ? queueError.name : typeof queueError }, 'the support inbox copy was not queued; the ticket is in the admin portal'));
  });
  return { id: row.id, topic: input.topic, message: input.message, email, createdAt: new Date(row.created_at).toISOString() };
}
