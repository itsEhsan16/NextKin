import { OpenAPIHono } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { createAuthenticator } from '../auth/authenticator';
import { createMemoryStores, type IdempotencyStore, type RateLimiter } from '../cache/stores';
import type { Database } from '../db/database';
import { AI_PAUSED_MESSAGE, createStaticFlags, type Flags } from '../flags/flags';
import type { DependencyChecks } from '../health/checks';
import { createLogger, type Logger } from '../observability/logger';
import type { ApiEnv } from './env';
import { AppError, envelope, errors } from './errors';
import { requestContext, securityHeaders, type InFlight } from './middleware/context';
import { authenticate, clientVersionFloor, csrf, feature, rateLimit, type Authenticator } from './middleware/guards';
import { setResponseValidation } from './respond';
import { trustedOrigins } from './origins';
import { authRoutes, type AuthRouteDeps } from './routes/auth';
import type { ClerkIdentityProvider } from '../auth/adapters/clerk/provider';
import { clerkAuthRoutes } from './routes/authClerk';
import { staffAuthRoutes } from './routes/authStaff';
import { staffAware } from '../auth/staff/providerGuard';
import { createStaffAuth } from '../auth/staff/service';
import { LOCAL_STAFF_KEY, staffNetworkGuard } from './routes/adminKit';
import { federatedRoutes, type FederatedDeps } from './routes/authFederated';
import { appVersionRoutes } from './routes/appVersion';
import { healthRoutes } from './routes/health';
import { NO_SIGNAL, observedEmail, observedPayments, type DegradedSignal } from '../health/degraded';
import { accountRoutes } from './routes/account';
import { meRoutes } from './routes/me';
import { generationRoutes, type GenerationRouteDeps } from './routes/generations';
import { profileRoutes } from './routes/profile';
import { exportRoutes } from './routes/exports';
import { fitRoutes } from './routes/fit';
import { createStandInBrain, type AssistantBrain } from '../assistant/brain';
import { assistantRoutes } from './routes/assistant';
import { billingRoutes } from './routes/billing';
import { privacyRoutes } from './routes/privacy';
import { adminRoutes } from './routes/admin';
import { adminBusinessRoutes } from './routes/adminBusiness';
import { adminJobBoardRoutes } from './routes/adminJobBoards';
import { adminContentRoutes } from './routes/adminContent';
import { adminPeopleRoutes } from './routes/adminPeople';
import { adminOperationsRoutes } from './routes/adminOperations';
import { adminStaffRoutes } from './routes/adminStaff';
import { adminSupportRoutes } from './routes/adminSupport';
import { adminTrustRoutes } from './routes/adminTrust';
import { createLocalSecrets, type SecretsPort } from '../secrets/secrets';
import { supportRoutes } from './routes/support';
import type { EmailPort } from '../email/email';
import { createFakeProvider } from '../payments/fake';
import type { WebhookDelivery } from '../payments/build';
import type { PaymentProvider } from '../payments/types';
import { ingestWebhook } from '../services/billingWebhooks';
import { interviewRoutes } from './routes/interview';
import { sharedReportRoutes } from './routes/sharedReports';
import { skillRoutes } from './routes/skills';
import { applicationRoutes } from './routes/applications';
import { eventRoutes } from './routes/events';
import { jobRoutes } from './routes/jobs';
import { notificationRoutes } from './routes/notifications';
import type { AiGateway } from '../ai/gateway';
import { createMemoryKv, type KvCache } from '../cache/kv';
import { createBreaker, type Breaker } from '../jobs/breaker';
import { buildProviders, createProviderRegistry, type ProviderRegistry } from '../jobs/registry';
import { jdRoutes } from './routes/jd';
import { tailorRoutes } from './routes/tailor';
import { resumeRoutes } from './routes/resumes';
import { resumeDocumentRoutes } from './routes/resumeDocument';
import type { StoragePort } from '../storage/storage';
import { documentRoutes } from './routes/documents';
import { uploadRoutes, type UploadRouteDeps } from './routes/uploads';
import { reportError } from '../observability/errors';

