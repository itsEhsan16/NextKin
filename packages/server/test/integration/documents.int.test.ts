import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { groundedModel } from '../../evals/referenceModel';
import { createAiGateway } from '../../src/ai/gateway';
import { createFakeProvider, type FakeScript } from '../../src/ai/providers/fake';
import { createAiSettings } from '../../src/ai/routing';
import { createDbTrace } from '../../src/ai/trace';
import { createModelBrain, dbPrompts } from '../../src/assistant/brain';
import { loadConfig } from '../../src/config';
import { createDatabase, type Database } from '../../src/db/database';
import type { ScanPort } from '../../src/scan/scan';
import * as assistant from '../../src/services/assistant';
import * as files from '../../src/services/files';
import { scanUpload } from '../../src/services/uploads';
import type { StoragePort } from '../../src/storage/storage';
import { makeDocx } from '../fixtures/makeDocx';
import { createUser, deleteUsers, log } from './fixtures/pipeline';

/**
 * Files a person brings (audit H10, M1): kept as an upload that is scanned, then read once; only the
 * owner sees them; and the assistant answers from what they say, now and in the follow-up, with the
 * person's name and contact details taken out.
 */
const config = loadConfig();
let db: Database;
const users: string[] = [];
const removed: string[] = [];
const bytes = makeDocx([[{ text: 'Reference for Zelda Quillfeather, zelda@example.com' }], [{ text: 'She led the harbour crane safety programme for four years.' }]]);
const storage = { read: async () => bytes, remove: async (_b: string, key: string) => void removed.push(key), presignGet: async (_b: string, key: string, o?: { downloadName?: string }) => `https://files.test/${key}?${o?.downloadName ?? ''}` } as unknown as StoragePort;
const scanner = (verdict: 'clean' | 'infected') => ({ scan: async () => ({ verdict, signature: 'x' }) }) as unknown as ScanPort;
const me = (userId: string) => ({ userId, role: 'user' as const });

async function upload(userId: string, purpose = 'document'): Promise<string> {
  const row = await db.withUser(me(userId), (tx) =>
    tx.insertInto('uploads').values({ user_id: userId, purpose, bucket: 'test', object_key: `users/${userId}/${randomUUID()}`, file_name: 'Reference letter.docx', declared_type: 'application/x', status: 'scanning', size_bytes: 2048 }).returning('id').executeTakeFirstOrThrow(),
  );
  return row.id;
}
const scan = (userId: string, uploadId: string) => scanUpload({ db, storage, bucket: 'test', limits: { documentBytes: 1e7, avatarBytes: 1e6 }, scanner: scanner('clean') }, { uploadId, userId }, true);
const read = (userId: string, documentId: string) => files.readDocument({ db, storage, ocr: async () => Promise.reject(new Error('not needed')), log, maxBytes: 1e7 }, { documentId, userId }, true);
const readsAsked = (documentId: string) =>
  db.withSystem('test: outbox rows for a document', async (tx) => (await tx.selectFrom('outbox').select('payload').orderBy('id', 'desc').limit(300).execute()).filter((m) => JSON.stringify(m.payload).includes(documentId)).length);

beforeAll(() => {
  db = createDatabase({ appUrl: config.DATABASE_URL, maintenanceUrl: config.DATABASE_MAINTENANCE_URL, poolMax: 6 });
});
afterAll(async () => {
  await deleteUsers(db, users);
  await db.destroy();
});

