import { describe, expect, it } from 'vitest';

import { createStripeProvider } from '../src/payments/stripe';

/**
 * The Stripe adapter's reading of webhook payloads (X-13). Stripe sends a webhook in its endpoint's
 * API version, so both the pinned 2024-06-20 shapes and the 2025 ("basil") shapes must map to the
 * same events. No network: `interpret` is pure.
 */
const NOW = Date.parse('2026-12-17T10:00:00Z');
const stripe = createStripeProvider({ apiBase: 'https://api.stripe.com', secretKey: 'sk_test_x', webhookSecret: 'whsec_x', now: () => NOW, fetch: () => Promise.reject(new Error('no network')) });
const ev = (type: string, object: Record<string, unknown>) => ({ id: 'evt_1', type, data: { object } });

describe('Stripe interpret', () => {
  it('reads a completed checkout and dates the period a cycle ahead, not at the session expiry', () => {
    const e = stripe.interpret(ev('checkout.session.completed', { client_reference_id: 'acct_1', metadata: { plan_id: 'pro_annual' }, subscription: 'sub_1', customer: 'cus_1', currency: 'eur', expires_at: NOW / 1000 + 86_400, customer_details: { address: { country: 'DE' } } }));
    expect(e).toEqual({ type: 'checkout.completed', billingAccountId: 'acct_1', planId: 'pro_annual', customerRef: 'cus_1', subscriptionRef: 'sub_1', currentPeriodEnd: '2027-12-17T10:00:00.000Z', currency: 'EUR', country: 'DE' });
  });

  it('reads subscription.created like updated, with the period end on the items (basil)', () => {
    const end = NOW / 1000 + 30 * 86_400;
    const e = stripe.interpret(ev('customer.subscription.created', { id: 'sub_1', status: 'active', cancel_at_period_end: false, pause_collection: null, metadata: { plan_id: 'pro_monthly' }, items: { data: [{ current_period_end: end }] } }));
    expect(e).toMatchObject({ type: 'subscription.updated', subscriptionRef: 'sub_1', status: 'active', currentPeriodEnd: new Date(end * 1000).toISOString(), planId: 'pro_monthly' });
  });

  it('reads invoice.paid in the pinned shape and in the basil shape', () => {
    const old = stripe.interpret(ev('invoice.paid', { id: 'in_1', subscription: 'sub_1', payment_intent: 'pi_1', amount_paid: 1900, tax: 303, currency: 'eur', created: NOW / 1000 }));
    expect(old).toMatchObject({ type: 'invoice.paid', subscriptionRef: 'sub_1', paymentRef: 'pi_1', amountMinor: 1900, taxMinor: 303, currency: 'EUR' });
    const basil = stripe.interpret(ev('invoice.paid', { id: 'in_2', parent: { subscription_details: { subscription: 'sub_2' } }, amount_paid: 1900, total_taxes: [{ amount: 200 }, { amount: 103 }], currency: 'aud', created: NOW / 1000 }));
    expect(basil).toMatchObject({ type: 'invoice.paid', subscriptionRef: 'sub_2', taxMinor: 303, currency: 'AUD' });
  });

  it('ignores a zero invoice and reads a failed one in either shape', () => {
    expect(stripe.interpret(ev('invoice.paid', { id: 'in_0', subscription: 'sub_1', amount_paid: 0, currency: 'usd' }))).toEqual({ type: 'ignored', providerType: 'invoice.paid' });
    expect(stripe.interpret(ev('invoice.payment_failed', { parent: { subscription_details: { subscription: 'sub_3' } } }))).toEqual({ type: 'invoice.payment_failed', subscriptionRef: 'sub_3' });
  });

  it('reads the card a charge used, and skips brands the app cannot show', () => {
    const card = (brand: string) => ev('charge.succeeded', { id: 'ch_1', customer: 'cus_1', payment_method_details: { card: { brand, last4: '4242', exp_month: 4, exp_year: 2030 } } });
    expect(stripe.interpret(card('visa'))).toEqual({ type: 'card.updated', customerRef: 'cus_1', card: { brand: 'visa', last4: '4242', expMonth: 4, expYear: 2030 } });
    expect(stripe.interpret(card('discover'))).toEqual({ type: 'ignored', providerType: 'charge.succeeded' });
  });
});
