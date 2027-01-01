import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createAiSettings } from '../../src/ai/routing';
import { createFlags } from '../../src/flags/flags';
import { exportAuditCsv, searchAudit, writeAudit } from '../../src/services/admin/audit';
import { readOperations, setAiEnabled, setAppVersions } from '../../src/services/admin/operations';
import type { Staff } from '../../src/services/admin/permissions';
import { purgeSecurityEvents } from '../../src/services/events';
import { ORIGIN, startHarness, type Harness } from './fixtures/authHarness';
import { makeStaff, staffLogin } from './fixtures/staffAccounts';

/**
 * Settings › Operations (audit M30) and the two record-keeping changes beside it: the emergency AI
 * switch, the supported app versions, an audit export with no cap, and the two-year life of security
 * events (L20).
 */
let h: Harness;
let staff: Staff;
let cookie: string;
const meta = { ip: '127.0.0.1', requestId: 'req-operations-test' };

beforeAll(async () => {
  h = await startHarness({});
  const member = await makeStaff(h, 'super_admin');
  staff = { identity: { userId: member.userId, role: 'admin' }, level: 'super_admin' };
  cookie = await staffLogin(h, member);
});
// Shared settings: every test leaves them as the seed has them.
afterEach(async () => {
  await setAiEnabled(h.db, staff, { enabled: true, reason: 'test clean-up' }, meta);
  for (const platform of ['ios', 'android'] as const) await setAppVersions(h.db, staff, { platform, minimum: '0.0.0', latest: '0.0.0' }, meta);
});
afterAll(async () => h.close());

const put = (path: string, body: unknown) =>
  h.app.request(`/api/v1/admin/operations/${path}`, { method: 'PUT', headers: { 'content-type': 'application/json', origin: ORIGIN, cookie }, body: JSON.stringify(body) });

describe('the emergency AI switch', () => {
  it('needs the confirmation, then records who, when and why', async () => {
    expect((await put('ai', { enabled: false, reason: 'provider incident' })).status).toBe(400);
    expect((await readOperations(h.db, staff)).ai.enabled).toBe(true);

    expect((await put('ai', { enabled: false, reason: 'provider incident', confirm: true })).status).toBe(200);
    expect((await readOperations(h.db, staff)).ai.enabled).toBe(false);
    expect(await createFlags(h.db).isEnabled('ai')).toBe(false);
    // What the gateway asks before every model call.
    expect(await createAiSettings(h.db).paused!()).toBe(true);
    const [row] = await searchAudit(h.db, staff, { action: 'platform.ai_off', actor: staff.identity.userId });
    expect(row).toMatchObject({ targetType: 'platform', targetId: 'ai', reason: 'provider incident' });
  });
});

describe('the supported app versions', () => {
  it('saves a platform’s pair, leaves the other alone, and the server serves them', async () => {
    expect((await put('app-versions', { platform: 'ios', minimum: '1.2.0', latest: '1.4.0', confirm: true })).status).toBe(200);
    const { versions } = await readOperations(h.db, staff);
    expect(versions.ios).toEqual({ minimum: '1.2.0', latest: '1.4.0' });
    expect(versions.android).toEqual({ minimum: null, latest: null });
    expect(await createFlags(h.db).minimumClientVersion('ios')).toBe('1.2.0');
  });

  it('refuses a minimum above the newest version, a bad number, and a missing confirmation', async () => {
    expect((await put('app-versions', { platform: 'ios', minimum: '2.0.0', latest: '1.4.0', confirm: true })).status).toBe(400);
    expect((await put('app-versions', { platform: 'ios', minimum: 'one', latest: '1.4.0', confirm: true })).status).toBe(400);
    expect((await put('app-versions', { platform: 'ios', minimum: '1.0.0', latest: '1.4.0' })).status).toBe(400);
    expect((await readOperations(h.db, staff)).versions.ios).toEqual({ minimum: null, latest: null });
  });
});

describe('the audit export', () => {
  it('streams every matching row, past one page', async () => {
    const action = `test.export.${randomUUID().slice(0, 8)}`;
    await h.db.withSystem('test: audit rows', async (tx) => {
      for (let i = 0; i < 7; i++) await writeAudit(tx, staff, { action, targetType: 'test', targetId: String(i) }, meta);
    });
    const csv = await new Response(await exportAuditCsv(h.db, staff, { action }, 3)).text();
    const lines = csv.trimEnd().split('\n');
    expect(lines).toHaveLength(8);
    expect(lines.filter((l) => l.startsWith('id,'))).toHaveLength(1);
    expect(new Set(lines.slice(1).map((l) => l.split(',')[0])).size).toBe(7);

    const res = await h.app.request(`/api/v1/admin/audit/export?action=${action}`, { headers: { cookie } });
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect((await res.text()).trimEnd().split('\n')).toHaveLength(8);
  });
});

describe('security events', () => {
  it('are deleted after two years, not before', async () => {
    const at = (months: number) => {
      const d = new Date();
      d.setMonth(d.getMonth() - months);
      return d;
    };
    await h.db.withUser(staff.identity, (tx) =>
      tx.insertInto('security_events').values([{ user_id: staff.identity.userId, kind: 'sign_in', created_at: at(25) }, { user_id: staff.identity.userId, kind: 'sign_in', created_at: at(23) }]).execute(),
    );
    expect(await purgeSecurityEvents(h.db)).toBeGreaterThanOrEqual(1);
    const left = await h.db.withSystem('test: read events', (tx) => tx.selectFrom('security_events').select('created_at').where('user_id', '=', staff.identity.userId).orderBy('created_at').execute());
    expect(left.some((r) => new Date(r.created_at) < at(24))).toBe(false);
    expect(left.some((r) => new Date(r.created_at) < at(22))).toBe(true);
  });
});
