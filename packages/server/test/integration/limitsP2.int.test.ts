import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getSubscription } from '../../src/services/billing';
import { expireEndedGrants, planOf } from '../../src/services/plan';
import { chargeDaily, tryChargeDaily } from '../../src/services/quotas';
import { mobileLogin, registered, startHarness, type Harness } from './fixtures/authHarness';

/**
 * Phase 2 of the audit plan (toreview §322): a free grant that has ended stops granting Pro while a
 * late paid subscription keeps it, and the daily limits on AI readings and rewrites.
 */
let h: Harness;
beforeAll(async () => {
  h = await startHarness({});
});
afterAll(async () => {
  await h.close();
});

async function person() {
  const email = await registered(h);
  const { accessToken } = await mobileLogin(h, email);
  const { id } = await h.db.withSystem('test: find the user', (tx) => tx.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow());
  const headers = { authorization: `Bearer ${accessToken}`, 'x-nextkin-client': 'mobile', 'content-type': 'application/json' };
  const post = (path: string, body: unknown) => h.app.request(`/api/v1${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  return { id, identity: { userId: id, role: 'user' as const }, post };
}

const subscribe = (userId: string, row: { status: 'trialing' | 'active'; gateway: string | null; ends: string }) =>
  h.db.withUser({ userId, role: 'user' }, async (tx) => {
    const account = await tx.insertInto('billing_accounts').values({ owner_user_id: userId }).returning('id').executeTakeFirstOrThrow();
    await tx
      .insertInto('subscriptions')
      .values({ user_id: userId, billing_account_id: account.id, plan_id: 'pro_monthly', status: row.status, gateway_subscription_id: row.gateway, current_period_end: sql`now() + ${row.ends}::interval` })
      .execute();
  });

const tierOf = (user: { id: string; identity: { userId: string; role: 'user' } }) => h.db.withUser(user.identity, (tx) => planOf(tx, user.id)).then((p) => p.tier);

describe('a free grant', () => {
  it('grants Pro until its end date, then Free, and checkout opens again', async () => {
    const running = await person();
    await subscribe(running.id, { status: 'trialing', gateway: null, ends: '5 days' });
    expect(await tierOf(running)).toBe('pro');

    const ended = await person();
    await subscribe(ended.id, { status: 'trialing', gateway: null, ends: '-1 day' });
    expect(await tierOf(ended)).toBe('free');
    expect(await getSubscription(h.db, ended.identity)).toMatchObject({ plan: 'free', status: 'active' });
    expect((await ended.post('/billing/checkout', { planId: 'pro_monthly', country: 'US' })).status).toBe(200);

    expect(await expireEndedGrants(h.db)).toBeGreaterThanOrEqual(1);
    const row = await h.db.withUser(ended.identity, (tx) => tx.selectFrom('subscriptions').select('status').executeTakeFirstOrThrow());
    expect(row.status).toBe('expired');
    expect(await tierOf(running)).toBe('pro');
  });

  it('leaves a paid subscription on Pro when its renewal event is late', async () => {
    const payer = await person();
    await subscribe(payer.id, { status: 'active', gateway: `sub_${payer.id}`, ends: '-2 days' });
    await expireEndedGrants(h.db);
    expect(await tierOf(payer)).toBe('pro');
  });
});

describe('daily AI limits', () => {
  it('counts to the plan’s limit, then refuses with when it resets', async () => {
    const user = await person();
    const charge = () => h.db.withUser(user.identity, (tx) => chargeDaily(tx, user.id, 'resume_read'));
    for (let i = 0; i < 10; i += 1) await charge();
    await expect(charge()).rejects.toMatchObject({ code: 'RATE_LIMITED', message: expect.stringContaining('today’s 10 resume readings'), details: { limit: 10, resetsAt: expect.any(String) } });
    // Each meter is its own, and the month's usage does not see them.
    expect(await h.db.withUser(user.identity, (tx) => tryChargeDaily(tx, user.id, 'jd_read'))).toBe(true);
    expect((await getSubscription(h.db, user.identity)).usage.generationsUsed).toBe(0);
  });

  it('answers 429 with Retry-After for a pasted job past the limit, and does not count a failed start', async () => {
    const user = await person();
    await h.db.withUser(user.identity, (tx) => tx.insertInto('usage_counters').values({ user_id: user.id, metric: 'jd_read', period_start: sql`(now() at time zone 'utc')::date`, period_end: sql`((now() at time zone 'utc')::date + 1)`, used: 20 }).execute());
    const res = await user.post('/jd', { source: 'paste', text: 'Senior engineer. '.repeat(40) });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    const { used } = await h.db.withUser(user.identity, (tx) => tx.selectFrom('usage_counters').select('used').where('metric', '=', 'jd_read').executeTakeFirstOrThrow());
    expect(used).toBe(20);
  });
});
