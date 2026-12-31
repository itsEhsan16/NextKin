import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { seedReference } from '../../src/seed/reference';
import { startHarness, type Harness } from './fixtures/authHarness';

/** The seed can't undo a price or a limit staff changed, nor rebuild accounts on a shared stack (toreview §322). */
let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h.close();
});

const free = () => h.db.withSystem('test: read a plan', (tx) => tx.selectFrom('plans').select('quotas').where('id', '=', 'free').executeTakeFirstOrThrow()).then((p) => p.quotas as Record<string, unknown>);
const setFree = (quotas: Record<string, unknown>) =>
  h.db.withUser({ userId: '00000000-0000-4000-8000-000000000001', role: 'admin' }, (tx) => tx.updateTable('plans').set({ quotas: JSON.stringify(quotas) }).where('id', '=', 'free').returning('id').executeTakeFirstOrThrow());

const without = (env: NodeJS.ProcessEnv) => Object.fromEntries(Object.entries(env).filter(([name]) => name !== 'SEED_ACCOUNTS'));

describe('the seed', () => {
  it('leaves a plan staff edited as they set it', async () => {
    const before = await free();
    try {
      await setFree({ ...before, jd_read_daily: 7 });
      await seedReference(h.db);
      expect((await free()).jd_read_daily).toBe(7);
    } finally {
      await setFree(before);
    }
  });

  it('refuses to rebuild accounts in a shared environment', () => {
    const run = spawnSync(process.execPath, ['--import', 'tsx', 'src/entrypoints/seed.ts'], { cwd: join(import.meta.dirname, '../..'), env: { ...without(process.env), APP_ENV: 'dev' }, encoding: 'utf8', timeout: 30_000 });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('seed: refused in dev');
  });
});
