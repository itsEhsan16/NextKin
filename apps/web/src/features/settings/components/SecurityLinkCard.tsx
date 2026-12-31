import { AccountCard } from '@/features/account/components/AccountCard';
import { buttonClass } from '@/ui/Button';
import { SettingsSecurityIllustration } from '@/ui/illustrations';
import { ArrowRight } from '@/ui/lineIcons';

/**
 * Where the signed-in devices are, and password and two-factor once they work (redesign R7b, audit ST-03): they used to
 * render in Account, again in Security, and a third time in Privacy. Security owns them; the other
 * sections point there.
 */
export function SecurityLinkCard({ onOpen }: { onOpen: () => void }) {
  return (
    <AccountCard
      Art={SettingsSecurityIllustration}
      title="Signed-in devices"
      description="See where you're signed in, and sign out of other devices."
      action={
        <button
          type="button"
          onClick={onOpen}
          className={buttonClass({ variant: 'secondary', size: 'sm' })}
        >
          Open Security
          <ArrowRight aria-hidden className="size-4" />
        </button>
      }
    >
      {null}
    </AccountCard>
  );
}
