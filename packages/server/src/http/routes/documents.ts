import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { addDocumentSchema, careerDocumentListSchema, careerDocumentSchema, documentFileSchema, editDocumentSchema } from '@nextkin/shared/schemas/documents';

import * as files from '../../services/files';
import type { ApiEnv } from '../env';
import { requireAuth } from '../middleware/guards';
import { checked } from '../respond';
import { authErrors, commonErrors, notFoundError } from './common';

/** `/api/v1/documents`: the files a person keeps (audit M1). Each one is an upload, scanned first. */

const ok = <S extends z.ZodType>(description: string, schema: S) => ({ description, content: { 'application/json': { schema } } });
const json = <S extends z.ZodType>(schema: S) => ({ required: true, content: { 'application/json': { schema } } });
const idParam = z.object({ id: z.string().max(100) });
const errs = { ...authErrors, ...notFoundError, ...commonErrors };
const conflict = { 409: { description: 'The file has not arrived, is not clean, or the limit is reached.' } };

export function documentRoutes(deps: files.FileDeps): OpenAPIHono<ApiEnv> {
  const app = new OpenAPIHono<ApiEnv>();
  const { db } = deps;

  app.openapi(createRoute({ method: 'get', path: '/documents', tags: ['documents'], summary: 'The person’s own files, newest first.', responses: { 200: ok('Documents.', careerDocumentListSchema), ...errs } }), async (c) =>
    c.json(checked(careerDocumentListSchema, { data: await files.listDocuments(db, requireAuth(c).identity) }), 200),
  );
  app.openapi(createRoute({ method: 'post', path: '/documents', tags: ['documents'], summary: 'Keep a confirmed upload as a document. `inLibrary: false` keeps it with the assistant message only.', request: { body: json(addDocumentSchema) }, responses: { 201: ok('The document.', careerDocumentSchema), ...conflict, ...errs } }), async (c) =>
    c.json(checked(careerDocumentSchema, await files.addDocument(db, requireAuth(c).identity, c.req.valid('json'), c.get('requestId'))), 201),
  );
  app.openapi(createRoute({ method: 'get', path: '/documents/{id}', tags: ['documents'], summary: 'One document and whether it is ready.', request: { params: idParam }, responses: { 200: ok('The document.', careerDocumentSchema), ...errs } }), async (c) =>
    c.json(checked(careerDocumentSchema, await files.getDocument(db, requireAuth(c).identity, c.req.valid('param').id)), 200),
  );
  app.openapi(createRoute({ method: 'patch', path: '/documents/{id}', tags: ['documents'], summary: 'Rename a document or change what it is.', request: { params: idParam, body: json(editDocumentSchema) }, responses: { 200: ok('The document.', careerDocumentSchema), ...errs } }), async (c) =>
    c.json(checked(careerDocumentSchema, await files.editDocument(db, requireAuth(c).identity, c.req.valid('param').id, c.req.valid('json'))), 200),
  );
  app.openapi(createRoute({ method: 'delete', path: '/documents/{id}', tags: ['documents'], summary: 'Delete a document and its file, for good.', request: { params: idParam }, responses: { 204: { description: 'Deleted.' }, ...errs } }), async (c) => {
    await files.removeDocument(deps, requireAuth(c).identity, c.req.valid('param').id);
    return c.body(null, 204);
  });
  app.openapi(createRoute({ method: 'get', path: '/documents/{id}/file', tags: ['documents'], summary: 'A short-lived link to the file itself.', request: { params: idParam, query: z.object({ download: z.string().max(5).optional() }) }, responses: { 200: ok('The link.', documentFileSchema), ...conflict, ...errs } }), async (c) =>
    c.json(checked(documentFileSchema, { url: await files.documentFile(deps, requireAuth(c).identity, c.req.valid('param').id, c.req.valid('query').download === '1') }), 200),
  );
  return app;
}
