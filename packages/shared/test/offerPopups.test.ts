import { describe, expect, it } from 'vitest';

import {
  EMPTY_OFFER_SEEN,
  formatOfferMoney,
  markOfferSeen,
  OFFER_GAP_MS,
  pickOfferPopup,
  type PickOfferInput,
} from '../src/billing/offerPopups';
import type { Plan, Subscription } from '../src/models';

/** The offer popups (toreview §301): which one opens, with what words, and how often. Synthetic. */

const plans: Plan[] = [
  {
    id: 'free',
    tier: 'free',
    name: 'Free',
    price: { amount: 0, currency: 'USD', period: 'month' },
    blurb: '',
  },
  {
    id: 'pro_monthly',
    tier: 'pro',
    name: 'Pro monthly',
    price: { amount: 19, currency: 'USD', period: 'month' },
    blurb: '',
  },
  {
    id: 'pro_annual',
    tier: 'pro',
    name: 'Pro annual',
    price: { amount: 109, currency: 'USD', period: 'year' },
    blurb: '',
  },
];

const NOW = new Date('2026-12-17T10:00:00Z');

function sub(patch: Partial<Subscription> = {}, used = 0): Subscription {
  return {
    plan: 'free',
    status: 'active',
    usage: {
      generationsUsed: used,
      generationsLimit: 3,
      coverLettersUsed: 0,
      coverLettersLimit: 1,
      resumesUsed: 0,
      resumesLimit: 2,
      aiCreditsLeft: 5,
      resetsAt: '2027-01-01T00:00:00Z',
    },
    ...patch,
  };
}

const input = (subscription: Subscription, more: Partial<PickOfferInput> = {}): PickOfferInput => ({
  subscription,
  plans,
  now: NOW,
  seen: EMPTY_OFFER_SEEN,
  canSell: true,
  ...more,
});

const cancelledPro = (endsAt: string) =>
  sub({ plan: 'pro', planId: 'pro_monthly', cancelAtPeriodEnd: true, renewsAt: endsAt });

describe('pickOfferPopup', () => {
  it('offers to keep a cancelled Pro plan in its last three days, at the real price', () => {
    const offer = pickOfferPopup(input(cancelledPro('2026-12-20T09:00:00Z')));
    expect(offer?.kind).toBe('renewal');
    expect(offer?.title).toBe('Your Pro plan ends in 3 days');
    expect(offer?.card.value).toBe('$19/mo');
    expect(offer?.card.chip.label).toBe('Ends in 3 days');
    expect(offer?.body).toBe(
      'Keep Pro and it carries on at $19 a month. You can cancel again any time.',
    );
    expect(offer?.cta).toBe('Keep Pro');
  });

  it('says tomorrow on the last day, and nothing earlier than three days or after the end', () => {
    expect(pickOfferPopup(input(cancelledPro('2026-12-18T09:00:00Z')))?.title).toBe(
      'Your Pro plan ends tomorrow',
    );
    expect(pickOfferPopup(input(cancelledPro('2026-12-25T09:00:00Z')))).toBeNull();
    expect(pickOfferPopup(input(cancelledPro('2026-12-16T09:00:00Z')))).toBeNull();
  });

  it('leaves a Pro plan that renews alone', () => {
    expect(
      pickOfferPopup(input(sub({ plan: 'pro', renewsAt: '2026-12-18T09:00:00Z' }))),
    ).toBeNull();
  });

  it('shows Pro’s quota, not a price, when Free’s generations run out', () => {
    const offer = pickOfferPopup(input(sub({}, 3)));
    expect(offer?.kind).toBe('limit');
    expect(offer?.card).toEqual({
      value: '100',
      sub: 'resume generations a month',
      chip: { label: '3 of 3 used', tone: 'brand' },
    });
    expect(offer?.body).toBe(
      'Free gives 3 a month and starts again on 1 January. Pro gives 100, plus unlimited cover letters.',
    );
    expect(offer?.cta).toBe('See Pro');
  });

  it('keeps the limit popup on Android, with “See plans”, and drops the others', () => {
    expect(pickOfferPopup(input(sub({}, 3), { canSell: false }))?.cta).toBe('See plans');
    expect(pickOfferPopup(input(sub({}, 2), { canSell: false }))).toBeNull();
    expect(
      pickOfferPopup(input(cancelledPro('2026-12-20T09:00:00Z'), { canSell: false })),
    ).toBeNull();
  });

  it('offers yearly after a good run, as one yearly charge with the rounded-down saving', () => {
    const offer = pickOfferPopup(input(sub({}, 2)));
    expect(offer?.kind).toBe('yearly');
    // 19 × 12 = 228 against 109: 52.2%, said as 52.
    expect(offer?.title).toBe('Save 52% with Pro yearly');
    expect(offer?.card.value).toBe('$109/yr');
    expect(offer?.card.sub).toBe('From $9.08 a month, billed yearly');
    expect(pickOfferPopup(input(sub({}, 1)))).toBeNull();
  });

  it('shows each popup once, and none within a day of the last', () => {
    const shown = markOfferSeen(EMPTY_OFFER_SEEN, 'yearly', NOW);
    expect(pickOfferPopup(input(sub({}, 2), { seen: { ...shown, lastAt: null } }))).toBeNull();
    const later = new Date(NOW.getTime() + OFFER_GAP_MS - 1);
    expect(pickOfferPopup(input(sub({}, 3), { seen: shown, now: later }))).toBeNull();
    const nextDay = new Date(NOW.getTime() + OFFER_GAP_MS);
    expect(pickOfferPopup(input(sub({}, 3), { seen: shown, now: nextDay }))?.kind).toBe('limit');
  });
});

describe('formatOfferMoney', () => {
  it('drops whole cents and groups thousands', () => {
    expect(formatOfferMoney(19, 'USD')).toBe('$19');
    expect(formatOfferMoney(9.08, 'USD')).toBe('$9.08');
    expect(formatOfferMoney(1099, 'AUD')).toBe('A$1,099');
  });
});
