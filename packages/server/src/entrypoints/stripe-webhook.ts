import { guardedFetch, setEgressAllowlist } from '../net/egress';
import { API_VERSION, WEBHOOK_EVENTS } from '../payments/stripe';

/**
 * Makes the Stripe webhook endpoint for one deployment (X-13), so it is never clicked together by
 * hand: pinned to the API version `interpret` reads, subscribed to exactly the events it handles.
 *
 *   STRIPE_SECRET_KEY=sk_live_… pnpm --filter @nextkin/server stripe:webhook https://app.nextkin.ai
 *
 * Prints the endpoint's signing secret (whsec_…): it goes into STRIPE_WEBHOOK_SECRET (on AWS,
 * Secrets Manager) and nowhere else. An endpoint already at that URL is reported, not duplicated.
 * Run by an operator, outside the server: it reads only the key, not the server's whole config.
 */

const [origin] = process.argv.slice(2);
// eslint-disable-next-line no-restricted-properties -- an operator tool; loadConfig would demand the whole server's settings.
const key = process.env.STRIPE_SECRET_KEY;
setEgressAllowlist(['api.stripe.com']);
if (!origin || !/^https:\/\//.test(origin)) {
  console.error('Usage: stripe:webhook https://<the app origin>');
  process.exit(2);
}
if (!key || !/^(sk|rk)_(live|test)_/.test(key)) {
  console.error('Set STRIPE_SECRET_KEY to the account’s secret key (sk_live_… or sk_test_…).');
  process.exit(2);
}

const url = `${origin.replace(/\/$/, '')}/api/v1/billing/webhooks/stripe`;
const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded', 'stripe-version': API_VERSION };

const existing = (await (await guardedFetch('https://api.stripe.com/v1/webhook_endpoints?limit=100', { headers })).json()) as { data?: { id: string; url: string; api_version: string | null; enabled_events: string[]; status: string }[]; error?: { message: string } };
if (existing.error) {
  console.error(`Stripe refused: ${existing.error.message}`);
  process.exit(1);
}
const same = existing.data?.find((e) => e.url === url);
if (same) {
  const missing = WEBHOOK_EVENTS.filter((e) => !same.enabled_events.includes(e) && !same.enabled_events.includes('*'));
  console.log(`An endpoint already exists: ${same.id} (${same.status}, API ${same.api_version ?? 'account default'}).`);
  if (same.api_version !== API_VERSION) console.log(`  Its API version is not ${API_VERSION}: delete it in the Dashboard and run this again.`);
  if (missing.length) console.log(`  It is missing events: ${missing.join(', ')}`);
  console.log('Its signing secret is shown in the Dashboard (Developers → Webhooks → the endpoint → Signing secret).');
  process.exit(0);
}

const body = new URLSearchParams({ url, api_version: API_VERSION, description: 'NextKin billing (made by pnpm stripe:webhook)' });
WEBHOOK_EVENTS.forEach((e, i) => body.append(`enabled_events[${i}]`, e));
const made = (await (await guardedFetch('https://api.stripe.com/v1/webhook_endpoints', { method: 'POST', headers, body })).json()) as { id?: string; secret?: string; livemode?: boolean; error?: { message: string } };
if (made.error || !made.secret) {
  console.error(`Stripe refused: ${made.error?.message ?? 'no signing secret returned'}`);
  process.exit(1);
}
console.log(`Made ${made.id} (${made.livemode ? 'LIVE' : 'test'} mode) → ${url}`);
console.log(`Events: ${WEBHOOK_EVENTS.join(', ')}`);
console.log(`Signing secret (store it as STRIPE_WEBHOOK_SECRET; the Dashboard can reveal it again): ${made.secret}`);