/**
 * The API, mounted by apps/web's catch-all at /api/v1 (V2 §9.3). The chain, in order
 * (ImBackendImplementationPlan P3-03):
 *
 *   request id + trace + timing + access log → security headers → body limit → client version
 *   floor → authentication → CSRF (cookie sessions) → rate limit → [per route: idempotency,
 *   kill switch] → zod validation → handler → response validation → error envelope
 */

export interface ApiConfig {
  appEnv: string;
  /** The web app's origin; cookie-session writes must come from it (CSRF). */
  appOrigin: string;
  /** Local only (toreview §131.10): more origins the app answers on, such as a tunnel's. */
  extraOrigins?: readonly string[];
  /**
   * The admin portal's own origin (toreview §249): trusted for the global CSRF check and staff
   * sign-in, never for the user sign-in routes, and the address staff emails link to.
   */
  adminOrigin?: string;
  /** Signs pagination cursors. */
  cursorSecret: string;
  /** STAFF_TOTP_KEY: seals staff authenticator secrets (toreview §171.13). */
  staffKey?: string;
  trustedIpHeader?: string;
}

export interface ApiDeps {
  checks: DependencyChecks;
  config?: Partial<ApiConfig>;
  log?: Logger;
  db?: Database;
  rateLimiter?: RateLimiter;
  idempotency?: IdempotencyStore;
  flags?: Flags;
  authenticate?: Authenticator;
  inFlight?: InFlight;
  /** Identity routes (P4). Present when the process has an identity provider and sessions. */
  identity?: Omit<AuthRouteDeps, 'db' | 'appOrigin'> &
    Omit<FederatedDeps, 'db' | 'appOrigin' | 'idp' | 'auth' | 'sessions'> & {
      /** Set when IDENTITY_ADAPTER=clerk: mounts /auth/clerk/exchange (toreview §169). */
      clerk?: ClerkIdentityProvider;
      /** Clerk's webhook signing secret; its webhook route answers 404 without it. */
      clerkWebhookSecret?: string;
    };
  /** Uploads, parsing and the teaser (P7). Without storage these routes are not mounted. */
  files?: Omit<UploadRouteDeps, 'db' | 'signAvatar'>;
  /** Generation events (P6-13): who publishes cancel/retry events, and the SSE fan-out hub. */
  generations?: Omit<GenerationRouteDeps, 'db' | 'idempotency'>;
  /** The library's files (P10): permanent deletes and exports. Without it, those answer UNAVAILABLE. */
  documents?: { storage: StoragePort; exportsBucket: string };
  /** Job search (P11): the result cache, the providers and their breakers. Defaults to the fixture provider in memory. */
  jobs?: { kv: KvCache; registry: ProviderRegistry; breaker: Breaker };
  /** Model calls answered in the request (toreview §129's figure drafts). Absent: the rules answer. */
  ai?: { gateway: AiGateway; cache: KvCache };
  /** The assistant (P11-09): its classifier and reply model. Defaults to the deterministic stand-in. */
  assistant?: { brain: AssistantBrain; pending?: Set<Promise<void>> };
  /** Billing (P12): the payment provider and the mailer for receipts. Defaults to the fake gateway and no mail. */
  billing?: { provider?: PaymentProvider; email?: EmailPort };
  /** Where support tickets are emailed (P12-13); the mailer is the billing one. */
  supportInbox?: string;
  /** Write-only provider keys (P12-05). Defaults to an in-memory store. */
  secrets?: SecretsPort;
  /** R-09: where adapter failures are recorded for the degraded banner. */
  degraded?: DegradedSignal;
}

const DEFAULT_BODY_LIMIT = 256 * 1024;

