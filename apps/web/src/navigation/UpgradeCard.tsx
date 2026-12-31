import type { SubscriptionPlan } from '@nextkin/shared/models';
import Link from 'next/link';

import { cn } from '@/lib/cn';
import { PRO_ON_SALE } from '@/lib/sales';
import { PRO_SUMMARY } from '@/features/settings/billingLibrary';
import { CollapseFade } from '@/ui/CollapseFade';
import { NavUpgradeIllustration } from '@/ui/illustrations';
import { buttonClass } from '@/ui/Button';
import { RailTooltip } from '@/ui/RailTooltip';

import { NavGlyph } from './NavGlyph';

/**
 * Settings → Billing & plan, where both plans are laid out. It pointed at `/upgrade`, a
 * coming-soon page that sends the user back to Billing (audit ST-08).
 */
const UPGRADE_HREF = '/settings?tab=billing' as never;

/**
 * The plan, where the sidebar shows it. Free gets the pitch; Pro gets a quiet "Pro plan" row to
 * Billing & plan, since telling a Pro user to upgrade to Pro is wrong (owner, 2026-12-02). While Pro
 * isn't on sale (`PRO_ON_SALE`) Free gets nothing. Nothing
 * until the subscription loads, so a Pro user never sees the pitch flash first.
 *
 * `collapsed` is the rail as React knows it: tab order and the tooltip. The look is `rail:` CSS.
 */
export function UpgradeCard({
  collapsed,
  plan,
}: {
  collapsed: boolean;
  plan: SubscriptionPlan | undefined;
}) {
  if (plan === undefined) return null;
  if (plan === 'pro') return <ProPlanRow collapsed={collapsed} />;
  if (!PRO_ON_SALE) return null;
  return (
    <div className="w-full">
      {/* Collapsed: the icon itself is "Upgrade to Pro". Kept as a real, always-present link
          (rather than swapped in) so the cross-fade against the expanded card below animates —
          `inert` takes it out of tab order and the accessibility tree while the panel is open. */}
      <CollapseFade axis="vertical" open="rail" inert={collapsed ? undefined : true}>
        <RailTooltip label="Upgrade to Pro" enabled={collapsed}>
          <Link
            href={UPGRADE_HREF}
            aria-label="Upgrade to Pro"
            tabIndex={collapsed ? undefined : -1}
            // `mx-auto` unconditionally: this Link is only ever visible while its own CollapseFade
            // is open (collapsed=true), so it never needs to differ by state the way the header's
            // logo button does — it just always centres in whatever width its row currently has,
            // matching every other rail icon's position on the same hit-target column.
            className="mx-auto flex size-10 items-center justify-center rounded-md transition-colors duration-press ease-standard hover:bg-surface-paid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            {/* Through `NavGlyph`, so the crown is the same width as every rail icon above it. */}
            <NavGlyph Icon={NavUpgradeIllustration} />
          </Link>
        </RailTooltip>
      </CollapseFade>

      {/* Expanded: the informational card, with its own separate CTA link. `inert` while the
          rail is collapsed for the same reason as above. */}
      <CollapseFade axis="vertical" open="panel" inert={collapsed ? true : undefined}>
        {/* Pro and upgrade wear the paid colour, never the product's indigo, so this card no longer
            reads as one more primary action (owner, 2026-11-12; redesign R4, audit SH-07). */}
        <div className="flex w-[200px] flex-col gap-2.5 rounded-lg border border-border-paid bg-surface-paid p-3">
          <div className="flex gap-2">
            {/* 711:2 draws the crown 22 wide against the rows' 24, so it sits a step under them. */}
            <span className="mt-0.5 shrink-0">
              <NavUpgradeIllustration className="h-auto w-9" />
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="text-body-m font-semibold text-text-paid">Upgrade to Pro</span>
              {/* What gives way on a short window (`short` in theme.css): the rows above need the
                  room more than this line does, and the title and button still say what it is. */}
              <span className="text-micro text-text-tertiary short:hidden">{PRO_SUMMARY}</span>
            </div>
          </div>
          <Link
            href={UPGRADE_HREF}
            tabIndex={collapsed ? -1 : undefined}
            className={cn(buttonClass({ variant: 'paid', size: 'sm' }), 'h-8 w-full text-body-s')}
          >
            Upgrade Now
          </Link>
        </div>
      </CollapseFade>
    </div>
  );
}

/**
 * Pro's row (spec-derived, no board): the crown and "Pro plan" in the paid colour, on a nav row's
 * height, so it reads as status rather than a pitch. The rail keeps the crown alone, named.
 */
function ProPlanRow({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="w-full">
      <CollapseFade axis="vertical" open="rail" inert={collapsed ? undefined : true}>
        <RailTooltip label="Pro plan" enabled={collapsed}>
          <Link
            href={UPGRADE_HREF}
            aria-label="Pro plan"
            tabIndex={collapsed ? undefined : -1}
            className="mx-auto flex size-10 items-center justify-center rounded-md transition-colors duration-press ease-standard hover:bg-surface-paid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            <NavGlyph Icon={NavUpgradeIllustration} />
          </Link>
        </RailTooltip>
      </CollapseFade>

      <CollapseFade axis="vertical" open="panel" inert={collapsed ? true : undefined}>
        <Link
          href={UPGRADE_HREF}
          tabIndex={collapsed ? -1 : undefined}
          className="flex h-(--nav-row) w-[200px] items-center gap-3 rounded-md border border-border-paid bg-surface-paid px-2.5 transition-colors duration-press ease-standard hover:border-action-paid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          <NavGlyph Icon={NavUpgradeIllustration} />
          <span className="flex-1 text-body-m font-semibold text-text-paid">Pro plan</span>
          <span className="text-body-s font-medium text-text-tertiary">Manage</span>
        </Link>
      </CollapseFade>
    </div>
  );
}
