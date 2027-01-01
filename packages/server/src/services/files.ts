import type { CareerDocument, CareerDocumentFormat, CareerDocumentKind } from '@nextkin/shared/models/document';
import { sql, type Selectable } from 'kysely';

import type { Database, Identity, Tx } from '../db/database';
import type { Documents, Uploads } from '../db/types.generated';
import { errors } from '../http/errors';
import type { Logger } from '../observability/logger';
import { toGrayPng } from '../ocr/png';
import type { OcrPort } from '../ocr/tesseract';
import { enqueue } from '../outbox/outbox';
import { analyzeIsolated, type IsolationLimits } from '../parsing/pool';
import { UnreadableError } from '../parsing/types';
import { generationGroup } from '../queue/envelope';
import type { StoragePort } from '../storage/storage';

/**
 * The files a person keeps (audit H10, M1; toreview §324): the Documents library, and a file attached
 * to an assistant message, which is the same thing kept out of the library. The bytes go through
 * `uploads`, so nothing is read or handed back before its scan is clean. The text is read once, in
 * the worker, for the assistant; it is redacted each time it is given to a model.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** More files than anyone applies with; it keeps one account from filling the store. */
export const MAX_DOCUMENTS = 200;
const MAX_CONTENT = 40_000;
/** Fewer characters than this is a page with nothing to read on it, a photo or a stamp. */
const MIN_CHARS = 20;

export interface FileDeps {
  db: Database;
  storage: StoragePort;
}

type Row = Omit<Selectable<Documents>, 'content' | 'user_id' | 'upload_id'> & Pick<Selectable<Uploads>, 'file_name' | 'size_bytes' | 'sniffed_type' | 'scan_result'> & { upload_status: string };

const files = (tx: Tx) =>
  tx
    .selectFrom('documents as d')
    .innerJoin('uploads as u', 'u.id', 'd.upload_id')
    .select(['d.id', 'd.title', 'd.kind', 'd.in_library', 'd.read_status', 'd.created_at', 'd.updated_at', 'u.file_name', 'u.size_bytes', 'u.sniffed_type', 'u.scan_result', 'u.status as upload_status']);

const FORMAT: Record<string, CareerDocumentFormat> = { pdf: 'pdf', docx: 'docx', png: 'png', jpeg: 'jpg', jpg: 'jpg', txt: 'txt' };
const formatOf = (row: Row): CareerDocumentFormat => FORMAT[row.sniffed_type ?? ''] ?? FORMAT[row.file_name.toLowerCase().split('.').pop() ?? ''] ?? 'pdf';

function toDocument(row: Row): CareerDocument {
  const refused = ['infected', 'failed', 'deleted'].includes(row.upload_status);
  const checking = !refused && (row.upload_status !== 'clean' || row.read_status === 'waiting');
  return {
    id: row.id,
    title: row.title,
    kind: row.kind as CareerDocumentKind,
    format: formatOf(row),
    sizeBytes: Number(row.size_bytes ?? 0),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    status: refused ? 'failed' : checking ? 'checking' : 'ready',
    ...(refused ? { error: (row.scan_result as { message?: string } | null)?.message ?? 'We could not use this file. Try uploading it again.' } : {}),
    readable: row.read_status === 'ready',
  };
}

async function own(tx: Tx, id: string): Promise<Row> {
  const row = UUID.test(id) ? await files(tx).where('d.id', '=', id).executeTakeFirst() : undefined;
  if (!row) throw errors.notFound('document');
  return row;
}

export async function listDocuments(db: Database, identity: Identity): Promise<CareerDocument[]> {
  return db.withUser(identity, async (tx) => (await files(tx).where('d.in_library', '=', true).orderBy('d.updated_at', 'desc').orderBy('d.id').limit(MAX_DOCUMENTS).execute()).map(toDocument));
}

export async function getDocument(db: Database, identity: Identity, id: string): Promise<CareerDocument> {
  return db.withUser(identity, async (tx) => toDocument(await own(tx, id)));
}

