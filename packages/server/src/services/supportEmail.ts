import { sql } from 'kysely';

import type { Database } from '../db/database';
import type { EmailPort } from '../email/email';
import type { SUPPORT_EMAILS } from '../queue/envelope';
import { ticketEmail } from './support';

/**
 * Support emails sent from the worker (audit A4): a staff reply to the person who wrote in, and the
 * support inbox's copy of a ticket when it could not be sent at once. The message carries an id only;
 * the address and the text are read here. A reply is marked as sent, so a redelivered message does not
 * send it twice.
 */
export interface SupportEmailDeps {
  db: Database;
  email: EmailPort;
  inbox: string;
}

export async function sendSupportEmail(deps: SupportEmailDeps, message: { kind: (typeof SUPPORT_EMAILS)[number]; id: string }): Promise<'sent' | 'already_sent' | 'gone'> {
  if (message.kind === 'ticket') {
    const t = await deps.db.withSystem('support: read a ticket to email', (tx) =>
      tx.selectFrom('support_tickets as t').innerJoin('users as u', 'u.id', 't.user_id').select(['t.id', 't.topic', 't.message', 't.request_id', 'u.email', 'u.status']).where('t.id', '=', message.id).executeTakeFirst(),
    );
    if (!t || t.status === 'deleted') return 'gone';
    await deps.email.send(ticketEmail(deps.inbox, { id: t.id, topic: t.topic, message: t.message, email: t.email, requestId: t.request_id }));
    return 'sent';
  }
  const r = await deps.db.withSystem('support: read a reply to email', (tx) =>
    tx
      .selectFrom('support_replies as r')
      .innerJoin('support_tickets as t', 't.id', 'r.ticket_id')
      .innerJoin('users as u', 'u.id', 't.user_id')
      .select(['r.message', 'r.emailed_at', 't.id as ticket_id', 't.message as asked', 'u.email', 'u.status'])
      .where('r.id', '=', message.id)
      .executeTakeFirst(),
  );
  if (!r || r.status === 'deleted') return 'gone';
  if (r.emailed_at) return 'already_sent';
  await deps.email.send({
    to: r.email,
    // An answer to our answer goes to the support inbox, with the ticket in its subject.
    replyTo: deps.inbox,
    subject: `Re: your message to NextKin support [${r.ticket_id.slice(-8)}]`,
    text: [r.message, '', 'NextKin support', '', 'You wrote:', ...r.asked.split('\n').map((line) => `> ${line}`)].join('\n'),
  });
  await deps.db.withSystem('support: mark a reply as sent', (tx) => tx.updateTable('support_replies').set({ emailed_at: sql`now()` }).where('id', '=', message.id).execute());
  return 'sent';
}
