import type { AccountSecurity } from '@nextkin/shared/models';

import { AccountCard } from '@/features/account/components/AccountCard';
import { InfoCircleIcon } from '@/ui/icons';
import { SettingsDevicePhoneIllustration } from '@/ui/illustrations';
import { Tag } from '@/ui/Tag';

import { CardAction } from './CardAction';

/**
 * "Two-factor authentication" (577:4236): on or off, with the board's nudge while it is off. The
 * button opens the sign-in service's window, where it is set up (toreview §322). When that service
 * can't be asked, the card says neither.
 */
export function TwoFactorCard({
  security,
  onManage,
}: {
  security: AccountSecurity;
  onManage: () => void;
}) {
  const known = security.hasPassword !== undefined;
  const on = security.twoFactorEnabled;

  return (
    <AccountCard
      Art={SettingsDevicePhoneIllustration}
      title="Two-factor authentication"
      description="Add an extra layer of security to your account."
      action={
        <div className="flex shrink-0 items-center gap-3">
          {known && (
            <Tag tone={on ? 'success' : 'neutral'} shape="pill" className="gap-1.5">
              <span aria-hidden className="size-1.5 rounded-full bg-current" />
              {on ? 'On' : 'Off'}
            </Tag>
          )}
          <CardAction
            label={on || !known ? 'Manage' : 'Enable'}
            accessibleName={
              on || !known ? 'Manage two-factor authentication' : 'Enable two-factor authentication'
            }
            onClick={onManage}
          />
        </div>
      }
    >
      {known && !on && (
        <p className="mt-5 flex items-center gap-3 rounded-md bg-surface-brand px-4 py-3 text-body-m text-text-secondary">
          <InfoCircleIcon className="size-5 shrink-0 text-brand-600" />
          Protect your account with 2FA to keep your data safe, even if your password is
          compromised.
        </p>
      )}
    </AccountCard>
  );
}
