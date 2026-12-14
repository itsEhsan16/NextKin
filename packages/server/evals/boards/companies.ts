/**
 * The 50 company boards for the board fetch test (toreview "Board fetch test"). Every token was checked
 * live on 2026-12-14 and returned open jobs then. A board that empties later is reported as such,
 * not treated as an error.
 */

import type { BoardSource } from '../../src/jobs/boards/sources';

export type { BoardSource };

export interface Company {
  source: BoardSource;
  /** The company's board name in the source's public API. */
  token: string;
}

const greenhouse = [
  'stripe',
  'airbnb',
  'discord',
  'figma',
  'databricks',
  'robinhood',
  'coinbase',
  'dropbox',
  'gitlab',
  'cloudflare',
  'datadog',
  'twilio',
  'reddit',
  'pinterest',
  'lyft',
  'instacart',
  'asana',
  'elastic',
  'mongodb',
  'okta',
  'gusto',
  'brex',
  'affirm',
  'samsara',
  'anthropic',
  'airtable',
  'duolingo',
  'toast',
  'squarespace',
  'roblox',
];
const lever = ['palantir', 'zoox', 'outreach', 'binance', 'cred', 'meesho', 'jumpcloud'];
const ashby = ['ramp', 'notion', 'linear', 'openai', 'supabase', 'posthog', 'replit', 'clickhouse', 'sentry', 'zapier', 'lemonade', 'snowflake', 'vanta'];

export const COMPANIES: readonly Company[] = [
  ...greenhouse.map((token) => ({ source: 'greenhouse' as const, token })),
  ...lever.map((token) => ({ source: 'lever' as const, token })),
  ...ashby.map((token) => ({ source: 'ashby' as const, token })),
];
