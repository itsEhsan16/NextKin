import type { Route } from 'next';

/**
 * Whether Pro can be bought on the web. While it can't, nothing offers it: the sidebar's pitch, the
 * offer popups, the "Upgrade" button in Billing and the landing page's all wait for the checkout page
 * (`toreview.md` §321). Renewing or cancelling a plan someone already has is not selling.
 */
export const PRO_ON_SALE: boolean = false;

/** Where a used-up limit points: the plans once they're sold, until then the plan and its reset. */
export const PLANS_LINK: { href: Route; label: string } = PRO_ON_SALE
  ? { href: '/upgrade', label: 'See Pro plans' }
  : { href: '/settings?tab=billing' as Route, label: 'See your plan' };
