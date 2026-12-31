'use client';

import {
  EMPTY_OFFER_SEEN,
  markOfferSeen,
  OFFER_STORAGE_KEY,
  pickOfferPopup,
  type OfferPopup as Offer,
  type OfferSeen,
} from '@nextkin/shared/billing/offerPopups';
import { usePlans, useResumeSubscription, useSubscription } from '@nextkin/shared/queries';
import type { Route } from 'next';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { PRO_ON_SALE } from '@/lib/sales';
import { storage } from '@/lib/storage';
import { showToast } from '@/lib/toast';

import { OfferPopup } from './OfferPopup';

/** Where the plan is changed today: checkout has no client yet, so the sidebar's card goes here too. */
const PLAN_HREF = '/settings?tab=billing' as Route;

/**
 * Pages that never open an offer: the plan page itself, and the flows, where a popup would cut
 * into work the reader is doing.
 */
const QUIET = ['/settings', '/create', '/onboarding', '/upgrade', '/jd', '/interview'];

/** A moment after the page settles, so the popup never lands on a page still drawing. */
export const OFFER_OPEN_DELAY_MS = 1500;

/**
 * Opens at most one offer popup a session (toreview §301). `pickOfferPopup` decides which, and the
 * device remembers it so the same one never opens twice and none opens within a day of another.
 */
export function OfferPopupHost() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: subscription } = useSubscription();
  const { data: plans } = usePlans();
  const resume = useResumeSubscription();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [open, setOpen] = useState(false);

  const quiet = QUIET.some((path) => pathname === path || pathname?.startsWith(`${path}/`));

  useEffect(() => {
    if (offer || quiet || !subscription || !plans) return;
    const timer = setTimeout(() => {
      // Another popup (profile sync, consent) has the floor.
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const now = new Date();
      const seen = storage.get<OfferSeen>(OFFER_STORAGE_KEY) ?? EMPTY_OFFER_SEEN;
      const next = pickOfferPopup({ subscription, plans, now, seen, canSell: PRO_ON_SALE });
      if (!next) return;
      storage.set(OFFER_STORAGE_KEY, markOfferSeen(seen, next.key, now));
      setOffer(next);
      setOpen(true);
    }, OFFER_OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [offer, quiet, subscription, plans]);

  const accept = () => {
    if (!offer) return;
    if (offer.kind === 'renewal') {
      resume.mutate(undefined, {
        onSuccess: () => {
          setOpen(false);
          showToast('Pro carries on. Nothing changes.');
        },
        onError: () => showToast('Couldn’t keep Pro. Try again from Settings.', { tone: 'error' }),
      });
      return;
    }
    setOpen(false);
    router.push(PLAN_HREF);
  };

  return (
    <OfferPopup
      offer={offer}
      open={open}
      onOpenChange={(next) => !resume.isPending && setOpen(next)}
      onAccept={accept}
      busy={resume.isPending}
    />
  );
}
