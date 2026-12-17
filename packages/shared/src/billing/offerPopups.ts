import type { BillingCurrency, Plan, Subscription } from '../models';
import { PLAN_FEATURES } from '../models';

/**
 * The offer popups (Figma For-Next-Kin "Offer popups 2026-12", toreview §301): three moments that
 * open a small popup instead of the whole plan page. Both apps draw the same words from here; each
 * app owns its look, where the popup opens, and what its buttons do.
 *
 * - `renewal`: Pro, cancelled, the paid period ends within three days. The button undoes the
 *   cancel. There is no discount: the backend has no coupons yet, so the board's "$12 next month"
 *   is not offered. The popup quotes the plan's real price.
 * - `limit`: Free, this month's resume generations are used up. The card shows Pro's quota, never
 *   a price, so it may show on Android too (storePolicy.ts), with "See plans".
 * - `yearly`: Free, a good run (two generations or more) and not yet at the cap. It shows the yearly
 *   price and the real saving. It never shows where nothing can be sold.
 *
 * Each popup shows at most once (its `key`), and never within a day of another one.
 */

export type OfferKind = 'renewal' | 'limit' | 'yearly';
export type OfferChipTone = 'warning' | 'brand' | 'success';

export type OfferPopup = {
  /** Once shown, this key never shows again. */
  key: string;
  kind: OfferKind;
  /** The Pro card in the envelope. */
  card: { value: string; sub: string; chip: { label: string; tone: OfferChipTone } };
  title: string;
  body: string;
  cta: string;
  /** The way out: "Not now", "Maybe later". */
  dismiss: string;
};

/** What the device remembers: the keys already shown, and when the last popup opened. */
export type OfferSeen = { keys: string[]; lastAt: number | null };

export const OFFER_STORAGE_KEY = 'nk.offerPopups.v1';
export const EMPTY_OFFER_SEEN: OfferSeen = { keys: [], lastAt: null };
/** No two popups within a day of each other. */
export const OFFER_GAP_MS = 24 * 60 * 60 * 1000;
/** The renewal popup opens this many days before a cancelled plan ends, or fewer. */
export const RENEWAL_WINDOW_DAYS = 3;
/** "A good run": this many generations this month, below the cap. */
export const YEARLY_AFTER_GENERATIONS = 2;

const DAY_MS = 24 * 60 * 60 * 1000;
const SYMBOL: Record<BillingCurrency, string> = { USD: '$', EUR: '€', AUD: 'A$', INR: '₹' };
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "$19", "$9.08", "$1,099". Whole amounts lose their cents. */
export function formatOfferMoney(amount: number, currency: BillingCurrency): string {
  const fixed = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  const [whole = fixed, cents] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${SYMBOL[currency]}${grouped}${cents ? `.${cents}` : ''}`;
}

/** "20 December", in UTC, which is how the server dates the period. */
function dayMonth(iso: string): string {
  const date = new Date(iso);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/** Pro's monthly generations, read from the comparison table ("100 / month"). */
export function proGenerationLimit(): number {
  const row = PLAN_FEATURES.find((feature) => feature.key === 'generations');
  return Number.parseInt(row?.pro ?? '', 10) || 100;
}

/** Yearly against twelve months, rounded down so the claim is never overstated. */
export function yearlySavingPercent(monthly: Plan, annual: Plan): number {
  const full = monthly.price.amount * 12;
  if (full <= 0) return 0;
  return Math.floor((1 - annual.price.amount / full) * 100);
}

function renewalOffer(subscription: Subscription, plans: Plan[], now: Date): OfferPopup | null {
  if (subscription.plan !== 'pro' || !subscription.cancelAtPeriodEnd || !subscription.renewsAt)
    return null;
  const endsAt = Date.parse(subscription.renewsAt);
  if (Number.isNaN(endsAt)) return null;
  const daysLeft = Math.ceil((endsAt - now.getTime()) / DAY_MS);
  if (daysLeft < 1 || daysLeft > RENEWAL_WINDOW_DAYS) return null;
  const plan = plans.find((candidate) => candidate.id === (subscription.planId ?? 'pro_monthly'));
  if (!plan || plan.price.amount <= 0) return null;
  const price = formatOfferMoney(plan.price.amount, plan.price.currency);
  const per = plan.price.period === 'year' ? 'a year' : 'a month';
  const when = daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`;
  return {
    key: `renewal:${subscription.renewsAt}`,
    kind: 'renewal',
    card: {
      value: `${price}${plan.price.period === 'year' ? '/yr' : '/mo'}`,
      sub: `Your plan ends on ${dayMonth(subscription.renewsAt)}`,
      chip: {
        label: daysLeft === 1 ? 'Ends tomorrow' : `Ends in ${daysLeft} days`,
        tone: 'warning',
      },
    },
    title: `Your Pro plan ends ${when}`,
    body: `Keep Pro and it carries on at ${price} ${per}. You can cancel again any time.`,
    cta: 'Keep Pro',
    dismiss: 'Not now',
  };
}

