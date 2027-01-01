import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The repository root: the Docker build context for every image. */
export const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');

/** Every image and library version comes from docker/versions.env (CLAUDE.md, backend rule 4). */
function readVersions(): Record<string, string> {
  const text = readFileSync(join(REPO_ROOT, 'docker', 'versions.env'), 'utf8');
  const entries = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)] as const);
  return Object.fromEntries(entries);
}

const versions = readVersions();

export function pinned(key: string): string {
  const value = versions[key];
  if (!value) throw new Error(`docker/versions.env has no ${key}`);
  return value;
}

/** The roles bootstrap script the local Postgres runs on first start; Aurora runs the same one. */
export const ROLES_SCRIPT = readFileSync(
  join(REPO_ROOT, 'docker', 'postgres', 'init', '01-roles.sh'),
  'utf8',
);

/** The demo's names. One environment, one account (toreview §133). */
export const DEMO = {
  stack: 'NextkinDemo',
  database: 'nextkin',
  masterUser: 'postgres',
  // Cloud Map names inside the VPC: <name>.nextkin.internal.
  namespace: 'nextkin.internal',
  queuePrefix: 'nextkin-demo-',
  queues: ['generation-priority', 'generation-standard', 'maintenance', 'billing'],
  secretPrefix: 'nextkin-demo',
  /** Where Help's messages are emailed: the address the site and the legal pages already show. */
  supportInbox: 'support@nextkin.ai',
} as const;

/**
 * Error reports and product analytics (toreview §302). All three values are public by design: a
 * DSN and a PostHog project key only let a client send events in. The browser reports to the web
 * project; the API (inside the web container) and the worker report to the server project.
 */
export const OBSERVABILITY = {
  sentryDsnWeb:
    'https://7943aeb9038fbdebdbeb682b4e8990e8@o4512615927644160.ingest.us.sentry.io/4512615937933312',
  sentryDsnServer:
    'https://385611678a158b130652c6475ead0677@o4512615927644160.ingest.us.sentry.io/4512615940096000',
  sentryEnvironment: 'demo',
  posthogKey: 'phc_rRJo3nNScVEXTN39CcihZs5VioPwz7HUw63zWYH9mhns',
  posthogHost: 'https://us.i.posthog.com',
} as const;
