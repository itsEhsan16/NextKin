'use client';

import type { OfferChipTone, OfferPopup as Offer } from '@nextkin/shared/billing/offerPopups';

import { cn } from '@/lib/cn';
import { Button } from '@/ui/Button';
import {
  Dialog,
  DialogClose,
  DialogCloseButton,
  DialogDescription,
  DialogTitle,
} from '@/ui/Dialog';
import { Tag, type TagTone } from '@/ui/Tag';

/**
 * One offer popup (Figma For-Next-Kin "Offer popups 2026-12", boards W1–W3, toreview §301): a Pro
 * card tucked into an envelope, the title and line under it, then "Not now" beside the offer. The
 * words come from `pickOfferPopup`; the host decides when it opens and what the button does.
 */
const CHIP_TONE: Record<OfferChipTone, TagTone> = {
  warning: 'warning',
  brand: 'brand',
  success: 'success',
};

/** The envelope: the card rises out of a white pocket with a soft curved lip. */
function OfferHero({ offer }: { offer: Offer }) {
  return (
    <div
      aria-hidden
      className="relative h-55 shrink-0 overflow-hidden bg-linear-to-b from-brand-100 to-surface-brand max-sm:h-48"
    >
      <svg
        viewBox="0 0 480 220"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full fill-brand-200"
      >
        <path d="M0 110 L96 92 L96 220 L0 220 Z" />
        <path d="M480 110 L384 92 L384 220 L480 220 Z" />
      </svg>
      <div className="absolute inset-x-1/7 top-5.5 h-47.5 rounded-xl border-2 border-neutral-0 bg-linear-135 from-neutral-0 to-brand-200 shadow-popover">
        <div className="flex items-center justify-between px-5 pt-4">
          <span className="flex items-center gap-2.5 text-body-l font-bold text-neutral-900">
            <span className="size-2.5 rotate-45 rounded-xs bg-brand-600" />
            Pro
          </span>
          <Tag
            tone={CHIP_TONE[offer.card.chip.tone]}
            shape="pill"
            className="text-caption-m font-semibold"
          >
            {offer.card.chip.label}
          </Tag>
        </div>
        <p className="mt-2 text-center text-display-l font-bold text-neutral-900">
          {offer.card.value}
        </p>
        <p className="mt-0.5 text-center text-body-s font-medium text-neutral-600">
          {offer.card.sub}
        </p>
      </div>
      <svg viewBox="0 0 480 220" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <path d="M0 158 Q240 116 480 158 L480 220 L0 220 Z" className="fill-surface-raised" />
        <path
          d="M0 158 Q240 116 480 158"
          fill="none"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
          className="stroke-brand-200"
        />
      </svg>
    </div>
  );
}

export type OfferPopupProps = {
  offer: Offer | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAccept: () => void;
  /** The button's work is under way (undoing a cancel). */
  busy?: boolean;
};

export function OfferPopup({ offer, open, onOpenChange, onAccept, busy = false }: OfferPopupProps) {
  return (
    <Dialog
      open={open && offer != null}
      onOpenChange={onOpenChange}
      size="sm"
      className="rounded-3xl"
    >
      {offer && (
        <>
          <OfferHero offer={offer} />
          <DialogCloseButton className="top-4 right-4 bg-surface-raised/75" />
          <div className="flex flex-col items-center gap-2 px-8 pt-1 pb-7 text-center max-sm:px-6">
            <DialogTitle className="text-h2 font-bold text-balance text-text-primary">
              {offer.title}
            </DialogTitle>
            <DialogDescription className="text-body-l text-pretty text-text-secondary">
              {offer.body}
            </DialogDescription>
            <div className={cn('mt-4 grid w-full grid-cols-2 gap-3 max-sm:grid-cols-1')}>
              <DialogClose asChild>
                <Button variant="secondary" size="lg" className="max-sm:order-2">
                  {offer.dismiss}
                </Button>
              </DialogClose>
              <Button variant="paid" size="lg" loading={busy} onClick={onAccept}>
                {offer.cta}
              </Button>
            </div>
          </div>
        </>
      )}
    </Dialog>
  );
}
