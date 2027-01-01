import {
  EMPTY_OFFER_SEEN,
  markOfferSeen,
  OFFER_STORAGE_KEY,
  pickOfferPopup,
  type OfferPopup,
  type OfferSeen,
} from '@nextkin/shared/billing/offerPopups';
import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';

import { usePlans, useResumeSubscription, useSubscription } from '@/data/queries';
import { storage } from '@/lib';
import { TAB_PATHS, useGuardedRouter, useTabPrompt } from '@/navigation';
import { Dialog } from '@/ui/Dialog';
import { showActionFailed, showAppToast } from '@/ui/Toast';

import { OfferPopupBody, OfferPopupClose } from './components/OfferPopupBody';
import { sellsInApp } from './storePolicy';

/** A moment after the tab settles, so the popup never lands on a page still drawing. */
export const OFFER_OPEN_DELAY_MS = 1500;
export const OFFER_KEPT = 'Pro carries on. Nothing changes.';

/**
 * At most one offer popup a session (toreview §301), hosted over the tab bar like Home's other
 * dialogs so its scrim dims the chrome. `pickOfferPopup` decides which one; the device remembers
 * it, so the same one never opens twice and none opens within a day of another. On Android only
 * the limit popup can open, and it sends the reader to the plans without a price (storePolicy.ts).
 */
export function OfferPopupHost() {
  const pathname = usePathname();
  const router = useGuardedRouter();
  const { data: subscription } = useSubscription();
  const { data: plans } = usePlans();
  const resume = useResumeSubscription();
  const [offer, setOffer] = useState<OfferPopup | null>(null);
  const [open, setOpen] = useState(false);

  const claim = useTabPrompt((state) => state.claim);
  const release = useTabPrompt((state) => state.release);
  // Another pop-up has the floor: this one takes its turn after it.
  const taken = useTabPrompt((state) => state.showing !== null);

  const onTab = TAB_PATHS.includes(pathname);

  useEffect(() => {
    if (offer || taken || !onTab || !subscription || !plans) return;
    const timer = setTimeout(() => {
      const now = new Date();
      const seen = storage.get<OfferSeen>(OFFER_STORAGE_KEY) ?? EMPTY_OFFER_SEEN;
      const next = pickOfferPopup({ subscription, plans, now, seen, canSell: sellsInApp() });
      if (!next || !claim('offer')) return;
      storage.set(OFFER_STORAGE_KEY, markOfferSeen(seen, next.key, now));
      setOffer(next);
      setOpen(true);
    }, OFFER_OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [claim, offer, onTab, plans, subscription, taken]);

  useEffect(() => {
    if (!open) release('offer');
  }, [open, release]);
  useEffect(() => () => release('offer'), [release]);

  const dismiss = () => {
    if (!resume.isPending) setOpen(false);
  };

  const accept = () => {
    if (!offer) return;
    if (offer.kind === 'renewal') {
      resume.mutate(undefined, {
        onSuccess: () => {
          setOpen(false);
          showAppToast(OFFER_KEPT);
        },
        onError: showActionFailed,
      });
      return;
    }
    setOpen(false);
    router.push(
      offer.kind === 'limit'
        ? { pathname: '/upgrade', params: { reason: 'generations' } }
        : { pathname: '/upgrade' },
    );
  };

  if (!offer) return null;
  return (
    <Dialog
      open={open}
      onClose={dismiss}
      accessibilityLabel={offer.title}
      below={<OfferPopupClose onPress={dismiss} />}
    >
      <OfferPopupBody offer={offer} busy={resume.isPending} onAccept={accept} onDismiss={dismiss} />
    </Dialog>
  );
}