function limitOffer(subscription: Subscription, canSell: boolean): OfferPopup | null {
  const { generationsUsed: used, generationsLimit: limit, resetsAt } = subscription.usage;
  if (subscription.plan !== 'free' || limit <= 0 || used < limit) return null;
  const resets = resetsAt ? ` and starts again on ${dayMonth(resetsAt)}` : '';
  return {
    // Once a month: the reset date names the month, or the current month when there is none.
    key: `limit:${resetsAt ?? 'month'}`,
    kind: 'limit',
    card: {
      value: String(proGenerationLimit()),
      sub: 'resume generations a month',
      chip: { label: `${Math.min(used, limit)} of ${limit} used`, tone: 'brand' },
    },
    title: 'You’ve used this month’s resume generations',
    body: `Free gives ${limit} a month${resets}. Pro gives ${proGenerationLimit()}, plus unlimited cover letters.`,
    cta: canSell ? 'See Pro' : 'See plans',
    dismiss: 'Maybe later',
  };
}

function yearlyOffer(subscription: Subscription, plans: Plan[]): OfferPopup | null {
  const { generationsUsed: used, generationsLimit: limit } = subscription.usage;
  if (subscription.plan !== 'free' || used < YEARLY_AFTER_GENERATIONS || used >= limit) return null;
  const monthly = plans.find((plan) => plan.id === 'pro_monthly');
  const annual = plans.find((plan) => plan.id === 'pro_annual');
  if (!monthly || !annual || annual.price.amount <= 0) return null;
  const saving = yearlySavingPercent(monthly, annual);
  if (saving <= 0) return null;
  const currency = annual.price.currency;
  // Cents only on a small figure ("$9.08"); a large one reads whole ("₹667").
  const monthly12 = annual.price.amount / 12;
  const perMonth = formatOfferMoney(
    monthly12 >= 100 ? Math.round(monthly12) : Math.round(monthly12 * 100) / 100,
    currency,
  );
  const yearly = formatOfferMoney(annual.price.amount, currency);
  // The yearly SKU stays one yearly charge on the card: a "/mo" figure would name a price nothing
  // ever bills (the plan page's rule, upgradeCopy.ts). The monthly figure is said as "From".
  return {
    key: 'yearly',
    kind: 'yearly',
    card: {
      value: `${yearly}/yr`,
      sub: `From ${perMonth} a month, billed yearly`,
      chip: { label: `Save ${saving}%`, tone: 'success' },
    },
    title: `Save ${saving}% with Pro yearly`,
    body: `Everything in Pro for ${yearly} a year, ${saving}% less than paying monthly. Cancel any time.`,
    cta: 'Get Pro yearly',
    dismiss: 'Not now',
  };
}

export type PickOfferInput = {
  subscription: Subscription;
  plans: Plan[];
  now: Date;
  seen: OfferSeen;
  /** False on Android: no price may show and nothing may be bought (storePolicy.ts). */
  canSell: boolean;
};

/** The one popup to open now, or null. Renewal first, then the limit, then the yearly saving. */
export function pickOfferPopup({
  subscription,
  plans,
  now,
  seen,
  canSell,
}: PickOfferInput): OfferPopup | null {
  if (seen.lastAt != null && now.getTime() - seen.lastAt < OFFER_GAP_MS) return null;
  const candidates = [
    canSell ? renewalOffer(subscription, plans, now) : null,
    limitOffer(subscription, canSell),
    canSell ? yearlyOffer(subscription, plans) : null,
  ];
  return candidates.find((offer) => offer != null && !seen.keys.includes(offer.key)) ?? null;
}

/** Records that `key` opened at `now`. */
export function markOfferSeen(seen: OfferSeen, key: string, now: Date): OfferSeen {
  return { keys: seen.keys.includes(key) ? seen.keys : [...seen.keys, key], lastAt: now.getTime() };
}
