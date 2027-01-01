import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';

import * as operations from '../../services/admin/operations';
import { requireStaff } from '../../services/admin/permissions';
import type { ApiEnv } from '../env';
import type { AdminRouteDeps } from './admin';
import { admin, auditMeta, errs, json, ok, requireRecentMfa, staffOnly } from './adminKit';

/**
 * Settings › Operations (audit M30): the emergency AI switch and the app's supported versions. Super
 * Admins only. Both writes need `confirm: true`, which the portal sends after its second step, and an
 * authenticator code from the last fifteen minutes where the access policy asks for one.
 */
const version = z.string().trim().regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/, 'Use three numbers, like 1.4.0.');
const confirm = z.literal(true);

export function adminOperationsRoutes(deps: AdminRouteDeps): OpenAPIHono<ApiEnv> {
  const app = new OpenAPIHono<ApiEnv>();
  app.use('/admin/*', staffOnly);
  const { db } = deps;
  const pm = admin('platform.manage');
  const tags = ['admin'];

  app.openapi(createRoute({ method: 'get', path: '/admin/operations', tags, summary: pm.describe('The AI switch, the supported app versions and the published document versions'), responses: { 200: ok('Operations.'), ...errs } }), async (c) =>
    c.json(await operations.readOperations(db, requireStaff(c, 'platform.manage')), 200),
  );
  app.openapi(
    createRoute({ method: 'put', path: '/admin/operations/ai', tags, summary: pm.describe('Turn every AI call off, or back on; audited'), request: { body: json(z.object({ enabled: z.boolean(), reason: z.string().trim().min(3).max(500), confirm }).strict()) }, responses: { 200: ok('Operations.'), ...errs } }),
    async (c) => {
      const staff = requireStaff(c, 'platform.manage');
      await requireRecentMfa(c, db);
      const { enabled, reason } = c.req.valid('json');
      return c.json(await operations.setAiEnabled(db, staff, { enabled, reason }, auditMeta(c)), 200);
    },
  );
  app.openapi(
    createRoute({ method: 'put', path: '/admin/operations/app-versions', tags, summary: pm.describe('Set the oldest supported and the newest store version for a platform; audited'), request: { body: json(z.object({ platform: z.enum(operations.PLATFORMS), minimum: version, latest: version, confirm }).strict()) }, responses: { 200: ok('Operations.'), ...errs } }),
    async (c) => {
      const staff = requireStaff(c, 'platform.manage');
      await requireRecentMfa(c, db);
      const { platform, minimum, latest } = c.req.valid('json');
      return c.json(await operations.setAppVersions(db, staff, { platform, minimum, latest }, auditMeta(c)), 200);
    },
  );

  return app;
}
