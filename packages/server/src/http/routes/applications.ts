import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import {
  applicationListSchema,
  applicationResumeSchema,
  applicationSchema,
  applicationStatusSchema,
  saveJobSchema,
} from '@nextkin/shared/schemas/job';

import type { Database } from '../../db/database';
import * as applications from '../../services/applications';
import type { ApiEnv } from '../env';
import { requireAuth } from '../middleware/guards';
import { checked } from '../respond';
import { authErrors, commonErrors, notFoundError } from './common';

/**
 * `/api/v1/applications` (owner, 2026-10-31; changes D-05). What the candidate told us about where
 * they applied: NextKin submits nothing, and no employer event moves a row.
 */

const ok = <S extends z.ZodType>(description: string, schema: S) => ({ description, content: { 'application/json': { schema } } });
const json = <S extends z.ZodType>(schema: S) => ({ required: true, content: { 'application/json': { schema } } });
const noAsksSchema = z.object({ items: z.array(z.string()).max(0) });
const noAskSchema = z.object({ ask: z.string().nullable() });
const idParam = z.object({ id: z.string().uuid() });
const errs = { ...authErrors, ...notFoundError, ...commonErrors };

export function applicationRoutes(db: Database): OpenAPIHono<ApiEnv> {
  const app = new OpenAPIHono<ApiEnv>();

  app.openapi(
    createRoute({ method: 'get', path: '/applications', tags: ['applications'], summary: 'The jobs the candidate says they applied to, newest first.', responses: { 200: ok('Applications.', applicationListSchema), ...errs } }),
    async (c) => c.json(checked(applicationListSchema, { items: await applications.listApplications(db, requireAuth(c).identity) }), 200),
  );

  app.openapi(
    createRoute({ method: 'post', path: '/applications', tags: ['applications'], summary: 'Record that the candidate applied. Idempotent per job.', request: { body: json(saveJobSchema) }, responses: { 200: ok('The application.', applicationSchema), ...errs } }),
    async (c) => c.json(checked(applicationSchema, await applications.recordApplied(db, requireAuth(c).identity, c.req.valid('json').jobId)), 200),
  );

  // "Did you apply?" is gone (owner, 2026-12-31; toreview §317). Phones on an older build still ask
  // for it, so these answer "nothing to ask" and record nothing. Remove once those builds are gone.
  const retired = { tags: ['applications'], deprecated: true, summary: 'Retired: always nothing to ask.' };
  app.openapi(createRoute({ ...retired, method: 'get', path: '/applications/asks', responses: { 200: ok('No asks.', noAsksSchema), ...errs } }), (c) => {
    requireAuth(c);
    return c.json({ items: [] }, 200);
  });
  app.openapi(createRoute({ ...retired, method: 'post', path: '/applications/asks', responses: { 200: ok('No ask.', noAskSchema), ...errs } }), (c) => {
    requireAuth(c);
    return c.json({ ask: null }, 200);
  });
  app.openapi(createRoute({ ...retired, method: 'post', path: '/applications/asks/{id}/answer', request: { params: idParam }, responses: { 204: { description: 'Ignored.' }, ...errs } }), (c) => {
    requireAuth(c);
    return c.body(null, 204);
  });

  app.openapi(
    createRoute({ method: 'patch', path: '/applications/{id}', tags: ['applications'], summary: 'Record where an application has got to, as the candidate says.', request: { params: idParam, body: json(applicationStatusSchema) }, responses: { 200: ok('The application.', applicationSchema), ...errs } }),
    async (c) => {
      const { status, interviewAt } = c.req.valid('json');
      return c.json(checked(applicationSchema, await applications.setStatus(db, requireAuth(c).identity, c.req.valid('param').id, status, interviewAt)), 200);
    },
  );

  app.openapi(
    createRoute({ method: 'post', path: '/applications/{id}/check-in', tags: ['applications'], summary: 'Say there is no news yet, which answers a follow-up without moving the application.', request: { params: idParam }, responses: { 200: ok('The application.', applicationSchema), ...errs } }),
    async (c) => c.json(checked(applicationSchema, await applications.checkIn(db, requireAuth(c).identity, c.req.valid('param').id)), 200),
  );

  app.openapi(
    createRoute({ method: 'put', path: '/applications/{id}/resume', tags: ['applications'], summary: 'Record which resume went with an application, or take it back with null.', request: { params: idParam, body: json(applicationResumeSchema) }, responses: { 200: ok('The application.', applicationSchema), ...errs } }),
    async (c) => c.json(checked(applicationSchema, await applications.setResume(db, requireAuth(c).identity, c.req.valid('param').id, c.req.valid('json').resumeId)), 200),
  );

  return app;
}
