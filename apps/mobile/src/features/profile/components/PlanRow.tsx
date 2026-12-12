import PlanMarkIcon from '../../../../assets/icons/profile/plan-mark.svg';
import { SUBSCRIPTION_PLAN_LABEL, type Subscription } from '@/data/models';
import { upgradeLinkLabel } from '@/features/billing/storePolicy';
import { ListRow, type ListRowArt } from '@/ui/ListRow';

export type PlanRowProps = {
  subscription: Subscription;
  /**
   * Called with nothing. The card names no limit, so the plans page opens without a reason; the
   * press event once rode through to `openUpgrade(reason?)` and arrived as the reason (§85).
   */
  onUpgrade: () => void;
};

/** The plan mark, at the size of the other illustrated rows in the group. */
const PLAN_ART = { Icon: PlanMarkIcon, w: 36, h: 36 * (40.5294 / 39) } satisfies ListRowArt;

/**
 * The plan as the first row of the Account group (UX audit P1): its name, "Upgrade" on the free
 * plan, and the usage read out to a screen reader. The plans page shows the usage in full. It was
 * a card of its own between the completeness and the rows (Figma 95:2430).
 */
export function PlanRow({ subscription, onUpgrade }: PlanRowProps) {
  const { usage } = subscription;
  const summary = `${usage.resumesUsed} of ${usage.resumesLimit} resumes · ${usage.aiCreditsLeft} AI credits left`;
  const plan = SUBSCRIPTION_PLAN_LABEL[subscription.plan];
  return (
    <ListRow
      art={PLAN_ART}
      label={plan}
      {...(subscription.plan === 'free' ? { value: upgradeLinkLabel() } : {})}
      accessibilityLabel={`${plan}, ${summary}`}
      accessibilityHint="Opens the plans page"
      // Wrapped, so the press event is never handed on as an argument.
      onPress={() => onUpgrade()}
    />
  );
}
