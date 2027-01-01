import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createClerkIdentityProvider, type ClerkUserLike } from '../../src/auth/adapters/clerk/provider';
import { resolveUser } from '../../src/auth/users';
import { createApi } from '../../src/http/app';
import { address, call, ORIGIN, startHarness, type Harness } from './fixtures/authHarness';

/** Email, password and two-factor through Clerk (toreview §322): Clerk owns them, our copy follows. */
const KEY = Buffer.from('a webhook key for the tests only');
const SECRET = `whsec_${KEY.toString('base64')}`;

let h: Harness;
let clerkApi: Harness;
const people = new Map<string, ClerkUserLike>();
let down = false;

const person = (id: string, email: string): ClerkUserLike => {
  const user: ClerkUserLike = {
    id,
    firstName: 'Cleo',
    lastName: 'Clerk',
    primaryEmailAddressId: 'e1',
    emailAddresses: [{ id: 'e1', emailAddress: email, verification: { status: 'verified' } }],
    externalAccounts: [],
    passwordEnabled: true,
    twoFactorEnabled: true,
  };
  people.set(id, user);
  return user;
};
const move = (id: string, email: string) => {
  people.get(id)!.emailAddresses[0]!.emailAddress = email;
};

beforeAll(async () => {
  h = await startHarness();
  const clerk = createClerkIdentityProvider({
    verify: async (token) => ({ sub: token.split(':')[0]!, sid: `sess_${token}` }),
    getUser: async (id) => {
      if (down) throw new Error('Clerk is down');
      const user = people.get(id);
      if (!user) throw Object.assign(new Error('not found'), { status: 404 });
      return user;
    },
    sessionActive: async () => true,
    revokeSession: async () => {},
    activeSessionIds: async () => [],
    deleteUser: async () => {},
  });
  const app = createApi({
    checks: { database: async () => {}, valkey: async () => {}, storage: async () => {}, queue: async () => {} },
    db: h.db,
    config: { appEnv: 'test', appOrigin: ORIGIN, cursorSecret: 'x'.repeat(40) },
    rateLimiter: { hit: async (_key, limit) => ({ allowed: true, limit, remaining: limit, resetSeconds: 0 }) },
    identity: { ...h.stack.identity, idp: clerk, clerk, clerkWebhookSecret: SECRET },
  });
  clerkApi = { ...h, app };
});
afterAll(async () => {
  await h.close();
});

async function signIn(id: string): Promise<Record<string, string>> {
  const res = await call(clerkApi, '/auth/clerk/exchange', { body: { token: `${id}:${'t'.repeat(30)}`, client: 'web' }, headers: { origin: ORIGIN } });
  expect(res.status).toBe(200);
  return { cookie: res.headers.get('set-cookie')!.split(';')[0]!, origin: ORIGIN };
}
const emailOf = (id: string) => h.db.withSystem('test: read an email', (tx) => tx.selectFrom('users').select('email').where('identity_sub', '=', id).executeTakeFirstOrThrow()).then((r) => r.email);

function webhook(event: unknown, secret = KEY) {
  const body = JSON.stringify(event);
  const id = 'msg_1';
  const at = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', secret).update(`${id}.${at}.${body}`).digest('base64');
  return clerkApi.app.request('/api/v1/auth/clerk/webhook', { method: 'POST', body, headers: { 'content-type': 'application/json', 'svix-id': id, 'svix-timestamp': at, 'svix-signature': `v1,${signature}` } });
}

