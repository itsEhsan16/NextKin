import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as servicediscovery from 'aws-cdk-lib/aws-servicediscovery';
import { Construct } from 'constructs';

import type { Data } from './data';
import type { Email } from './email';
import type { Network } from './network';
import {
  appEnvironment,
  appImage,
  appSecrets,
  hubImage,
  PLATFORM,
  roleSecrets,
  withDatabaseUrls,
} from './runtime';
import { DEMO, ROLES_SCRIPT } from './settings';

export interface ServicesProps {
  network: Network;
  data: Data;
  /** Amazon SES, once the app has its own domain; Mailpit catches everything otherwise. */
  email?: Email;
  appOrigin: string;
  /** More origins the server trusts: the cloudfront.net address once the own domain is live. */
  extraOrigins?: readonly string[];
  /** The admin portal's own host (toreview §249), e.g. admin.app.nextkin.ai. */
  adminHost?: string;
  /**
   * The marketing hosts (owner, 2026-11-21), e.g. nextkin.ai and www.nextkin.ai, and the app host
   * their app paths move to. The web proxy serves the landing page at `/` on them.
   */
  landing?: { hosts: readonly string[]; appHost: string };
  /** NEXT_PUBLIC_DATA_SOURCE baked into the web build: '' (mock) or 'http'. */
  webDataSource: string;
  /** NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY baked into the web build, when sign-in uses Clerk. */
  clerkPublishableKey?: string;
}

/**
 * The demo's containers (toreview §133). Long-running: web, worker, support (Valkey + Mailpit),
 * ClamAV and the LaTeX compile service (§137). One-off, run by `pnpm --filter @nextkin/infra task <name>`: db-roles, migrate, seed.
 */
export class Services extends Construct {
  readonly cluster: ecs.Cluster;
  readonly web: ecs.FargateService;
  readonly worker: ecs.FargateService;
  /** The services the app leans on: the cache, the virus scanner, the typesetter, the link reader. */
  readonly behind: Record<'support' | 'clamav' | 'latex' | 'links', ecs.FargateService>;
  /** Where the AI's failures are logged; the alarms read them. */
  readonly logGroups: Record<'web' | 'worker', logs.LogGroup>;
  readonly oneOff: Record<'dbRoles' | 'migrate' | 'seed', ecs.FargateTaskDefinition>;

