import { createHmac, timingSafeEqual } from 'node:crypto';

import { guardedFetch } from '../net/egress';
import type { BillingEvent, Currency, PaidPlanId, PaymentProvider, VerifiedEvent } from './types';
import { PaymentProviderError, WebhookSignatureError } from './types';

/**
 * The Stripe adapter (P12-06; spec §9.8, §13.4), over Stripe's REST API through the egress guard:
 * no SDK, so nothing outside this file knows Stripe exists. The same code points at stripe-mock
 * (`PAYMENT_ADAPTER=stripeMock`, request shapes only) or at Stripe test mode and live (X-13).
 *
 * - Checkout is a hosted Checkout Session in subscription mode. Prices come from our versioned
 *   price book as `price_data`, so no Stripe price ids are managed by hand; Stripe Tax computes
 *   VAT and GST (`automatic_tax`), and the billing address is collected for it.
 * - Webhooks are verified with Stripe's scheme (`Stripe-Signature: t=…,v1=…`, HMAC-SHA256 of
 *   `t.body`) within a five-minute tolerance.
 * - A webhook's payload follows the API version of its endpoint, not our `Stripe-Version`. The
 *   endpoint is made pinned to `API_VERSION` (`pnpm stripe:webhook`), and `interpret` also reads
 *   the 2025 ("basil") shapes, where an invoice names its subscription under `parent` and a
 *   subscription's period end moved onto its items.
 */

const TOLERANCE_SECONDS = 300;
export const API_VERSION = '2024-06-20';
/** The events `interpret` acts on; the webhook endpoint subscribes to exactly these. */
export const WEBHOOK_EVENTS = ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.paid', 'invoice.payment_failed', 'charge.succeeded', 'charge.refunded'] as const;
const CARD_BRANDS = new Set(['visa', 'mastercard', 'amex']);
const PLAN_NAME: Record<PaidPlanId, string> = { pro_monthly: 'NextKin Pro (monthly)', pro_annual: 'NextKin Pro (annual)' };

type Params = Record<string, string | number | boolean | undefined>;

function form(params: Params): string {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
}

const iso = (unix: number | null | undefined) => (unix ? new Date(unix * 1000).toISOString() : null);
const currencyOf = (c: unknown): Currency => (String(c).toUpperCase() as Currency);
const planOf = (meta: unknown): PaidPlanId | null => {
  const id = (meta as Record<string, string> | null)?.plan_id;
  return id === 'pro_monthly' || id === 'pro_annual' ? id : null;
};
type Obj = Record<string, unknown>;
const idOf = (v: unknown): string | null => (typeof v === 'string' ? v : typeof (v as Obj | null)?.id === 'string' ? String((v as Obj).id) : null);
/** An invoice's subscription: top level up to 2024, under `parent` from 2025-03-31. */
const invoiceSubscription = (o: Obj): string | null => idOf(o.subscription) ?? idOf(((o.parent as Obj | null)?.subscription_details as Obj | null)?.subscription);
/** A subscription's period end: top level up to 2024, on its items from 2025-03-31. */
const periodEnd = (o: Obj): number | null => (o.current_period_end as number | undefined) ?? ((o.items as { data?: { current_period_end?: number }[] } | undefined)?.data?.[0]?.current_period_end ?? null);
/** An invoice's tax: `tax` up to 2024, the sum of `total_taxes` from 2025-03-31. */
const invoiceTax = (o: Obj): number => (typeof o.tax === 'number' ? o.tax : Array.isArray(o.total_taxes) ? (o.total_taxes as { amount?: number }[]).reduce((sum, t) => sum + (t.amount ?? 0), 0) : 0);

