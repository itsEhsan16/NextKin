import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createMemoryEmail } from '../../src/email/email';
import { searchAudit } from '../../src/services/admin/audit';
import { listTickets, TICKET_PAGE } from '../../src/services/admin/supportTickets';
import { ownedTables } from '../../src/services/privacy';
import { submitTicket } from '../../src/services/support';
import { sendSupportEmail } from '../../src/services/supportEmail';
import { ORIGIN, mobileLogin, registered, startHarness, type Harness } from './fixtures/authHarness';
import { log } from './fixtures/pipeline';
import { makeStaff, staffLogin, type TestStaff } from './fixtures/staffAccounts';

/**
 * The support queue in the admin portal (audit A4): who may read it, a reply that reaches its author
 * by email through the outbox, and the two places a reply must never be: the user's data export, and
 * the database after the account is gone.
 */
let h: Harness;
let support: TestStaff;
let cookie: string;
const INBOX = 'inbox@nkt-support.test';

beforeAll(async () => {
  h = await startHarness({});
  support = await makeStaff(h, 'support');
  cookie = await staffLogin(h, support);
});
afterAll(async () => h.close());

const call = (method: string, path: string, body?: unknown, as = cookie) =>
  h.app.request(`/api/v1/admin/support/tickets${path}`, { method, headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: as }, ...(body ? { body: JSON.stringify(body) } : {}) });

async function member() {
  const email = await registered(h);
  await mobileLogin(h, email);
  const user = await h.db.withSystem('test: find the user', (tx) => tx.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow());
  return { email, identity: { userId: user.id, role: 'user' as const } };
}
async function ticket(message = 'My download never finishes.') {
  const user = await member();
  const created = await submitTicket({ db: h.db, email: createMemoryEmail(), inbox: INBOX, log }, user.identity, { topic: 'question', message }, 'req-ticket');
  return { ...user, id: created.id };
}
const queued = (id: string) =>
  h.db.withSystem('test: read the outbox', (tx) => tx.selectFrom('outbox').select('payload').where('message_group_id', '=', `support:${id}`).execute()).then((rows) => rows.map((r) => r.payload as unknown as { type: string; payload: { kind: 'reply' | 'ticket'; id: string } }));

