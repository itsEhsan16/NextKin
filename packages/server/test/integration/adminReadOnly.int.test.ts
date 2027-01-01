import { randomUUID } from 'node:crypto';

import { createHttpAdminSupportRepo } from '@nextkin/shared/repos/http/adminSupportRepo';
import { createHttpClient } from '@nextkin/shared/repos/http/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createMemoryEmail } from '../../src/email/email';
import { submitTicket } from '../../src/services/support';

import { classify } from '../../src/http/middleware/guards';
import { mobileLogin, ORIGIN, registered, startHarness, type Harness } from './fixtures/authHarness';
import { log } from './fixtures/pipeline';
import { makeStaff, staffLogin } from './fixtures/staffAccounts';

/**
 * Admin writes that changed rows nothing reads (audit M27): skills, technologies and templates ship
 * with a release, so the server refuses them and says so. And the public report route (M30): open to
 * someone signed out, and limited.
 */
let h: Harness;
let cookie: string;

beforeAll(async () => {
  h = await startHarness({});
  cookie = await staffLogin(h, await makeStaff(h, 'super_admin'));
});
afterAll(async () => h.close());

const id = randomUUID();
const WRITES: [string, string, unknown][] = [
  ['POST', '/admin/technologies', { name: 'Hono' }],
  ['PATCH', `/admin/technologies/${id}`, { name: 'Hono' }],
  ['POST', `/admin/technologies/${id}/review`, { decision: 'approve' }],
  ['POST', '/admin/technologies/import', { format: 'csv', content: 'name\nHono' }],
  ['POST', '/admin/kb/datasets', { notes: 'x' }],
  ['POST', '/admin/skills', { name: 'Hono', aliases: [] }],
  ['PUT', `/admin/skills/${id}/aliases`, { aliases: ['hono'] }],
  ['POST', `/admin/skills/${id}/terms`, { term: 'hono' }],
  ['POST', '/admin/skills/merges/resolve', { id: 'x', decision: 'merge' }],
  ['POST', '/admin/skill-categories', { name: 'Web' }],
  ['POST', '/admin/templates/classic/status', { status: 'published' }],
];

describe('content that ships with a release', () => {
  it.each(WRITES)('refuses %s %s, and says why', async (method, path, body) => {
    const response = await h.app.request(`/api/v1${path}`, { method, headers: { 'content-type': 'application/json', origin: ORIGIN, cookie }, body: JSON.stringify(body) });
    expect(response.status).toBe(409);
    expect(await response.text()).toMatch(/release/);
  });
});

describe('reporting a shared page', () => {
  it('needs no session, and one address may send five in ten minutes', async () => {
    const path = `/api/v1/public/shared-reports/${randomUUID()}/abuse-reports`;
    const response = await h.app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ category: 'spam', reason: '' }) });
    // Not 401 or 403: this link doesn't exist, which is all that is wrong with it.
    expect(response.status).toBe(404);
    expect(classify(path, false, 'POST')).toMatchObject({ limit: 5, windowSeconds: 600 });
  });
});

describe('the web client over these routes', () => {
  it('reads, answers and closes a ticket, and reads and sets operations', async () => {
    const fetch: typeof globalThis.fetch = (input, init) => h.app.request(String(input), { ...init, headers: { ...(init?.headers as Record<string, string>), cookie, origin: ORIGIN } }) as Promise<Response>;
    const repo = createHttpAdminSupportRepo(createHttpClient({ baseUrl: ORIGIN, client: 'web', fetch }));
    const email = await registered(h);
    await mobileLogin(h, email);
    const user = await h.db.withSystem('test: find the user', (tx) => tx.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow());
    const { id: ticket } = await submitTicket({ db: h.db, email: createMemoryEmail(), inbox: 'inbox@nkt-support.test', log }, { userId: user.id, role: 'user' }, { topic: 'question', message: 'Where is my file?' }, 'req-client');

    expect((await repo.tickets('open', 1)).rows.find((row) => row.id === ticket)).toMatchObject({ excerpt: 'Where is my file?', status: 'open', replies: 0 });
    expect(await repo.ticket(ticket)).toMatchObject({ email, message: 'Where is my file?' });
    const [reply] = (await repo.replyToTicket(ticket, 'In Documents.')).replies;
    expect(reply).toMatchObject({ message: 'In Documents.', emailedAt: null });
    expect(reply!.staff).not.toBe('');
    expect((await repo.setTicketStatus(ticket, 'closed')).status).toBe('closed');

    const before = await repo.operations();
    expect((await repo.setAiEnabled({ enabled: false, reason: 'client check' })).ai.enabled).toBe(false);
    expect((await repo.setAiEnabled({ enabled: true, reason: 'client check over' })).ai.enabled).toBe(true);
    const ios = { minimum: '1.0.0', latest: '1.1.0' };
    expect((await repo.setAppVersions({ platform: 'ios', ...ios })).versions).toEqual({ ...before.versions, ios });
    await repo.setAppVersions({ platform: 'ios', minimum: '0.0.0', latest: '0.0.0' });
  });
});
