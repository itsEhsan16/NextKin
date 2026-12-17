import type { Plan } from '../../models';

/**
 * NextKin V2 spec §13.2 — the three purchasable SKUs behind the plan screen (plan phase 9F).
 * No artboard draws it, so the shape comes from `Plan` and the entitlements from `PLAN_FEATURES`
 * (§13.3); every blurb below is a restatement of a row in that table, never a new promise.
 *
 * The backend's USD price book (`seed/reference.ts`) and the landing page's prices: $19 a month,
 * $109 a year. The mock used rupees until the owner said "No INR pricing" (2026-12-17,
 * toreview §301); salaries elsewhere in the mock still speak rupees, which is fine: they are the
 * jobs' own figures, not ours.
 *
 * The annual saving is arithmetic, not marketing: 19 × 12 = 228 a year against 109 is a saving of
 * 119, or 52.2%. The badge rounds *down* to 52 so the claim is never overstated.
 */
export const plansFixture: Plan[] = [
  {
    id: 'free',
    tier: 'free',
    name: 'Free',
    price: { amount: 0, currency: 'USD', period: 'month' },
    blurb: 'Three resume generations a month, with clean PDF export and no watermark.',
  },
  {
    id: 'pro_monthly',
    tier: 'pro',
    name: 'Pro monthly',
    price: { amount: 19, currency: 'USD', period: 'month' },
    blurb: 'Higher caps, DOCX export and a priority generation queue. Cancel any time.',
  },
  {
    id: 'pro_annual',
    tier: 'pro',
    name: 'Pro annual',
    price: { amount: 109, currency: 'USD', period: 'year' },
    badge: 'Save 52%',
    blurb: 'The same Pro, paid once a year instead of twelve times.',
  },
];
