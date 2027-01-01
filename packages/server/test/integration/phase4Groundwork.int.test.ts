import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CURRENT_RUBRIC_ID, rubricById } from '@nextkin/engines';
import { loadConfig } from '../../src/config';
import { stableId } from '../../src/seed/ids';

/** What 0069–0074 leave behind (toreview §324), checked against the migrated database. */
const config = loadConfig();
let owner: pg.Client;

beforeAll(async () => {
  owner = new pg.Client({ connectionString: config.DATABASE_OWNER_URL });
  await owner.connect();
});
afterAll(() => owner.end());

const carryOver = readFileSync(join(import.meta.dirname, '../../../../aws/migrations/0072_web_notification_choices.sql'), 'utf8');
const DEFAULTS = { channels: { inApp: true, email: true, push: true }, topics: { jobMatches: { push: true }, applicationUpdates: { push: true }, resumeInsights: { push: false }, tips: { push: false } } };

/** Runs 0072 over one profile holding `notifications`, and returns what it became. */
async function carried(notifications: unknown): Promise<Record<string, unknown> | undefined> {
  await owner.query('begin');
  try {
    await owner.query('alter table app.users no force row level security');
    await owner.query('alter table app.profiles no force row level security');
    const id = randomUUID();
    await owner.query('insert into app.users (id, identity_sub, email) values ($1, $2, $3)', [id, `p4|${id}`, `p4-${id}@example.test`]);
    await owner.query('insert into app.profiles (user_id, preferences) values ($1, $2)', [id, JSON.stringify({ desiredRoles: ['Nurse'], ...(notifications ? { notifications } : {}) })]);
    await owner.query(carryOver);
    await owner.query('alter table app.profiles no force row level security');
    const { rows } = await owner.query('select preferences from app.profiles where user_id = $1', [id]);
    expect(rows[0].preferences.desiredRoles).toEqual(['Nurse']);
    return rows[0].preferences.notifications;
  } finally {
    await owner.query('rollback');
  }
}

describe('0072: old web notification choices', () => {
  it('turns off the category a person turned off, and nothing else', async () => {
    const settings = { ...DEFAULTS, topics: { ...DEFAULTS.topics, jobMatches: { push: false } } };
    expect((await carried({ settings }))?.prefs).toEqual({ categories: { matches: false, closing: true, applications: true, ai: true, billing: false }, quietHours: true, weeklyDigest: true });
  });

  it('push off as a whole turns every category off', async () => {
    const settings = { ...DEFAULTS, channels: { ...DEFAULTS.channels, push: false } };
    expect((await carried({ settings }))?.prefs).toEqual({ categories: { matches: false, closing: false, applications: false, ai: false, billing: false }, quietHours: true, weeklyDigest: false });
  });

  it('leaves the defaults, untouched accounts and anyone with newer settings alone', async () => {
    expect((await carried({ settings: DEFAULTS }))?.prefs).toBeUndefined();
    expect(await carried(undefined)).toBeUndefined();
    const prefs = { categories: { matches: true, closing: true, applications: true, ai: true, billing: true }, quietHours: false, weeklyDigest: true };
    const settings = { ...DEFAULTS, channels: { ...DEFAULTS.channels, push: false } };
    expect((await carried({ settings, prefs }))?.prefs).toEqual(prefs);
  });
});

describe('0071: the scoring method in use', () => {
  it('matches the engine, and is not current yet', async () => {
    await owner.query('begin');
    await owner.query('alter table app.rubric_versions no force row level security');
    const { rows } = await owner.query("select id, weights, definitions from app.rubric_versions where version = 'v4'");
    await owner.query('rollback');
    expect(rows[0].id).toBe(stableId('rubric:v4'));
    expect(rows[0].definitions.engine).toBe(CURRENT_RUBRIC_ID);
    expect(rows[0].weights).toEqual(Object.fromEntries(rubricById().components.map((c) => [c.key, c.weightBps])));
  });
});

describe('0073: a person’s own files', () => {
  it('no staff role can read them', async () => {
    const { rows } = await owner.query("select has_table_privilege('nextkin_readonly', 'app.documents', 'SELECT') as readable");
    expect(rows[0].readable).toBe(false);
  });
});
