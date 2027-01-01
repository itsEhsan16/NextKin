import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';

import { requireStaff } from '../../services/admin/permissions';
import * as tickets from '../../services/admin/supportTickets';
import type { ApiEnv } from '../env';
import type { AdminRouteDeps } from './admin';
import { admin, auditMeta, errs, idParam, json, ok, staffOnly } from './adminKit';

/**
 * The support queue (audit A4): the tickets people send from Help, and staff's answers. Support and
 * admins only; every reply, close and reopen is audited.
 */
export function adminSupportRoutes(deps: AdminRouteDeps): OpenAPIHono<ApiEnv> {
  const app = new OpenAPIHono<ApiEnv>();
  app.use('/admin/*', staffOnly);
  const { db } = deps;
  const sm = admin('support.manage');
  const tags = ['admin'];

  app.openapi(
    createRoute({ method: 'get', path: '/admin/support/tickets', tags, summary: sm.describe('The support queue, newest first, twenty a page'), request: { query: z.object({ status: z.enum(['open', 'closed', 'all']).default('open'), page: z.coerce.number().int().min(1).max(10_000).default(1) }) }, responses: { 200: ok('Tickets.'), ...errs } }),
    async (c) => c.json(await tickets.listTickets(db, requireStaff(c, 'support.manage'), c.req.valid('query')), 200),
  );
  app.openapi(createRoute({ method: 'get', path: '/admin/support/tickets/{id}', tags, summary: sm.describe('One ticket with the replies sent to it'), request: { params: idParam }, responses: { 200: ok('The ticket.'), ...errs } }), async (c) =>
    c.json(await tickets.readTicket(db, requireStaff(c, 'support.manage'), c.req.valid('param').id), 200),
  );
  app.openapi(
    createRoute({ method: 'post', path: '/admin/support/tickets/{id}/replies', tags, summary: sm.describe('Email a reply to the person who wrote in; audited'), request: { params: idParam, body: json(z.object({ message: z.string().trim().min(1).max(5000) }).strict()) }, responses: { 201: ok('The ticket.'), 409: { description: 'The ticket is closed, or the account is gone (CONFLICT).' }, ...errs } }),
    async (c) => c.json(await tickets.replyToTicket(db, requireStaff(c, 'support.manage'), c.req.valid('param').id, c.req.valid('json').message, auditMeta(c)), 201),
  );
  app.openapi(
    createRoute({ method: 'put', path: '/admin/support/tickets/{id}/status', tags, summary: sm.describe('Close or reopen a ticket; audited'), request: { params: idParam, body: json(z.object({ status: z.enum(['open', 'closed']) }).strict()) }, responses: { 200: ok('The ticket.'), ...errs } }),
    async (c) => c.json(await tickets.setTicketStatus(db, requireStaff(c, 'support.manage'), c.req.valid('param').id, c.req.valid('json').status, auditMeta(c)), 200),
  );

  return app;
}