  constructor(scope: Construct, id: string, props: ServicesProps) {
    super(scope, id);
    const { network, data, appOrigin, extraOrigins, webDataSource, clerkPublishableKey } = props;

    this.cluster = new ecs.Cluster(this, 'Cluster', {
      vpc: network.vpc,
      enableFargateCapacityProviders: true,
    });
    const namespace = new servicediscovery.PrivateDnsNamespace(this, 'Namespace', {
      name: DEMO.namespace,
      vpc: network.vpc,
    });

    const groups: Record<string, logs.LogGroup> = {};
    const logging = (name: string) => {
      const logGroup = new logs.LogGroup(this, `${name}-logs`, {
        logGroupName: `/nextkin-demo/${name}`,
        retention: logs.RetentionDays.TWO_WEEKS,
        removalPolicy: RemovalPolicy.DESTROY,
      });
      groups[name] = logGroup;
      return ecs.LogDrivers.awsLogs({ streamPrefix: name, logGroup });
    };
    const taskDef = (name: string, cpu: number, memoryLimitMiB: number) =>
      new ecs.FargateTaskDefinition(this, `${name}-task`, {
        family: `nextkin-demo-${name}`,
        cpu,
        memoryLimitMiB,
        runtimePlatform: PLATFORM,
      });
    const service = (
      name: string,
      taskDefinition: ecs.FargateTaskDefinition,
      securityGroup: ec2.SecurityGroup,
      extra: Partial<ecs.FargateServiceProps> = {},
    ) =>
      new ecs.FargateService(this, `${name}-service`, {
        serviceName: `nextkin-demo-${name}`,
        cluster: this.cluster,
        taskDefinition,
        desiredCount: 1,
        assignPublicIp: true,
        vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
        securityGroups: [securityGroup],
        enableExecuteCommand: true,
        circuitBreaker: { rollback: true },
        ...extra,
      });
    const spot = [{ capacityProvider: 'FARGATE_SPOT', weight: 1 }];
    const discoverable = (name: string): Partial<ecs.FargateServiceProps> => ({
      cloudMapOptions: {
        name,
        cloudMapNamespace: namespace,
        dnsRecordType: servicediscovery.DnsRecordType.A,
        dnsTtl: Duration.seconds(10),
      },
    });

    const environment = {
      ...appEnvironment(data, appOrigin, extraOrigins, props.email),
      // The server trusts the portal's origin and links staff there; the web proxy serves the
      // portal only on that host and moves /admin there from every other (toreview §249).
      ...(props.adminHost
        ? { ADMIN_ORIGIN: `https://${props.adminHost}`, ADMIN_HOST: props.adminHost }
        : {}),
      ...(props.landing
        ? { LANDING_HOST: props.landing.hosts.join(','), APP_HOST: props.landing.appHost }
        : {}),
    };
    const secrets = appSecrets(data);
    const runtimeRoles = ['app', 'maintenance', 'readonly'] as const;
    const grantApp = (definition: ecs.FargateTaskDefinition) => {
      for (const bucket of Object.values(data.buckets)) bucket.grantReadWrite(definition.taskRole);
      for (const queue of data.queues) {
        queue.grantSendMessages(definition.taskRole);
        queue.grantConsumeMessages(definition.taskRole);
      }
      // The queue health probe (/health/deep, the worker heartbeat) lists queues; it has no resource.
      definition.addToTaskRolePolicy(
        new iam.PolicyStatement({ actions: ['sqs:ListQueues'], resources: ['*'] }),
      );
    };

    // --- web: Next.js and the /api/v1 backend ---
    const webDef = taskDef('web', 512, 1024);
    webDef.addContainer('web', {
      image: appImage('web', webDataSource, clerkPublishableKey),
      command: withDatabaseUrls([...runtimeRoles], 'node apps/web/server.js'),
      environment,
      secrets: { ...secrets, ...roleSecrets(data, [...runtimeRoles]) },
      portMappings: [{ containerPort: 3000 }],
      logging: logging('web'),
    });
    grantApp(webDef);
    props.email?.grantSend(webDef.taskRole);
    // Two, in two zones, so one dying is not an outage (owner, 2026-12-30). `task resume` starts two too.
    this.web = service('web', webDef, network.appSg, {
      desiredCount: 2,
      minHealthyPercent: 100,
      healthCheckGracePeriod: Duration.seconds(120),
    });

    // Push (aws/setup/07-push.md, toreview §246): on once `pushAndroidArn` (and later `pushIosArn`)
    // names an SNS platform application in cdk.json. Only the worker sends, so only it is granted.
    const pushAndroidArn = this.node.tryGetContext('pushAndroidArn') as string | undefined;
    const pushIosArn = this.node.tryGetContext('pushIosArn') as string | undefined;
    const pushArns = [pushAndroidArn, pushIosArn].filter((arn): arn is string => Boolean(arn));
    const pushEnvironment: Record<string, string> = pushArns.length
      ? {
          PUSH_ADAPTER: 'sns',
          ...(pushAndroidArn ? { PUSH_SNS_ANDROID_ARN: pushAndroidArn } : {}),
          ...(pushIosArn ? { PUSH_SNS_IOS_ARN: pushIosArn } : {}),
        }
      : {};

    // --- worker: queues, parsing, generation, PDF export. Spot: an interruption only delays jobs.
    // It typesets resumes on the LaTeX service (§137): the URL and its bearer token.
    const workerDef = taskDef('worker', 1024, 2048);
    workerDef.addContainer('worker', {
      image: appImage('worker', webDataSource),
      command: withDatabaseUrls([...runtimeRoles], 'node dist/worker.mjs'),
      environment: {
        ...environment,
        ...pushEnvironment,
        LATEX_COMPILER_URL: `http://latex.${DEMO.namespace}:8790`,
        LINK_READER_URL: `http://links.${DEMO.namespace}:8791`,
        ...(data.posthogErase ? { POSTHOG_PROJECT_ID: data.posthogErase.projectId } : {}),
      },
      secrets: {
        ...secrets,
        ...roleSecrets(data, [...runtimeRoles]),
        LATEX_COMPILER_TOKEN: ecs.Secret.fromSecretsManager(data.latexToken),
        LINK_READER_TOKEN: ecs.Secret.fromSecretsManager(data.linkReaderToken),
        // Only the purge deletes a person's analytics (toreview §322).
        ...(data.posthogErase ? { POSTHOG_ERASE_KEY: ecs.Secret.fromSecretsManager(data.posthogErase.key) } : {}),
      },
      logging: logging('worker'),
    });
    grantApp(workerDef);
    props.email?.grantSend(workerDef.taskRole);
    if (pushArns.length) {
      // Register a phone (an endpoint under the platform application), then send to it.
      workerDef.addToTaskRolePolicy(
        new iam.PolicyStatement({
          actions: ['sns:CreatePlatformEndpoint', 'sns:GetPlatformApplicationAttributes'],
          resources: pushArns,
        }),
      );
      workerDef.addToTaskRolePolicy(
        new iam.PolicyStatement({
          actions: ['sns:Publish', 'sns:DeleteEndpoint', 'sns:GetEndpointAttributes', 'sns:SetEndpointAttributes'],
          // Both: SNS checks a publish to a phone against the platform application, not the phone's
          // own endpoint, and refused every push while only the endpoints were named (toreview §309).
          resources: pushArns.flatMap((arn) => [arn, `${arn.replace(':app/', ':endpoint/')}/*`]),
        }),
      );
    }
    this.worker = service('worker', workerDef, network.appSg, {
      capacityProviderStrategies: spot,
      minHealthyPercent: 100,
    });

    // --- support: Valkey (sessions, limits, caches; no persistence, so a restart signs everyone
    // out) and Mailpit (unused since SES, toreview §311; removing it would restart Valkey beside it).
    const supportDef = taskDef('support', 256, 512);
    supportDef.addContainer('valkey', {
      image: hubImage('VALKEY_IMAGE'),
      command: ['valkey-server', '--save', '', '--appendonly', 'no', '--protected-mode', 'no'],
      portMappings: [{ containerPort: 6379 }],
      logging: logging('valkey'),
    });
    supportDef.addContainer('mailpit', {
      image: hubImage('MAILPIT_IMAGE'),
      essential: false,
      portMappings: [{ containerPort: 1025 }],
      logging: logging('mailpit'),
    });
    // One copy at a time: a second Valkey would split the sessions.
    const support = service('support', supportDef, network.supportSg, {
      minHealthyPercent: 0,
      maxHealthyPercent: 100,
      ...discoverable('support'),
    });

    // --- clamav: the upload gate (P7-03). Signatures load for a few minutes after each start.
    const clamavDef = taskDef('clamav', 1024, 4096);
    clamavDef.addContainer('clamav', {
      image: hubImage('CLAMAV_IMAGE'),
      portMappings: [{ containerPort: 3310 }],
      logging: logging('clamav'),
    });
    const clamav = service('clamav', clamavDef, network.clamavSg, {
      capacityProviderStrategies: spot,
      minHealthyPercent: 100,
      ...discoverable('clamav'),
    });

    // --- latex: the sealed compile service (toreview §111, §137): Tectonic and Poppler behind
    // POST /compile, with a bearer token and nothing of the app's (no database, no secrets but
    // its own). Locally it has no network at all; here its security group admits only the app,
    // and it keeps outbound only because the subnets are public and it pulls its image. Tectonic
    // runs from the build-time cache and never fetches. The service reads its token from a file,
    // so the shell writes the injected secret to one (owner-only) and drops the variable.
    const latexDef = taskDef('latex', 1024, 2048);
    latexDef.addContainer('latex', {
      image: appImage('latex', webDataSource),
      entryPoint: ['sh', '-c'],
      command: [
        'umask 077; printf %s "$LATEX_TOKEN" > /tmp/latex_token; unset LATEX_TOKEN; exec node dist/latex-service.mjs',
      ],
      environment: { LATEX_TOKEN_FILE: '/tmp/latex_token', LATEX_PORT: '8790' },
      secrets: { LATEX_TOKEN: ecs.Secret.fromSecretsManager(data.latexToken) },
      portMappings: [{ containerPort: 8790 }],
      logging: logging('latex'),
    });
    const latex = service('latex', latexDef, network.latexSg, {
      capacityProviderStrategies: spot,
      minHealthyPercent: 100,
      ...discoverable('latex'),
    });

    // --- links: the link reader (toreview §144.3). Pages from the open web run here, so it holds
    // nothing of the app's: no database, no buckets, a task role with no permissions, and only
    // ports 80 and 443 out. As with LaTeX, the shell writes the token to a file and drops the variable.
    const linksDef = taskDef('links', 1024, 2048);
    linksDef.addContainer('links', {
      image: appImage('link-reader', webDataSource),
      entryPoint: ['sh', '-c'],
      command: [
        'umask 077; printf %s "$LINK_READER_TOKEN" > /tmp/link_reader_token; unset LINK_READER_TOKEN; exec node dist/link-reader.mjs',
      ],
      environment: { LINK_READER_TOKEN_FILE: '/tmp/link_reader_token' },
      secrets: { LINK_READER_TOKEN: ecs.Secret.fromSecretsManager(data.linkReaderToken) },
      portMappings: [{ containerPort: 8791 }],
      logging: logging('links'),
    });
    const links = service('links', linksDef, network.linksSg, {
      capacityProviderStrategies: spot,
      minHealthyPercent: 100,
      ...discoverable('links'),
    });

    this.behind = { support, clamav, latex, links };
    this.logGroups = { web: groups.web!, worker: groups.worker! };

    // --- one-off tasks ---
    const dbRoles = taskDef('db-roles', 256, 512);
    dbRoles.addContainer('db-roles', {
      image: hubImage('POSTGRES_IMAGE'),
      // The same script the local Postgres runs on first start, pointed at Aurora.
      entryPoint: ['sh', '-c'],
      command: [ROLES_SCRIPT],
      environment: {
        PGHOST: data.db.clusterEndpoint.hostname,
        PGSSLMODE: 'require',
        POSTGRES_USER: DEMO.masterUser,
        POSTGRES_DB: DEMO.database,
      },
      secrets: {
        PGPASSWORD: ecs.Secret.fromSecretsManager(data.db.secret!, 'password'),
        NEXTKIN_OWNER_PASSWORD: ecs.Secret.fromSecretsManager(data.rolePasswords.owner),
        NEXTKIN_APP_PASSWORD: ecs.Secret.fromSecretsManager(data.rolePasswords.app),
        NEXTKIN_MAINTENANCE_PASSWORD: ecs.Secret.fromSecretsManager(data.rolePasswords.maintenance),
        NEXTKIN_READONLY_PASSWORD: ecs.Secret.fromSecretsManager(data.rolePasswords.readonly),
      },
      logging: logging('db-roles'),
    });

    const allRoles = ['owner', 'app', 'maintenance', 'readonly'] as const;
    const migrateImage = appImage('migrate', webDataSource);
    const migrate = taskDef('migrate', 512, 1024);
    migrate.addContainer('migrate', {
      image: migrateImage,
      command: withDatabaseUrls([...allRoles], 'node dist/migrate.mjs'),
      environment,
      secrets: { ...secrets, ...roleSecrets(data, [...allRoles]) },
      logging: logging('migrate'),
    });

    const seed = taskDef('seed', 512, 1024);
    seed.addContainer('seed', {
      image: migrateImage,
      // SEED_ARGS is empty unless `task seed-reference` sets it to --reference-only.
      command: withDatabaseUrls([...runtimeRoles], 'node dist/seed.mjs $SEED_ARGS'),
      environment,
      secrets: {
        ...secrets,
        ...roleSecrets(data, [...runtimeRoles]),
        SEED_PASSWORD: ecs.Secret.fromSecretsManager(data.seedPassword),
        SEED_TOTP_SECRET: ecs.Secret.fromSecretsManager(data.seedTotp),
      },
      logging: logging('seed'),
    });
    grantApp(seed);

    this.oneOff = { dbRoles, migrate, seed };
  }
}