describe('setup for a first web sign-in (audit H13)', () => {
  const exchange = async (id: string, client: 'web' | 'mobile' = 'web') => {
    const res = await call(clerkApi, '/auth/clerk/exchange', { body: { token: `${id}:${'t'.repeat(30)}`, client }, headers: { origin: ORIGIN } });
    return (await res.json()) as { user: { id: string }; needsSetup?: boolean };
  };

  it('is offered once to someone with nothing to work from, and only on the web', async () => {
    const id = `user_${address()}`;
    person(id, address());
    expect((await exchange(id, 'mobile')).needsSetup).toBeUndefined();
    expect((await exchange(id)).needsSetup).toBe(true);
    expect((await exchange(id)).needsSetup).toBeUndefined();
  });

  it('is not offered to someone with a resume or a role they want', async () => {
    const [role, resume] = [`user_${address()}`, `user_${address()}`];
    person(role, address());
    person(resume, address());
    const a = (await exchange(role, 'mobile')).user.id;
    const b = (await exchange(resume, 'mobile')).user.id;
    await h.db.withUser({ userId: a, role: 'user' }, (tx) => tx.updateTable('profiles').set({ preferences: JSON.stringify({ desiredRoles: ['Nurse'] }) }).where('user_id', '=', a).execute());
    await h.db.withUser({ userId: b, role: 'user' }, (tx) => tx.insertInto('resumes').values({ user_id: b, title: 'CV', doc_type: 'resume', source: 'uploaded' }).execute());
    expect((await exchange(role)).needsSetup).toBeUndefined();
    expect((await exchange(resume)).needsSetup).toBeUndefined();
  });
});

describe('the account on Clerk', () => {
  it('takes a changed email from the signed webhook, and refuses a forged one', async () => {
    const id = `user_${address()}`;
    person(id, address());
    await signIn(id);
    const next = address();
    move(id, next);
    expect((await webhook({ type: 'user.updated', object: 'event', data: { id } }, Buffer.from('someone else'))).status).toBe(400);
    expect(await emailOf(id)).not.toBe(next);
    expect((await webhook({ type: 'user.updated', object: 'event', data: { id } })).status).toBe(200);
    expect(await emailOf(id)).toBe(next);
    // One for an account we never made is accepted and changes nothing.
    expect((await webhook({ type: 'user.updated', object: 'event', data: { id: 'user_unknown' } })).status).toBe(200);
  });

  it('syncs on request and at sign-in, and never takes another account’s address', async () => {
    const [mine, theirs] = [`user_${address()}`, `user_${address()}`];
    const first = address();
    const taken = address();
    person(mine, first);
    person(theirs, taken);
    const headers = await signIn(mine);
    await signIn(theirs);
    const next = address();
    move(mine, next);
    const synced = await call(clerkApi, '/auth/clerk/sync', { method: 'POST', headers });
    expect(synced.status).toBe(200);
    expect(await synced.json()).toMatchObject({ user: { email: next } });
    move(mine, taken);
    expect((await call(clerkApi, '/auth/clerk/sync', { method: 'POST', headers })).status).toBe(409);
    await signIn(mine); // still lets them in
    expect(await emailOf(mine)).toBe(next);
    const last = address();
    move(mine, last);
    await signIn(mine);
    expect(await emailOf(mine)).toBe(last);
  });

  it('an unproved address never replaces a working one', async () => {
    const id = `user_${address()}`;
    const first = address();
    person(id, first);
    await resolveUser(h.db, { sub: id, pool: 'users', email: first, emailVerified: true, name: null, groups: [] });
    await resolveUser(h.db, { sub: id, pool: 'users', email: address(), emailVerified: false, name: null, groups: [] });
    expect(await emailOf(id)).toBe(first);
  });

  it('reads password and two-factor from Clerk, and still lists devices when Clerk is away', async () => {
    const id = `user_${address()}`;
    person(id, address());
    const headers = await signIn(id);
    const read = async () => (await call(clerkApi, '/me/security', { headers })).json();
    expect(await read()).toMatchObject({ hasPassword: true, twoFactorEnabled: true });
    down = true;
    const away = await read();
    down = false;
    expect(away).not.toHaveProperty('hasPassword');
    expect(away.sessions).toHaveLength(1);
  });

  it('tells a released app where to change them', async () => {
    const id = `user_${address()}`;
    person(id, address());
    const headers = await signIn(id);
    for (const [path, body] of [['/me/email', { email: address() }], ['/auth/password/change', { current: 'the old password', next: 'another long passphrase' }]] as const) {
      const res = await call(clerkApi, path, { body, headers });
      expect(res.status).toBe(409);
      expect((await res.json()).error.message).toContain('website');
    }
  });
});