export function createApi(deps: ApiDeps): OpenAPIHono<ApiEnv> {
  const config: ApiConfig = {
    appEnv: 'test',
    appOrigin: 'http://localhost:3000',
    cursorSecret: 'test-cursor-secret-not-for-real-use-000000',
    ...deps.config,
  };
  // Staff sessions are the server's own (toreview §171.13): ending one never reaches the provider.
  const identity = deps.identity ? { ...deps.identity, idp: staffAware(deps.identity.idp) } : undefined;
  const staffAuth =
    deps.db && identity
      ? createStaffAuth({ db: deps.db, valkey: identity.valkey, sessions: identity.sessions, auth: identity.auth, key: config.staffKey ?? LOCAL_STAFF_KEY })
      : undefined;
  const isProduction = config.appEnv === 'production' || config.appEnv === 'staging';
  setResponseValidation(!isProduction);
  const memory = createMemoryStores();
  const log = deps.log ?? createLogger('silent', 'api');
  const flags = deps.flags ?? createStaticFlags();

  const app = new OpenAPIHono<ApiEnv>({
    // Schema failures become the standard envelope with field details, never a framework default.
    defaultHook: (result) => {
      if (!result.success) {
        throw errors.validation(
          result.error.issues.map((i) => ({
            path: i.path.join('.'),
            message: i.message,
          })),
        );
      }
    },
  }).basePath('/api/v1');

  app.use(
    requestContext({
      log,
      trustedIpHeader: config.trustedIpHeader,
      inFlight: deps.inFlight ?? { count: 0 },
    }),
  );
  app.use(securityHeaders());
  app.use(
    bodyLimit({
      maxSize: DEFAULT_BODY_LIMIT,
      onError: () => {
        throw errors.payloadTooLarge();
      },
    }),
  );
  app.use(clientVersionFloor(flags));
  // Real sessions whenever identity is wired; tests may inject their own resolver.
  const resolver = deps.authenticate ?? (identity ? createAuthenticator(identity.idp, identity.sessions) : async () => null);
  app.use(authenticate(resolver));
  // The admin host shares this API, so its origin may write too; user sign-in stays app-only.
  const adminExtra = config.adminOrigin ? [config.adminOrigin] : [];
  const writeOrigins = [...(config.extraOrigins ?? []), ...adminExtra];
  app.use(csrf(trustedOrigins(config.appOrigin, writeOrigins)));
  app.use(rateLimit(deps.rateLimiter ?? memory.rateLimiter));

  // The emergency AI switch (audit M30): refused here with its message, before a run is made or a
  // credit spent. The gateway refuses every model call as well, whatever asked for it.
  const aiOn = feature(flags, 'ai', AI_PAUSED_MESSAGE);
  for (const path of ['/generations', '/generations/:id/retry', '/resumes/:id/sections/:section/regenerate', '/assistant/messages']) app.on('POST', path, aiOn);

  const signal = deps.degraded ?? NO_SIGNAL;
  app.route('/', healthRoutes(deps.checks, signal));
  app.route('/', appVersionRoutes(flags));
  // Settings › Access: staff work only from an allowed network, when the list isn't empty.
  if (deps.db) app.use('/admin/*', staffNetworkGuard(deps.db));
  if (deps.db && identity) {
    app.route(
      '/',
      authRoutes({
        ...identity,
        db: deps.db,
        appOrigin: config.appOrigin,
        ...(config.extraOrigins ? { extraOrigins: config.extraOrigins } : {}),
      }),
    );
    if (staffAuth) {
      app.route('/', staffAuthRoutes({ staff: staffAuth, appOrigin: config.appOrigin, ...(writeOrigins.length ? { extraOrigins: writeOrigins } : {}) }));
    }
    app.route(
      '/',
      federatedRoutes({
        ...identity,
        db: deps.db,
        appOrigin: config.appOrigin,
      }),
    );
    if (identity.clerk) {
      app.route(
        '/',
        clerkAuthRoutes({
          clerk: identity.clerk,
          auth: identity.auth,
          db: deps.db,
          ...(identity.clerkWebhookSecret ? { webhookSecret: identity.clerkWebhookSecret } : {}),
          appOrigin: config.appOrigin,
          ...(config.extraOrigins ? { extraOrigins: config.extraOrigins } : {}),
        }),
      );
    }
  }
  if (deps.db) {
    const idempotency = deps.idempotency ?? memory.idempotency;
    app.route('/', meRoutes({ db: deps.db, idempotency, cursorSecret: config.cursorSecret }));
    const files = deps.files;
    const signAvatar = files ? (bucket: string, key: string) => files.uploads.storage.presignGet(bucket, key) : undefined;
    app.route(
      '/',
      accountRoutes({
        db: deps.db,
        cursorSecret: config.cursorSecret,
        idp: identity?.idp,
        signAvatar,
      }),
    );
    if (files) app.route('/', documentRoutes({ db: deps.db, storage: files.uploads.storage }));
    if (files && signAvatar) app.route('/', uploadRoutes({ ...files, db: deps.db, signAvatar }));
    app.route('/', profileRoutes({ db: deps.db, idempotency }));
    app.route('/', jdRoutes(deps.db));
    app.route('/', tailorRoutes({ db: deps.db, log, ...(deps.ai ? { ai: deps.ai } : {}) }));
    app.route('/', generationRoutes({ ...deps.generations, db: deps.db, idempotency }));
    app.route(
      '/',
      resumeRoutes({
        db: deps.db,
        idempotency,
        ...(deps.documents ? { documents: deps.documents } : {}),
      }),
    );
    app.route('/', resumeDocumentRoutes({ db: deps.db }));
    app.route(
      '/',
      exportRoutes({
        db: deps.db,
        ...(deps.documents ? { documents: deps.documents } : {}),
      }),
    );
    const jobKv = deps.jobs?.kv ?? createMemoryKv();
    // "Fit to one page" outcomes share the cache the worker writes them to (toreview §113).
    app.route('/', fitRoutes({ db: deps.db, kv: jobKv }));
    const jobDeps = {
      kv: jobKv,
      registry:
        deps.jobs?.registry ??
        createProviderRegistry({
          db: deps.db,
          providers: buildProviders('fixture', deps.db),
          log,
        }),
      breaker: deps.jobs?.breaker ?? createBreaker(jobKv),
    };
    app.route('/', interviewRoutes(deps.db));
    app.route('/', applicationRoutes(deps.db));
    app.route('/', notificationRoutes(deps.db));
    app.route('/', eventRoutes(deps.db));
    {
      // Tests get the fake gateway, delivering its signed webhooks to this API's own intake.
      const db = deps.db;
      let deliver: WebhookDelivery = async () => {};
      const provider = observedPayments(
        deps.billing?.provider ??
          createFakeProvider({
            secret: 'test-fake-payments-secret',
            apiOrigin: config.appOrigin,
            deliver: () => deliver,
          }),
        signal,
      );
      const mailer = observedEmail(deps.billing?.email ?? { send: async () => {} }, signal);
      deliver = async (raw, headers) => void (await ingestWebhook({ db, provider, log }, raw, headers));
      app.route(
        '/',
        billingRoutes({
          db,
          provider,
          email: mailer,
          appOrigin: config.appOrigin,
          log,
        }),
      );
      const adminDeps = {
        db,
        log,
        provider,
        secrets: deps.secrets ?? createLocalSecrets(createMemoryKv()),
        ...(identity ? { idp: identity.idp, sessions: identity.sessions } : {}),
        ...(staffAuth ? { staff: staffAuth } : {}),
        email: mailer,
        // Staff invite and reset emails link to the portal, on its own host when it has one.
        appOrigin: config.adminOrigin ?? config.appOrigin,
      };
      app.route('/', adminRoutes(adminDeps));
      // The admin portal's areas (toreview §171.13), one routes file each.
      for (const area of [adminPeopleRoutes, adminContentRoutes, adminBusinessRoutes, adminJobBoardRoutes, adminTrustRoutes, adminStaffRoutes, adminSupportRoutes, adminOperationsRoutes]) app.route('/', area(adminDeps));
      app.route(
        '/',
        supportRoutes({
          db,
          email: mailer,
          inbox: deps.supportInbox ?? 'support@nextkin.test',
          log,
          appOrigin: config.appOrigin,
        }),
      );
      app.route(
        '/',
        privacyRoutes({
          db,
          log,
          provider,
          ...(identity ? { idp: identity.idp, sessions: identity.sessions } : {}),
          ...(deps.documents
            ? {
                files: {
                  storage: deps.documents.storage,
                  exportsBucket: deps.documents.exportsBucket,
                },
              }
            : {}),
        }),
      );
    }
    app.route('/', sharedReportRoutes({ db: deps.db, appOrigin: config.appOrigin }));
    app.route('/', skillRoutes({ db: deps.db }));
    app.route(
      '/',
      assistantRoutes({
        db: deps.db,
        log,
        flags,
        brain: deps.assistant?.brain ?? createStandInBrain(),
        ...(deps.assistant?.pending ? { pending: deps.assistant.pending } : {}),
      }),
    );
    app.route(
      '/',
      jobRoutes({
        jobs: {
          db: deps.db,
          aggregate: { db: deps.db, log, ...jobDeps, signal },
          cursorSecret: config.cursorSecret,
        },
        idempotency,
        flags,
      }),
    );
  }

  app.openAPIRegistry.registerComponent('securitySchemes', 'session', {
    type: 'apiKey',
    in: 'cookie',
    name: '__Host-nk_session',
  });
  app.openAPIRegistry.registerComponent('securitySchemes', 'bearer', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  });

  // The live document for developers (P3-08). Not served in staging or production.
  if (!isProduction) app.get('/openapi.json', (c) => c.json(openApiDocument(app)));

  app.notFound((c) => c.json(envelope('NOT_FOUND', 'No such endpoint.', null, c.get('requestId') ?? null), 404));

  app.onError((error, c) => {
    const requestId = c.get('requestId') ?? null;
    if (error instanceof AppError) {
      for (const [name, value] of Object.entries(error.headers)) c.header(name, value);
      return c.json(envelope(error.code, error.message, error.details, requestId), error.status as 400);
    }
    // Database constraints are the last line of input validation (P5-04): a broken CHECK or an
    // impossible date is the client's mistake (400), a duplicate is a conflict (409). Only the
    // constraint name is returned, never row data.
    const pgCode = (error as { code?: unknown }).code;
    // 22P02: a malformed literal (an id that is not a uuid) reached a query. Services check ids
    // first; this is the backstop, so it is the client's 400, never a 500.
    if (typeof pgCode === 'string' && /^(23514|23502|22007|22008|22001|23505|22P02)$/.test(pgCode)) {
      const constraint = (error as { constraint?: string }).constraint ?? null;
      return pgCode === '23505' ? c.json(envelope('CONFLICT', 'That already exists.', { constraint }, requestId), 409) : c.json(envelope('VALIDATION_FAILED', 'Some of those values are not valid together.', { constraint }, requestId), 400);
    }
    // The database or cache is unreachable (a restart, a failover): temporary, so 503 with a retry
    // hint rather than an internal error (P13-02's restart drills). An exhausted pool is the same:
    // pg-pool's acquire timeout carries no code, only its message (found by the P13-03 SSE load).
    const sysCode = (error as { code?: unknown }).code;
    const unreachable = typeof sysCode === 'string' && (/^(08|57P0)/.test(sysCode) || ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE'].includes(sysCode));
    if (unreachable || /Connection terminated|timeout exceeded when trying to connect/i.test(String((error as Error).message))) {
      c.header('Retry-After', '5');
      return c.json(envelope('UNAVAILABLE', 'This is temporarily unavailable. Try again in a moment.', null, requestId), 503);
    }
    if (error instanceof HTTPException && error.status < 500) {
      return c.json(envelope('VALIDATION_FAILED', 'The request is not valid.', null, requestId), error.status as 400);
    }
    // Unknown failures: log the name for diagnosis, never send a stack trace or a message.
    (c.get('log') ?? log).error(
      {
        event: 'http.unhandled',
        errorName: error.name,
        route: c.req.routePath,
      },
      'unhandled error',
    );
    reportError(error, { route: c.req.routePath, method: c.req.method, requestId });
    return c.json(envelope('INTERNAL', isProduction ? 'Something went wrong.' : `Unhandled ${error.name}.`, null, requestId), 500);
  });

  return app;
}

/** The OpenAPI 3.1 document for the API (P3-08): generated, checked in, and diffed in CI. */
export function openApiDocument(app: OpenAPIHono<ApiEnv>) {
  return app.getOpenAPI31Document({
    openapi: '3.1.0',
    info: {
      title: 'NextKin API',
      version: '1',
      description: 'The NextKin Release 1 API (spec §11). Errors use the envelope { error: { code, message, details, request_id } }.',
    },
    servers: [{ url: '/' }],
  });
}
