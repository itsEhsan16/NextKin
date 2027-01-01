import { createHash } from 'node:crypto';

import type { Database } from '../db/database';
import type { Logger } from '../observability/logger';
import { createBoardsProvider } from './boards/provider';
import { createFixtureProvider } from './providers/fixture';
import { createRecordedProvider } from './providers/recorded';
import type { JobProvider, ProviderName } from './types';

/**
 * Which providers a search fans out to (ImBackendImplementationPlan P11-01; V2 §9.6). The adapter
 * (`JOBS_ADAPTER`) decides which providers can exist in this process; `job_provider_configs`
 * decides which are enabled, in what order and with what daily quota, so adding, reordering or
 * disabling a provider is a settings change. Read through the system role and cached for 30 s,
 * like the AI routing table. The version names the enabled set, and search results are cached
 * under it, so a provider switched off drops out of every result at once.
 */

export type JobsAdapter = 'fixture' | 'recorded' | 'providers';

export interface ProviderSetting {
  provider: ProviderName;
  priority: number;
  dailyCalls?: number;
}

export interface ActiveProviders {
  providers: { provider: JobProvider; setting: ProviderSetting }[];
  /** Changes whenever the enabled set, its order or a quota changes. */
  version: string;
}

export interface ProviderRegistry {
  active(): Promise<ActiveProviders>;
  /** Drops the cached settings (tests, and an admin save in P12). */
  refresh(): void;
}

/**
 * Providers with a settings row but no live adapter yet (X-12; audit A5). The portal does not list
 * them and the server refuses to switch one on or take its key. Remove one here when its adapter lands.
 */
export const UNCONNECTED_PROVIDERS: readonly string[] = ['adzuna', 'jsearch'];

/**
 * The providers each adapter can build. Real Adzuna and JSearch adapters arrive with X-12. `boards`
 * (toreview §288) reads our own store, so every adapter has it once a database is given; whether it
 * serves is `job_provider_configs`, like the rest.
 */
export function buildProviders(adapter: JobsAdapter, db?: Database): Partial<Record<ProviderName, JobProvider>> {
  const boards = db ? { boards: createBoardsProvider(db) } : {};
  if (adapter === 'fixture') return { fixture: createFixtureProvider(), ...boards };
  if (adapter === 'recorded') return { adzuna: createRecordedProvider('adzuna'), jsearch: createRecordedProvider('jsearch'), ...boards };
  return boards;
}

export function createProviderRegistry(deps: { db: Database; providers: Partial<Record<ProviderName, JobProvider>>; log: Logger; ttlMs?: number }): ProviderRegistry {
  const ttlMs = deps.ttlMs ?? 30_000;
  let cached: { at: number; value: ActiveProviders } | null = null;

  async function load(): Promise<ActiveProviders> {
    const rows = await deps.db.withSystem('jobs: read provider settings', (tx) =>
      tx.selectFrom('job_provider_configs').select(['provider', 'enabled', 'priority', 'limits']).where('enabled', '=', true).orderBy('priority').orderBy('provider').execute(),
    );
    const providers: ActiveProviders['providers'] = [];
    for (const row of rows) {
      const provider = deps.providers[row.provider as ProviderName];
      if (!provider) {
        deps.log.warn({ event: 'jobs.provider_unavailable', provider: row.provider }, 'an enabled job provider has no adapter in this process');
        continue;
      }
      const limits = (row.limits ?? {}) as { dailyCalls?: number };
      providers.push({ provider, setting: { provider: provider.name, priority: row.priority, ...(typeof limits.dailyCalls === 'number' ? { dailyCalls: limits.dailyCalls } : {}) } });
    }
    const version = createHash('sha256')
      .update(JSON.stringify(providers.map((p) => p.setting)))
      .digest('hex')
      .slice(0, 12);
    return { providers, version };
  }

  return {
    async active() {
      if (cached && Date.now() - cached.at < ttlMs) return cached.value;
      const value = await load();
      cached = { at: Date.now(), value };
      return value;
    },
    refresh() {
      cached = null;
    },
  };
}
