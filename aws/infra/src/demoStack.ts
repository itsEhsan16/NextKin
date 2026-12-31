import { CfnOutput, Fn, Stack, type StackProps, Tags } from 'aws-cdk-lib';
import { Construct } from 'constructs';

import { Alarms } from './alarms';
import { Data } from './data';
import { AppDomain } from './domain';
import { Edge } from './edge';
import { Email } from './email';
import { Network } from './network';
import { Services } from './services';

export interface DemoStackProps extends StackProps {
  /** NEXT_PUBLIC_DATA_SOURCE for the web build: 'http' (default) uses the API, 'mock' the fixtures. */
  webDataSource: string;
  /** The app's own domain (toreview §165): phase 1 the zone, phase 2 (`live`) the rest. */
  appDomain?: { name: string; live: boolean; extraNames?: readonly string[] };
  /** The admin portal's own address (toreview §249): served once the app domain is live. */
  adminDomain?: string;
  /** Clerk's publishable key (toreview §169): set, sign-up and sign-in go through Clerk. */
  clerkPublishableKey?: string;
  /** Billing through Stripe (X-13): the two secrets exist in Secrets Manager. Off, the fake gateway. */
  /** `nextkin-demo/clerk-webhook-signing` exists (toreview §322). */
  clerkWebhook?: boolean;
  /** `nextkin-demo/posthog-erase-key` exists, for this PostHog project (toreview §322). */
  posthogProjectId?: string;
  stripe?: { automaticTax: boolean; webhookSecretArn?: string };
  /**
   * The marketing site (owner, 2026-11-21): nextkin.ai and www on their own distribution, with a
   * certificate validated at Namecheap beforehand. Needs the app domain live (its host is where
   * app paths move to).
   */
  landing?: { names: readonly string[]; certificateArn: string };
}

/**
 * The single-account demo (toreview §133): internal testing and client demos, APP_ENV=dev. It is
 * not staging. The local stand-ins it runs (the local identity provider, ClamAV, Mailpit, the
 * OpenRouter key) are refused by config in staging and production (L3).
 */
export class DemoStack extends Stack {
  constructor(scope: Construct, id: string, props: DemoStackProps) {
    super(scope, id, props);
    Tags.of(this).add('project', 'nextkin');
    Tags.of(this).add('environment', 'demo');

    const network = new Network(this, 'Network');
    const data = new Data(this, 'Data', network, {
      clerk: Boolean(props.clerkPublishableKey),
      ...(props.clerkWebhook ? { clerkWebhook: true } : {}),
      ...(props.posthogProjectId ? { posthogProjectId: props.posthogProjectId } : {}),
      ...(props.stripe ? { stripe: props.stripe } : {}),
    });
    const domain = props.appDomain ? new AppDomain(this, 'Domain', props.appDomain) : undefined;
    const edge = new Edge(this, 'Edge', network, data, domain);
    const extraOrigins = edge.appOrigin === edge.defaultOrigin ? [] : [edge.defaultOrigin];
    // Only once the certificate covers it, or the name would answer with a certificate error.
    const adminHost = props.adminDomain && domain?.certificate ? props.adminDomain : undefined;
    const adminOrigin = adminHost ? `https://${adminHost}` : undefined;
    data.allowBrowserUploads([edge.appOrigin, ...extraOrigins, ...(adminOrigin ? [adminOrigin] : [])]);
    const landing =
      props.landing && domain?.certificate
        ? {
            hosts: props.landing.names,
            appHost: domain.name,
            cdn: edge.addLanding(props.landing.names, props.landing.certificateArn),
          }
        : undefined;
    const email = domain?.certificate ? new Email(this, 'Email', domain) : undefined;
    const services = new Services(this, 'Services', {
      network,
      data,
      ...(email ? { email } : {}),
      appOrigin: edge.appOrigin,
      extraOrigins,
      ...(adminHost ? { adminHost } : {}),
      ...(landing ? { landing: { hosts: landing.hosts, appHost: landing.appHost } } : {}),
      webDataSource: props.webDataSource,
      ...(props.clerkPublishableKey ? { clerkPublishableKey: props.clerkPublishableKey } : {}),
    });
    const webTargets = edge.routeTo(services.web, data);
    new Alarms(this, 'Alarms', { data, services, alb: edge.alb, webTargets });

    // Read by scripts/run-task.mjs and aws/infra/README.md.
    const output = (id: string, value: string) => new CfnOutput(this, id, { value });
    output('AppUrl', edge.appOrigin);
    output('DefaultUrl', edge.defaultOrigin);
    if (adminOrigin) output('AdminUrl', `${adminOrigin}/admin`);
    if (landing) {
      // At Namecheap: an ALIAS record for @ and a CNAME for www, both to this value.
      output('LandingCdnDomain', landing.cdn.distributionDomainName);
      output('LandingUrl', `https://${landing.hosts[0]}`);
    }
    if (domain) {
      // Phase 1: the four values to add at Namecheap as NS records for the host of the subdomain.
      new CfnOutput(this, 'DomainNameServers', {
        value: Fn.join(',', domain.zone.hostedZoneNameServers ?? []),
      });
    }
    output('ClusterName', services.cluster.clusterName);
    output('Subnets', network.vpc.publicSubnets.map((s) => s.subnetId).join(','));
    output('AppSecurityGroup', network.appSg.securityGroupId);
    output('DbRolesTask', services.oneOff.dbRoles.taskDefinitionArn);
    output('MigrateTask', services.oneOff.migrate.taskDefinitionArn);
    output('SeedTask', services.oneOff.seed.taskDefinitionArn);
    output('OpenRouterSecret', data.openRouterKey.secretName);
    output('SeedPasswordSecret', data.seedPassword.secretName);
    output('SeedTotpSecret', data.seedTotp.secretName);
  }
}
