import { sql } from 'kysely';

import type { Database, Tx } from '../../db/database';
import { AI_ENABLED_KEY, compareVersions } from '../../flags/flags';
import { errors } from '../../http/errors';
import { writeAudit, type RequestMeta } from './audit';
import { dbRole, type Staff } from './permissions';

/**
 * The platform switches a Super Admin holds (audit M30): turning AI off in an emergency, and which
 * app versions the server still serves. Both live in `app_settings`, which every process reads within
 * half a minute, so neither needs a deployment. Each change is audited, and the route asks for a
 * recent authenticator code and an explicit confirmation first.
 */

export const PLATFORMS = ['ios', 'android'] as const;
export type Platform = (typeof PLATFORMS)[number];
const MINIMUM = 'clients.minimum_version';
const LATEST = 'clients.latest_version';
/** The seeded "nothing set" value: no version is below it. */
const UNSET = '0.0.0';

const staffDb = (staff: Staff) => ({ userId: staff.identity.userId, role: dbRole(staff) }) as const;
type Versions = Record<string, string>;
const versionsOf = (value: unknown): Versions => (value && typeof value === 'object' ? (value as Versions) : {});

export interface Operations {
  ai: { enabled: boolean; changedAt: string | null };
  versions: Record<Platform, { minimum: string | null; latest: string | null }>;
  /** Every version of the published documents, newest first. They are published by a release. */
  legal: { key: 'terms' | 'privacy' | 'faq'; version: number; publishedAt: string | null }[];
}

export async function readOperations(db: Database, staff: Staff): Promise<Operations> {
  return db.withUser(staffDb(staff), async (tx) => {
    const rows = await tx.selectFrom('app_settings').select(['key', 'value', 'updated_at']).where('key', 'in', [AI_ENABLED_KEY, MINIMUM, LATEST]).execute();
    const row = (key: string) => rows.find((r) => r.key === key);
    const minimum = versionsOf(row(MINIMUM)?.value);
    const latest = versionsOf(row(LATEST)?.value);
    const shown = (v: string | undefined) => (v && v !== UNSET ? v : null);
    const legal = await tx.selectFrom('content_documents').select(['key', 'version', 'published_at']).orderBy('key').orderBy('version', 'desc').execute();
    const ai = row(AI_ENABLED_KEY);
    return {
      ai: { enabled: ai?.value !== false, changedAt: ai ? new Date(ai.updated_at).toISOString() : null },
      versions: { ios: { minimum: shown(minimum.ios), latest: shown(latest.ios) }, android: { minimum: shown(minimum.android), latest: shown(latest.android) } },
      legal: legal.map((d) => ({ key: d.key as Operations['legal'][number]['key'], version: d.version, publishedAt: d.published_at ? new Date(d.published_at).toISOString() : null })),
    };
  });
}

async function put(tx: Tx, staff: Staff, key: string, value: unknown): Promise<void> {
  const json = JSON.stringify(value);
  await tx
    .insertInto('app_settings')
    .values({ key, value: json, updated_by: staff.identity.userId })
    .onConflict((oc) => oc.column('key').doUpdateSet({ value: json, updated_by: staff.identity.userId, updated_at: sql`now()` }))
    .execute();
}

/** Turns every model call off, or back on. The gateway refuses each call while it is off (`ai/gateway.ts`). */
export async function setAiEnabled(db: Database, staff: Staff, input: { enabled: boolean; reason: string }, meta: RequestMeta): Promise<Operations> {
  await db.withUser(staffDb(staff), async (tx) => {
    const before = await tx.selectFrom('app_settings').select('value').where('key', '=', AI_ENABLED_KEY).forUpdate().executeTakeFirst();
    const was = before?.value !== false;
    if (was === input.enabled) return; // pressed twice, or a colleague got there first
    await put(tx, staff, AI_ENABLED_KEY, input.enabled);
    await writeAudit(tx, staff, { action: input.enabled ? 'platform.ai_on' : 'platform.ai_off', targetType: 'platform', targetId: 'ai', before: { enabled: was }, after: { enabled: input.enabled }, reason: input.reason }, meta);
  });
  return readOperations(db, staff);
}

/**
 * Which versions of the app the server serves. Below the minimum a phone shows only "Update" and every
 * request answers 426, so a minimum above the newest store version is refused: it would lock everyone
 * out with nothing to update to.
 */
export async function setAppVersions(db: Database, staff: Staff, input: { platform: Platform; minimum: string; latest: string }, meta: RequestMeta): Promise<Operations> {
  if (compareVersions(input.minimum, input.latest) > 0) {
    throw errors.validation({ minimum: 'above latest' }, 'The oldest version can’t be newer than the one in the store: everyone would be locked out with nothing to update to.');
  }
  await db.withUser(staffDb(staff), async (tx) => {
    const rows = await tx.selectFrom('app_settings').select(['key', 'value']).where('key', 'in', [MINIMUM, LATEST]).orderBy('key').forUpdate().execute();
    const minimum = versionsOf(rows.find((r) => r.key === MINIMUM)?.value);
    const latest = versionsOf(rows.find((r) => r.key === LATEST)?.value);
    const before = { minimum: minimum[input.platform] ?? null, latest: latest[input.platform] ?? null };
    if (before.minimum === input.minimum && before.latest === input.latest) return;
    await put(tx, staff, MINIMUM, { ...minimum, [input.platform]: input.minimum });
    await put(tx, staff, LATEST, { ...latest, [input.platform]: input.latest });
    await writeAudit(tx, staff, { action: 'platform.app_versions', targetType: 'platform', targetId: input.platform, before, after: { minimum: input.minimum, latest: input.latest } }, meta);
  });
  return readOperations(db, staff);
}
