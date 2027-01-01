import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';

import type { Database } from '../../db/database';
import * as skills from '../../services/skillsExplorer';
import type { ApiEnv } from '../env';
import { checked } from '../respond';
import { commonErrors, notFoundError } from './common';

/**
 * The Skills Explorer's public reads (spec §7.14; ImBackendImplementationPlan P11-07). No session:
 * published entries only, and anything else is a 404. Responses are cacheable at the edge for a
 * few minutes, the same cycle the pages' ISR will use.
 */

const ok = <S extends z.ZodType>(description: string, schema: S) => ({ description, content: { 'application/json': { schema } } });
const PUBLIC_CACHE = 'public, max-age=300, stale-while-revalidate=3600';

const skillSchema = z.object({
  slug: z.string(),
  name: z.string(),
  category: z.string(),
  aliases: z.array(z.string()),
  releaseYear: z.number().nullable(),
  safeUsageYear: z.number().nullable(),
  enterpriseAdoptionYear: z.number().nullable(),
  latestVersion: z.string().nullable(),
  status: z.string(),
  sourceCitation: z.string().nullable(),
  updatedAt: z.string(),
});
const skillPageSchema = z.object({ data: z.array(skillSchema), nextOffset: z.number().nullable() });
const skillDetailSchema = skillSchema.extend({ related: z.array(z.object({ slug: z.string(), name: z.string(), kind: z.string() })) });
const trendingSchema = z.object({ data: z.array(z.object({ slug: z.string(), name: z.string(), category: z.string(), rank: z.number(), computedAt: z.string() })) });

export function skillRoutes({ db }: { db: Database }): OpenAPIHono<ApiEnv> {
  const app = new OpenAPIHono<ApiEnv>();

  app.openapi(
    createRoute({
      method: 'get',
      path: '/public/skills',
      tags: ['skills'],
      summary: 'Published technologies, by name; filter by category or a name fragment.',
      request: { query: z.object({ category: z.string().max(80).optional(), q: z.string().trim().max(80).optional(), offset: z.coerce.number().int().min(0).max(100_000).optional() }) },
      responses: { 200: ok('A page of entries.', skillPageSchema), ...commonErrors },
    }),
    async (c) => {
      c.header('Cache-Control', PUBLIC_CACHE);
      return c.json(checked(skillPageSchema, await skills.listSkills(db, c.req.valid('query'))), 200);
    },
  );

  app.openapi(createRoute({ method: 'get', path: '/public/skills/trending', tags: ['skills'], summary: 'Trending technologies, from anonymous aggregates over 30 days (at least 10 users each).', responses: { 200: ok('Ranked entries.', trendingSchema), ...commonErrors } }), async (c) => {
    c.header('Cache-Control', PUBLIC_CACHE);
    return c.json(checked(trendingSchema, { data: await skills.trendingSkills(db) }), 200);
  });

  app.openapi(
    createRoute({ method: 'get', path: '/public/skills/{slug}', tags: ['skills'], summary: 'One published technology with its published relations; anything else is a 404.', request: { params: z.object({ slug: z.string().max(120) }) }, responses: { 200: ok('The entry.', skillDetailSchema), ...notFoundError, ...commonErrors } }),
    async (c) => {
      c.header('Cache-Control', PUBLIC_CACHE);
      return c.json(checked(skillDetailSchema, await skills.getSkill(db, c.req.valid('param').slug)), 200);
    },
  );

  return app;
}
