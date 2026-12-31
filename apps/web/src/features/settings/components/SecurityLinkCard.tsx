import { AccountCard } from '@/features/account/components/AccountCard';
import { buttonClass } from '@/ui/Button';
import { SettingsSecurityIllustration } from '@/ui/illustrations';
import { ArrowRight } from '@/ui/lineIcons';

/**
 * Where the signed-in devices, password and two-factor are (redesign R7b, audit ST-03): they used to
 * render in Account, again in Security, and a third time in Privacy. Security owns them; the other
 * sections point there.
 */
export function SecurityLinkCard({ onOpen }: { onOpen: () => void }) {
  return (
    <AccountCard
      Art={SettingsSecurityIllustration}
      title="Security"
      description="How you sign in, and the devices you're signed in on."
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