export function createStripeProvider(options: { apiBase: string; secretKey: string; webhookSecret: string; automaticTax?: boolean; fetch?: typeof fetch; now?: () => number }): PaymentProvider {
  const automaticTax = options.automaticTax ?? true;
  const doFetch = options.fetch ?? guardedFetch;
  const now = options.now ?? (() => Date.now());

  async function call(method: 'GET' | 'POST' | 'DELETE', path: string, params: Params = {}): Promise<Record<string, unknown>> {
    const body = method === 'GET' ? undefined : form(params);
    const query = method === 'GET' && Object.keys(params).length ? `?${form(params)}` : '';
    const res = await doFetch(`${options.apiBase.replace(/\/$/, '')}${path}${query}`, {
      method,
      headers: { authorization: `Bearer ${options.secretKey}`, 'content-type': 'application/x-www-form-urlencoded', 'stripe-version': API_VERSION },
      ...(body !== undefined ? { body } : {}),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new PaymentProviderError(`Stripe ${method} ${path} answered ${res.status}: ${String((json.error as { message?: string } | undefined)?.message ?? '')}`.slice(0, 300));
    return json;
  }

  const priceData = (planId: PaidPlanId, amountMinor: number, currency: Currency, period: 'month' | 'year', prefix: string): Params => ({
    [`${prefix}[price_data][currency]`]: currency.toLowerCase(),
    [`${prefix}[price_data][unit_amount]`]: amountMinor,
    [`${prefix}[price_data][recurring][interval]`]: period,
    [`${prefix}[price_data][product_data][name]`]: PLAN_NAME[planId],
    // EUR and AUD prices include VAT and GST (§13.4); USD is before sales tax.
    [`${prefix}[price_data][tax_behavior]`]: currency === 'USD' ? 'exclusive' : 'inclusive',
  });

  return {
    name: 'stripe',
    async createCheckout(r) {
      const session = await call('POST', '/v1/checkout/sessions', {
        mode: 'subscription',
        ...(r.customerRef ? { customer: r.customerRef } : { customer_email: r.email }),
        client_reference_id: r.billingAccountId,
        'line_items[0][quantity]': 1,
        ...priceData(r.planId, r.amountMinor, r.currency, r.period, 'line_items[0]'),
        'metadata[billing_account_id]': r.billingAccountId,
        'metadata[plan_id]': r.planId,
        'metadata[price_version]': r.priceVersion,
        'subscription_data[metadata][billing_account_id]': r.billingAccountId,
        'subscription_data[metadata][plan_id]': r.planId,
        // Stripe Tax must be on in the Dashboard (origin address, registrations) or Stripe refuses
        // the session; STRIPE_AUTOMATIC_TAX=false sells without it until then.
        ...(automaticTax ? { 'automatic_tax[enabled]': true } : {}),
        billing_address_collection: 'required',
        success_url: r.successUrl,
        cancel_url: r.cancelUrl,
      });
      if (typeof session.url !== 'string' || typeof session.id !== 'string') throw new PaymentProviderError('Stripe returned a checkout session without a URL.');
      return { url: session.url, sessionRef: session.id };
    },
    async verifyWebhook(rawBody, headers): Promise<VerifiedEvent> {
      const header = headers['stripe-signature'] ?? '';
      const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]));
      const t = Number(parts.t);
      const v1 = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
      if (!t || !v1.length) throw new WebhookSignatureError();
      if (Math.abs(now() / 1000 - t) > TOLERANCE_SECONDS) throw new WebhookSignatureError('The webhook is outside the replay window.');
      const expected = createHmac('sha256', options.webhookSecret).update(`${t}.${rawBody}`).digest('hex');
      if (!v1.some((s) => s.length === expected.length && timingSafeEqual(Buffer.from(s), Buffer.from(expected)))) throw new WebhookSignatureError();
      const event = JSON.parse(rawBody) as { id: string; type: string };
      return { eventId: event.id, providerType: event.type, payload: event };
    },
    interpret(payload): BillingEvent {
      const event = payload as { type: string; data: { object: Record<string, unknown> } };
      const o: Obj = event.data?.object ?? {};
      switch (event.type) {
        case 'checkout.session.completed': {
          const plan = planOf(o.metadata);
          const account = (o.client_reference_id ?? (o.metadata as Record<string, string> | undefined)?.billing_account_id) as string | undefined;
          const subscription = idOf(o.subscription);
          const customer = idOf(o.customer);
          if (!plan || !account || !subscription || !customer) return { type: 'ignored', providerType: event.type };
          const country = ((o.customer_details as { address?: { country?: string } } | undefined)?.address?.country ?? null) as string | null;
          // A session carries no period end. A month (or a year) from now is the right date to the
          // day; `customer.subscription.created` follows with Stripe's own and replaces it.
          const end = new Date(now());
          if (plan === 'pro_annual') end.setUTCFullYear(end.getUTCFullYear() + 1);
          else end.setUTCMonth(end.getUTCMonth() + 1);
          return { type: 'checkout.completed', billingAccountId: account, planId: plan, customerRef: customer, subscriptionRef: subscription, currentPeriodEnd: end.toISOString(), currency: currencyOf(o.currency), country };
        }
        // `created` can land before `checkout.session.completed`; the processor retries it until the
        // subscription row exists, and then it sets the real period end.
        case 'customer.subscription.created':
        case 'customer.subscription.updated': {
          const status = String(o.status);
          const paused = (o.pause_collection as { resumes_at?: number } | null)?.resumes_at ?? null;
          const mapped = paused ? 'paused' : status === 'active' || status === 'trialing' || status === 'past_due' ? status : 'canceled';
          return { type: 'subscription.updated', subscriptionRef: String(o.id), status: mapped, currentPeriodEnd: iso(periodEnd(o)), cancelAtPeriodEnd: Boolean(o.cancel_at_period_end), pausedUntil: iso(paused), planId: planOf(o.metadata) };
        }
        case 'customer.subscription.deleted':
          return { type: 'subscription.deleted', subscriptionRef: String(o.id) };
        case 'invoice.paid': {
          const subscription = invoiceSubscription(o);
          // A free invoice (a 100% coupon, a zero proration) has no payment to record.
          if (!subscription || Number(o.amount_paid ?? 0) <= 0) return { type: 'ignored', providerType: event.type };
          return { type: 'invoice.paid', subscriptionRef: subscription, paymentRef: idOf(o.payment_intent) ?? idOf(o.charge) ?? String(o.id), amountMinor: Number(o.amount_paid ?? 0), taxMinor: invoiceTax(o), currency: currencyOf(o.currency), occurredAt: iso(o.created as number) ?? new Date().toISOString(), card: null };
        }
        case 'invoice.payment_failed': {
          const subscription = invoiceSubscription(o);
          return subscription ? { type: 'invoice.payment_failed', subscriptionRef: subscription } : { type: 'ignored', providerType: event.type };
        }
        case 'charge.succeeded': {
          const customer = idOf(o.customer);
          const card = (o.payment_method_details as { card?: { brand?: string; last4?: string; exp_month?: number; exp_year?: number } } | undefined)?.card;
          if (!customer || !card?.brand || !CARD_BRANDS.has(card.brand) || !card.last4 || !card.exp_month || !card.exp_year) return { type: 'ignored', providerType: event.type };
          return { type: 'card.updated', customerRef: customer, card: { brand: card.brand as 'visa' | 'mastercard' | 'amex', last4: card.last4, expMonth: card.exp_month, expYear: card.exp_year } };
        }
        case 'charge.refunded':
          return { type: 'charge.refunded', paymentRef: idOf(o.payment_intent) ?? String(o.id) };
        default:
          return { type: 'ignored', providerType: event.type };
      }
    },
    async setCancelAtPeriodEnd(subscriptionRef, cancel) {
      await call('POST', `/v1/subscriptions/${subscriptionRef}`, { cancel_at_period_end: cancel });
    },
    async pause(subscriptionRef, until) {
      await call('POST', `/v1/subscriptions/${subscriptionRef}`, { 'pause_collection[behavior]': 'void', 'pause_collection[resumes_at]': Math.floor(until.getTime() / 1000) });
    },
    async resume(subscriptionRef) {
      await call('POST', `/v1/subscriptions/${subscriptionRef}`, { pause_collection: '' });
    },
    async cancelNowAndRefund(subscriptionRef, paymentRef) {
      await call('DELETE', `/v1/subscriptions/${subscriptionRef}`);
      if (paymentRef) await call('POST', '/v1/refunds', { payment_intent: paymentRef });
    },
    async changePlan(subscriptionRef, planId, amountMinor, currency, period) {
      const sub = await call('GET', `/v1/subscriptions/${subscriptionRef}`);
      const first = ((sub.items as { data?: { id: string; price?: { product?: string | { id: string } } }[] } | undefined)?.data ?? [])[0];
      const product = typeof first?.price?.product === 'string' ? first.price.product : first?.price?.product?.id;
      if (!first || !product) throw new PaymentProviderError('The subscription has no item to change.');
      // A subscription item's price_data names an existing product (Checkout's names product_data).
      const data = priceData(planId, amountMinor, currency, period, 'items[0]');
      delete data['items[0][price_data][product_data][name]'];
      await call('POST', `/v1/subscriptions/${subscriptionRef}`, { 'items[0][id]': first.id, ...data, 'items[0][price_data][product]': product, proration_behavior: 'create_prorations', 'metadata[plan_id]': planId });
    },
  };
}