describe('documents', () => {
  it('waits for the scan, is read once, and can be renamed, opened and deleted', async () => {
    const userId = await createUser(db, users);
    const uploadId = await upload(userId);
    const added = await files.addDocument(db, me(userId), { uploadId, kind: 'certificate' }, null);
    expect(added).toMatchObject({ title: 'Reference letter', kind: 'certificate', format: 'docx', sizeBytes: 2048, status: 'checking' });
    expect((await files.addDocument(db, me(userId), { uploadId }, null)).id).toBe(added.id);
    expect(await readsAsked(added.id)).toBe(0);
    await expect(files.documentFile({ db, storage }, me(userId), added.id, false)).rejects.toMatchObject({ code: 'CONFLICT' });

    await scan(userId, uploadId);
    expect(await readsAsked(added.id)).toBe(1);
    expect(await read(userId, added.id)).toBe('ready');
    expect(await read(userId, added.id)).toBe('skipped');
    expect(await files.listDocuments(db, me(userId))).toMatchObject([{ id: added.id, status: 'ready', readable: true }]);

    expect(await files.editDocument(db, me(userId), added.id, { title: 'Crane reference' })).toMatchObject({ title: 'Crane reference', kind: 'certificate' });
    expect(await files.documentFile({ db, storage }, me(userId), added.id, true)).toContain('Crane reference.docx');
    await files.removeDocument({ db, storage }, me(userId), added.id);
    expect(await files.listDocuments(db, me(userId))).toEqual([]);
    expect(removed).toHaveLength(1);
  });

  it('added after its scan finished is read straight away; a refused file says why', async () => {
    const userId = await createUser(db, users);
    const clean = await upload(userId);
    await scan(userId, clean);
    const added = await files.addDocument(db, me(userId), { uploadId: clean }, null);
    expect(await readsAsked(added.id)).toBe(1);

    const bad = await upload(userId);
    const refused = await files.addDocument(db, me(userId), { uploadId: bad }, null);
    await db.withUser(me(userId), (tx) => tx.updateTable('uploads').set({ status: 'infected', scan_result: JSON.stringify({ message: 'This file looks unsafe.' }) }).where('id', '=', bad).execute());
    expect(await files.getDocument(db, me(userId), refused.id)).toMatchObject({ status: 'failed', error: 'This file looks unsafe.' });
  });

  it('belongs to its owner only, and only a document upload can become one', async () => {
    const [a, b] = [await createUser(db, users), await createUser(db, users)];
    const uploadId = await upload(a);
    const mine = await files.addDocument(db, me(a), { uploadId }, null);
    await expect(files.getDocument(db, me(b), mine.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(files.removeDocument({ db, storage }, me(b), mine.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(files.addDocument(db, me(b), { uploadId }, null)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(files.addDocument(db, me(a), { uploadId: await upload(a, 'resume') }, null)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('attached to an assistant message', () => {
  const script: FakeScript = (request) =>
    request.output?.name === 'assistant_scope' ? { data: { inScope: true, topic: 'job_search' }, stopReason: 'tool_use', text: '' } : request.output ? groundedModel(request, 0) : { text: 'It reads well.', stopReason: 'end_turn' };
  const settle = async (d: { pending: Set<Promise<void>> }) => {
    while (d.pending.size) await Promise.allSettled([...d.pending]);
  };

  it('its words reach the reply, also for the follow-up, never with the name or address', async () => {
    const userId = await createUser(db, users);
    await db.withUser(me(userId), (tx) => tx.updateTable('users').set({ first_name: 'Zelda', last_name: 'Quillfeather' }).where('id', '=', userId).execute());
    const uploadId = await upload(userId);
    const file = await files.addDocument(db, me(userId), { uploadId, inLibrary: false }, null);
    await scan(userId, uploadId);
    await read(userId, file.id);
    expect(await files.listDocuments(db, me(userId))).toEqual([]);

    const provider = createFakeProvider({ script });
    const gateway = createAiGateway({ settings: createAiSettings(db, 0), providers: { resolve: (f) => (f === 'claude' ? provider : null), isDeveloperKey: () => false }, trace: createDbTrace(db, log), log, developer: 'test', dailyCapUsd: 0, retryDelayMs: () => 0 });
    const d = { db, brain: createModelBrain(gateway, dbPrompts(db)), log, pending: new Set<Promise<void>>() };
    const attachment = { kind: 'file' as const, id: file.id, title: 'x', detail: 'y' };
    await assistant.sendMessage(d, me(userId), { text: 'Is this reference good for a job application?', attachments: [attachment] });
    await settle(d);
    await assistant.sendMessage(d, me(userId), { text: 'Which line of it should I quote in my cover letter?' });
    await settle(d);

    const replies = provider.calls.filter((c) => !c.output).map((c) => String(c.messages[0]!.content));
    expect(replies).toHaveLength(2);
    for (const asked of replies) {
      expect(asked).toContain('harbour crane safety programme');
      expect(asked).not.toMatch(/Zelda|Quillfeather|zelda@example/);
    }
  });

  it("someone else's file, or one that is gone, is said to be unreadable, not read", async () => {
    const [owner, other] = [await createUser(db, users), await createUser(db, users)];
    const uploadId = await upload(owner);
    const file = await files.addDocument(db, me(owner), { uploadId }, null);
    await scan(owner, uploadId);
    await read(owner, file.id);
    const provider = createFakeProvider({ script });
    const gateway = createAiGateway({ settings: createAiSettings(db, 0), providers: { resolve: (f) => (f === 'claude' ? provider : null), isDeveloperKey: () => false }, trace: createDbTrace(db, log), log, developer: 'test', dailyCapUsd: 0, retryDelayMs: () => 0 });
    const d = { db, brain: createModelBrain(gateway, dbPrompts(db)), log, pending: new Set<Promise<void>>() };
    await assistant.sendMessage(d, me(other), { text: 'What does my reference say?', attachments: [{ kind: 'file', id: file.id, title: 'x', detail: 'y' }, { kind: 'job', id: randomUUID(), title: 'x', detail: 'y' }] });
    await settle(d);
    const asked = String(provider.calls.find((c) => !c.output)!.messages[0]!.content);
    expect(asked).not.toContain('harbour crane');
    expect(asked.match(/could not be read/g)).toHaveLength(2);
  });

  it('goes once no message mentions it', async () => {
    const userId = await createUser(db, users);
    const age = (id: string) => db.withSystem('test: age a document', (tx) => tx.updateTable('documents').set({ created_at: new Date(Date.now() - 3 * 86_400_000) }).where('id', '=', id).execute());
    const [kept, loose, library] = await Promise.all([false, false, true].map(async (inLibrary) => (await files.addDocument(db, me(userId), { uploadId: await upload(userId), inLibrary }, null)).id));
    for (const id of [kept!, loose!, library!]) await age(id);
    await db.withUser(me(userId), async (tx) => {
      const session = await tx.insertInto('chat_sessions').values({ user_id: userId, is_current: true }).returning('id').executeTakeFirstOrThrow();
      await tx.insertInto('chat_messages').values({ session_id: session.id, user_id: userId, role: 'user', content: 'x', status: 'complete', attachments: JSON.stringify([{ kind: 'file', id: kept, title: 'a', detail: 'b' }]) }).execute();
    });
    await files.sweepDocuments({ db, storage });
    const left = await db.withUser(me(userId), (tx) => tx.selectFrom('documents').select(['id', 'read_status']).execute());
    expect(left.map((r) => r.id).sort()).toEqual([kept, library].sort());
    expect(left.every((r) => r.read_status === 'failed')).toBe(true);
  });
});