/** Files an upload under a name. Asking twice for one upload answers with the same document. */
export async function addDocument(db: Database, identity: Identity, input: { uploadId: string; title?: string; kind?: CareerDocumentKind; inLibrary?: boolean }, correlationId: string | null): Promise<CareerDocument> {
  return db.withUser(identity, async (tx) => {
    // Locked: a scan finishing now writes its verdict after this, and then finds the row waiting.
    const upload = UUID.test(input.uploadId) ? await tx.selectFrom('uploads').select(['id', 'purpose', 'status', 'file_name']).where('id', '=', input.uploadId).forUpdate().executeTakeFirst() : undefined;
    if (!upload || upload.purpose !== 'document') throw errors.notFound('upload');
    if (upload.status === 'pending') throw errors.conflict('The file has not arrived yet. Upload it, then add it.');
    const existing = await tx.selectFrom('documents').select('id').where('upload_id', '=', upload.id).executeTakeFirst();
    if (existing) return toDocument(await own(tx, existing.id));
    const { n } = await tx.selectFrom('documents').select(({ fn }) => fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
    if (Number(n) >= MAX_DOCUMENTS) throw errors.conflict(`You can keep up to ${MAX_DOCUMENTS} files. Delete one to add another.`);
    const title = (input.title ?? upload.file_name.replace(/\.[^.]+$/, '')).trim().slice(0, 200) || 'Document';
    const { id } = await tx
      .insertInto('documents')
      .values({ user_id: identity.userId, upload_id: upload.id, title, kind: input.kind ?? 'other', in_library: input.inLibrary ?? true })
      .returning('id')
      .executeTakeFirstOrThrow();
    if (upload.status === 'clean') await requestRead(tx, identity.userId, id, correlationId);
    return toDocument(await own(tx, id));
  });
}

export async function editDocument(db: Database, identity: Identity, id: string, patch: { title?: string; kind?: CareerDocumentKind }): Promise<CareerDocument> {
  return db.withUser(identity, async (tx) => {
    await own(tx, id);
    if (Object.keys(patch).length) await tx.updateTable('documents').set(patch).where('id', '=', id).execute();
    return toDocument(await own(tx, id));
  });
}

/** The file goes first: if storage is down the document stays, so nothing is kept unseen. */
export async function removeDocument(deps: FileDeps, identity: Identity, id: string): Promise<void> {
  const file = await deps.db.withUser(identity, async (tx) => {
    await own(tx, id);
    return tx.selectFrom('documents as d').innerJoin('uploads as u', 'u.id', 'd.upload_id').select(['u.id', 'u.bucket', 'u.object_key']).where('d.id', '=', id).executeTakeFirstOrThrow();
  });
  await deps.storage.remove(file.bucket, file.object_key);
  await deps.db.withUser(identity, async (tx) => {
    await tx.deleteFrom('documents').where('id', '=', id).execute();
    await tx.updateTable('uploads').set({ status: 'deleted' }).where('id', '=', file.id).execute();
  });
}

/** A link to the file itself, for 15 minutes; only once its scan is clean. */
export async function documentFile(deps: FileDeps, identity: Identity, id: string, download: boolean): Promise<string> {
  const file = await deps.db.withUser(identity, async (tx) => {
    const row = await own(tx, id);
    const upload = await tx.selectFrom('documents as d').innerJoin('uploads as u', 'u.id', 'd.upload_id').select(['u.bucket', 'u.object_key', 'u.status']).where('d.id', '=', id).executeTakeFirstOrThrow();
    return { ...upload, name: `${row.title}.${formatOf(row)}` };
  });
  if (file.status !== 'clean') throw errors.conflict('This file is not available.');
  return deps.storage.presignGet(file.bucket, file.object_key, download ? { downloadName: file.name } : {});
}

const requestRead = (tx: Tx, userId: string, documentId: string, correlationId: string | null) =>
  enqueue(tx, { queue: 'generation-standard', groupId: generationGroup(userId, documentId), type: 'document.read', payload: { documentId, userId }, correlationId });

/** After a clean scan, in its transaction: the document waiting on this upload is read. */
export async function releaseDocument(tx: Tx, userId: string, uploadId: string): Promise<void> {
  const waiting = await tx.selectFrom('documents').select('id').where('upload_id', '=', uploadId).where('read_status', '=', 'waiting').executeTakeFirst();
  if (waiting) await requestRead(tx, userId, waiting.id, null);
}

export interface ReadDeps extends FileDeps {
  ocr: () => Promise<OcrPort>;
  log: Logger;
  maxBytes: number;
  limits?: Partial<IsolationLimits>;
}

/** Reads a file's own text (worker, as its owner). A photo or an empty page is simply `no_text`. */
export async function readDocument(deps: ReadDeps, message: { documentId: string; userId: string }, lastAttempt: boolean): Promise<string> {
  const identity: Identity = { userId: message.userId, role: 'user' };
  const found = await deps.db.withUser(identity, (tx) =>
    tx.selectFrom('documents as d').innerJoin('uploads as u', 'u.id', 'd.upload_id').select(['d.read_status', 'u.bucket', 'u.object_key', 'u.status']).where('d.id', '=', message.documentId).executeTakeFirst(),
  );
  if (!found || found.read_status !== 'waiting' || found.status !== 'clean') return 'skipped';
  let status: 'ready' | 'no_text' | 'failed';
  let content: string | null = null;
  try {
    const analysis = await analyzeIsolated(await deps.storage.read(found.bucket, found.object_key, deps.maxBytes), { limits: deps.limits });
    const pages = [analysis.text];
    if (analysis.images.length) {
      const ocr = await deps.ocr();
      for (const image of analysis.images) pages.push((await ocr.recognise(toGrayPng(image))).text);
    }
    const text = pages.filter(Boolean).join('\n\n').replace(/\u0000/g, '').trim();
    status = text.replace(/\s+/g, '').length < MIN_CHARS ? 'no_text' : 'ready';
    if (status === 'ready') content = text.slice(0, MAX_CONTENT);
  } catch (error) {
    if (!(error instanceof UnreadableError) && !lastAttempt) throw error;
    status = error instanceof UnreadableError && error.code === 'no_text' ? 'no_text' : 'failed';
  }
  await deps.db.withUser(identity, (tx) => tx.updateTable('documents').set({ read_status: status, content }).where('id', '=', message.documentId).where('read_status', '=', 'waiting').execute());
  return status;
}

/**
 * Hourly: a file no message mentions any more (its chat was cleared) goes, and a reading that never
 * came back stops waiting, so its document opens without it.
 */
export async function sweepDocuments(deps: FileDeps): Promise<number> {
  const loose = await deps.db.withSystem('documents: find assistant files whose chat is gone', (tx) =>
    tx
      .selectFrom('documents as d')
      .select(['d.id', 'd.user_id'])
      .where('d.in_library', '=', false)
      .where('d.created_at', '<', sql<Date>`now() - interval '1 day'`)
      .where(({ not, exists, selectFrom }) =>
        not(exists(selectFrom('chat_messages as m').select('m.id').whereRef('m.user_id', '=', 'd.user_id').where(sql<boolean>`m.attachments @> jsonb_build_array(jsonb_build_object('kind', 'file', 'id', d.id::text))`))),
      )
      .limit(200)
      .execute(),
  );
  for (const row of loose) await removeDocument(deps, { userId: row.user_id, role: 'user' }, row.id).catch(() => undefined);
  await deps.db.withSystem('documents: give up on readings that never came back', (tx) =>
    tx.updateTable('documents').set({ read_status: 'failed' }).where('read_status', '=', 'waiting').where('created_at', '<', sql<Date>`now() - interval '1 hour'`).execute(),
  );
  return loose.length;
}
