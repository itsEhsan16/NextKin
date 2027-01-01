import { verifyWebhook } from '@clerk/backend/webhooks';
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { clerkExchangeSchema, clerkSessionSchema, sessionSchema } from '@nextkin/shared/schemas/auth';
import type { ClerkIdentityProvider } from '../../auth/adapters/clerk/provider';
import { AuthError } from '../../auth/ports/identity';
import { authErrorToApp, type AuthService } from '../../auth/service';
import { syncEmail } from '../../auth/users';
import type { Database } from '../../db/database';
import { getUser } from '../../services/account';
import { offerSetup } from '../../services/setup';
import type { ApiEnv } from '../env';
import { errors } from '../errors';
import { requireAuth } from '../middleware/guards';
import { trustedOrigins } from '../origins';
import { checked } from '../respond';
import { assertSameOriginForWeb, requestMeta, subFor } from './auth';
import { authErrors, commonErrors, notFoundError } from './common';

/**
 * Sign-in through Clerk (owner, 2026-11-04, toreview §169; mobile §173). Clerk signs the user up
 * or in (its components in the browser, its hooks in the app); the client then posts its Clerk
 * session token here once. The server verifies it with Clerk, creates the user on first sight
 * (users.ts), and opens a server session: web gets the same `__Host-` cookie a password sign-in
 * gets; mobile's session is keyed by the Clerk session id its later bearer tokens name. Every
 * other route, RLS and logout are unchanged. Web is same-origin only (login CSRF), like /auth/login.
 */
export interface ClerkRouteDeps {
  clerk: ClerkIdentityProvider;
  auth: AuthService;
  db: Database;
  /** Clerk's webhook signing secret (`whsec_…`). Without it the webhook is not there. */
  webhookSecret?: string;
  appOrigin: string;
  extraOrigins?: readonly string[];
}

export function clerkAuthRoutes(deps: ClerkRouteDeps): OpenAPIHono<ApiEnv> {
  const app = new OpenAPIHono<ApiEnv>();
  const trusted = trustedOrigins(deps.appOrigin, deps.extraOrigins);

  app.openapi(
    createRoute({
      tags: ['auth'],
      method: 'post',
      path: '/auth/clerk/exchange',
      summary: 'Exchange a Clerk session token for a server session (a cookie on web).',
      request: { body: { required: true, content: { 'application/json': { schema: clerkExchangeSchema } } } },
      responses: {
        200: { description: 'Signed in.', content: { 'application/json': { schema: clerkSessionSchema } } },
        ...authErrors,
        ...commonErrors,
      },
    }),
    async (c) => {
      const { token, client } = c.req.valid('json');
      assertSameOriginForWeb(c, client, trusted);
      const result = await deps.clerk.exchange(token).catch((error: unknown) => {
        // The client only hears 401; the reason (a code) is what tells an old build from an outage.
        if (error instanceof AuthError) {
          c.get('log').warn({ event: 'auth.clerk_refused', client, failure: error.failure, reason: error.message }, 'clerk token refused');
        }
        return authErrorToApp(error);
      });
      // Mobile (toreview §173): the server session is keyed by Clerk's session id, and the phone
      // proves itself on every request with a fresh Clerk token (the authenticator's bearer path),
      // so there is no cookie and no token of ours to hand back.
      const signedIn = await deps.auth.complete(result, client, requestMeta(c)).catch(authErrorToApp);
      if (signedIn.cookie) c.header('Set-Cookie', signedIn.cookie);
      // Signing in never waits on this: on an error the app opens as usual.
      const needsSetup = client === 'web' && (await offerSetup(deps.db, signedIn.user.id).catch((error: unknown) => {
        c.get('log').warn({ event: 'auth.setup_check_failed', errorName: error instanceof Error ? error.name : typeof error }, 'could not tell whether setup is needed');
        return false;
      }));
      return c.json(checked(clerkSessionSchema, { user: signedIn.user, ...(needsSetup ? { needsSetup } : {}) }), 200);
    },
  );

  app.openapi(
    createRoute({
      tags: ['auth'],
      method: 'post',
      path: '/auth/clerk/sync',
      summary: 'Read the account’s email from Clerk now, after it was changed there.',
      responses: { 200: { description: 'The user.', content: { 'application/json': { schema: sessionSchema } } }, ...authErrors, ...commonErrors },
    }),
    async (c) => {
      const { identity, staff } = requireAuth(c);
      if (staff) throw errors.conflict('A staff account’s email and sign-in are managed by a Super Admin.');
      const sub = await subFor(deps.db, identity.userId);
      const profile = sub ? await deps.clerk.currentProfile(sub) : null;
      if (!profile) throw errors.unauthenticated();
      const synced = await syncEmail(deps.db, profile);
      if (synced?.outcome === 'in_use') throw errors.conflict('That email already has another NextKin account.');
      if (synced?.outcome === 'changed') await deps.auth.securityEvent(identity.userId, 'email_changed', requestMeta(c));
      const { id, email, firstName, lastName, emailVerified } = await getUser(deps.db, identity);
      return c.json(checked(sessionSchema, { user: { id, email, firstName, lastName, emailVerified: emailVerified ?? false, role: identity.role } }), 200);
    },
  );

  app.openapi(
    createRoute({
      tags: ['auth'],
      method: 'post',
      path: '/auth/clerk/webhook',
      summary: 'Clerk’s signed webhook: an email changed there changes here.',
      responses: { 200: { description: 'Accepted.', content: { 'application/json': { schema: z.object({ received: z.literal(true) }) } } }, ...notFoundError, ...commonErrors },
    }),
    async (c) => {
      if (!deps.webhookSecret) throw errors.notFound('webhook endpoint');
      const event = await verifyWebhook(c.req.raw, { signingSecret: deps.webhookSecret }).catch(() => {
        throw errors.validation({ signature: 'invalid' }, 'The signature does not verify.');
      });
      if (event.type === 'user.updated') {
        // Asked for again rather than read off the event: events can arrive late or out of order.
        const profile = await deps.clerk.currentProfile(event.data.id);
        const synced = profile && (await syncEmail(deps.db, profile));
        if (synced?.outcome === 'changed') await deps.auth.securityEvent(synced.userId, 'email_changed', requestMeta(c));
        if (synced?.outcome === 'in_use') c.get('log').warn({ event: 'auth.email_in_use', userId: synced.userId }, 'an email changed in Clerk already belongs to another account');
      }
      return c.json({ received: true as const }, 200);
    },
  );

  return app;
}