describe('the support queue', () => {
  it('lists, filters and pages tickets, and opens one', async () => {
    const t = await ticket();
    const res = await call('GET', '?status=open');
    expect(res.status).toBe(200);
    const page = (await res.json()) as { rows: { id: string; status: string }[]; counts: { open: number; closed: number; all: number } };
    expect(page.rows[0]).toMatchObject({ id: t.id, status: 'open' });
    expect(page.counts.all).toBe(page.counts.open + page.counts.closed);

    expect((await call('PUT', `/${t.id}/status`, { status: 'closed' })).status).toBe(200);
    const open = (await (await call('GET', '?status=open')).json()) as typeof page;
    expect(open.rows.map((r) => r.id)).not.toContain(t.id);
    const closed = (await (await call('GET', '?status=closed')).json()) as typeof page;
    expect(closed.rows.map((r) => r.id)).toContain(t.id);

    const detail = (await (await call('GET', `/${t.id}`)).json()) as Record<string, unknown>;
    expect(detail).toMatchObject({ id: t.id, message: 'My download never finishes.', status: 'closed', replies: [] });
    expect((await call('GET', '/00000000-0000-7000-8000-000000000000')).status).toBe(404);
  });

  it('pages twenty at a time', async () => {
    const user = await member();
    await h.db.withUser(user.identity, (tx) =>
      tx.insertInto('support_tickets').values(Array.from({ length: TICKET_PAGE + 1 }, (_, i) => ({ user_id: user.identity.userId, topic: 'question', message: `Ticket ${i}` }))).execute(),
    );
    const staff = { identity: { userId: support.userId, role: 'support' as const }, level: 'support' as const };
    const first = await listTickets(h.db, staff, { status: 'all', page: 1 });
    const second = await listTickets(h.db, staff, { status: 'all', page: 2 });
    expect(first.rows).toHaveLength(TICKET_PAGE);
    expect(second.rows.length).toBeGreaterThan(0);
    expect(first.pages).toBeGreaterThan(1);
    const ids = first.rows.map((r) => r.id);
    expect(second.rows.some((r) => ids.includes(r.id))).toBe(false);
  });

  it('is closed to curators', async () => {
    const curator = await staffLogin(h, await makeStaff(h, 'curator'));
    expect((await call('GET', '', undefined, curator)).status).toBe(403);
    expect((await call('GET', '', undefined, '')).status).toBe(401);
  });

  it('emails a reply through the outbox, carrying ids only, once', async () => {
    const t = await ticket();
    const reply = 'We restarted the export; please try the download again.';
    expect((await call('POST', `/${t.id}/replies`, { message: reply })).status).toBe(201);

    const messages = await queued(t.id);
    expect(messages).toHaveLength(1);
    expect(messages[0]!.type).toBe('support.email');
    const { payload } = messages[0]!;
    expect(Object.keys(payload).sort()).toEqual(['id', 'kind']);

    const email = createMemoryEmail();
    expect(await sendSupportEmail({ db: h.db, email, inbox: INBOX }, payload)).toBe('sent');
    expect(email.lastTo(t.email)).toMatchObject({ to: t.email, replyTo: INBOX });
    expect(email.lastTo(t.email)!.text).toContain(reply);
    // A redelivered message sends nothing twice.
    expect(await sendSupportEmail({ db: h.db, email, inbox: INBOX }, payload)).toBe('already_sent');
    expect(email.sent).toHaveLength(1);

    const staff = { identity: { userId: support.userId, role: 'support' as const }, level: 'support' as const };
    const audit = await searchAudit(h.db, staff, { targetId: t.id });
    expect(audit.map((r) => r.action)).toEqual(['support.reply']);
    expect(JSON.stringify(audit)).not.toContain(reply);
    expect(JSON.stringify(audit)).not.toContain(t.email);
  });

  it('takes no reply while closed, and is reopened first', async () => {
    const t = await ticket();
    await call('PUT', `/${t.id}/status`, { status: 'closed' });
    expect((await call('POST', `/${t.id}/replies`, { message: 'Too late' })).status).toBe(409);
    expect((await call('PUT', `/${t.id}/status`, { status: 'open' })).status).toBe(200);
    expect((await call('POST', `/${t.id}/replies`, { message: 'In time' })).status).toBe(201);
  });

  it('keeps replies out of the user’s data export and away from the user', async () => {
    const t = await ticket();
    await call('POST', `/${t.id}/replies`, { message: 'Staff words' });
    expect((await ownedTables(h.db, t.identity)).map((r) => r.table)).not.toContain('support_replies');
    await expect(h.db.withUser(t.identity, (tx) => tx.selectFrom('support_replies').selectAll().execute())).rejects.toThrow(/permission denied/);
  });

  it('removes the ticket and its replies with the account', async () => {
    const t = await ticket();
    await call('POST', `/${t.id}/replies`, { message: 'Goodbye' });
    const left = () => h.db.withSystem('test: count replies', (tx) => tx.selectFrom('support_replies').select('id').where('ticket_id', '=', t.id).execute());
    expect(await left()).toHaveLength(1);
    await h.db.withSystem('test: remove the account', (tx) => tx.deleteFrom('users').where('id', '=', t.identity.userId).execute());
    expect(await left()).toHaveLength(0);
    // The queued email finds nothing and ends quietly.
    const [message] = await queued(t.id);
    expect(await sendSupportEmail({ db: h.db, email: createMemoryEmail(), inbox: INBOX }, message!.payload)).toBe('gone');
  });

  it('queues the inbox copy when the email service is down', async () => {
    const user = await member();
    const down = { send: async () => Promise.reject(new Error('smtp down')) };
    const created = await submitTicket({ db: h.db, email: down, inbox: INBOX, log }, user.identity, { topic: 'question', message: 'Hello?' }, 'req-down');
    const [message] = await queued(created.id);
    expect(message).toMatchObject({ type: 'support.email', payload: { kind: 'ticket', id: created.id } });
    const email = createMemoryEmail();
    expect(await sendSupportEmail({ db: h.db, email, inbox: INBOX }, message!.payload)).toBe('sent');
    expect(email.lastTo(INBOX)).toMatchObject({ replyTo: user.email });
  });
});
