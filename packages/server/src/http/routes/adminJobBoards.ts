import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';

import { categoryRuleSchema } from '../../jobs/boards/rules';
import { BOARD_SOURCES } from '../../jobs/boards/sources';
import * as boards from '../../services/admin/jobBoards';
import { requireStaff } from '../../services/admin/permissions';
import type { ApiEnv } from '../env';
import type { AdminRouteDeps } from './admin';
import { admin, auditMeta, errs, idParam, json, ok, staffOnly } from './adminKit';

/**
 * The admin portal's Job boards routes (toreview §288). Gated like the job providers they feed
 * (`providers.manage`); every change is audited in the same transaction as the change.
 */

const token = z.string().regex(/^[A-Za-z0-9._-]{1,120}$/, 'Use the board name from its URL, e.g. stripe.');
const name = z.string().trim().min(1).max(200);
const label = z.string().trim().min(1).max(120);

export function adminJobBoardRoutes(deps: AdminRouteDeps): OpenAPIHono<ApiEnv> {
  const app = new OpenAPIHono<ApiEnv>();
  app.use('/admin/*', staffOnly);
  const { db } = deps;
  const prov = admin('providers.manage');

  app.openapi(createRoute({ method: 'get', path: '/admin/job-boards/summary', tags: ['admin'], summary: prov.describe('Job boards: open and closed jobs, companies, the last day and recent fetch runs'), responses: { 200: ok('The summary.'), ...errs } }), async (c) =>
    c.json(await boards.summary(db, requireStaff(c, 'providers.manage')), 200),
  );

  app.openapi(createRoute({ method: 'get', path: '/admin/job-boards/companies', tags: ['admin'], summary: prov.describe('Every company board we fetch, with its fetch state and open jobs'), responses: { 200: ok('Companies.'), ...errs } }), async (c) =>
    c.json({ data: await boards.listCompanies(db, requireStaff(c, 'providers.manage')) }, 200),
  );

  app.openapi(
    createRoute({ method: 'post', path: '/admin/job-boards/companies', tags: ['admin'], summary: prov.describe('Add a company board; the worker fetches it within a minute'), request: { body: json(z.object({ source: z.enum(BOARD_SOURCES), token, name }).strict()) }, responses: { 200: ok('The board.'), ...errs } }),
    async (c) => c.json(await boards.addCompany(db, requireStaff(c, 'providers.manage'), c.req.valid('json'), auditMeta(c)), 200),
  );

  app.openapi(
    createRoute({ method: 'patch', path: '/admin/job-boards/companies/{id}', tags: ['admin'], summary: prov.describe('Switch a board on or off, rename it, or fetch it now'), request: { params: idParam, body: json(z.object({ enabled: z.boolean().optional(), name: name.optional(), fetchNow: z.literal(true).optional() }).strict()) }, responses: { 200: ok('The board.'), ...errs } }),
    async (c) => c.json(await boards.updateCompany(db, requireStaff(c, 'providers.manage'), c.req.valid('param').id, c.req.valid('json'), auditMeta(c)), 200),
  );

  app.openapi(createRoute({ method: 'get', path: '/admin/job-boards/categories', tags: ['admin'], summary: prov.describe('Every job category with its rules, origin, open jobs and users wanting it'), responses: { 200: ok('Categories.'), ...errs } }), async (c) =>
    c.json({ data: await boards.listCategories(db, requireStaff(c, 'providers.manage')) }, 200),
  );

  app.openapi(
    createRoute({ method: 'post', path: '/admin/job-boards/categories', tags: ['admin'], summary: prov.describe('Add a category from a role name, or from explicit rules'), request: { body: json(z.object({ label, role: z.string().trim().min(2).max(80).optional(), rules: z.array(categoryRuleSchema).min(1).max(20).optional() }).strict()) }, responses: { 200: ok('The category.'), ...errs } }),
    async (c) => c.json(await boards.createCategory(db, requireStaff(c, 'providers.manage'), c.req.valid('json'), auditMeta(c)), 200),
  );

  app.openapi(
    createRoute({ method: 'patch', path: '/admin/job-boards/categories/{id}', tags: ['admin'], summary: prov.describe('Rename a category, switch it on or off, or change its rules'), request: { params: idParam, body: json(z.object({ label: label.optional(), enabled: z.boolean().optional(), rules: z.array(categoryRuleSchema).min(1).max(20).optional() }).strict()) }, responses: { 200: ok('The category.'), ...errs } }),
    async (c) => c.json(await boards.updateCategory(db, requireStaff(c, 'providers.manage'), c.req.valid('param').id, c.req.valid('json'), auditMeta(c)), 200),
  );

  app.openapi(createRoute({ method: 'get', path: '/admin/job-boards/gaps', tags: ['admin'], summary: prov.describe('Roles active users want that no category covers, with how many want each'), responses: { 200: ok('Gaps.'), ...errs } }), async (c) => {
    requireStaff(c, 'providers.manage');
    return c.json(await boards.gaps(db), 200);
  });

  return app;
}
