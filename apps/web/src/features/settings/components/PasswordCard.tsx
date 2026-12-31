import type { AccountSecurity } from '@nextkin/shared/models';

import { AccountCard } from '@/features/account/components/AccountCard';
import { SettingsPasswordIllustration } from '@/ui/illustrations';

import { CardAction } from './CardAction';
import { InfoList, InfoRow } from './InfoList';

/**
 * "Password" (254:522): whether there is one, never the password itself, which only the sign-in
 * service holds (V2 §8.4). The button opens that service's window. It doesn't report when the
 * password last changed, so the board's date isn't drawn (toreview §322).
 */
export function PasswordCard({
  security,
  onManage,
}: {
  security: AccountSecurity;
  onManage: () => void;
}) {
  const { hasPassword } = security;
  return (
    <AccountCard
      Art={SettingsPasswordIllustration}
      title="Password"
      description="Keep your password secure and change it regularly."
      action={
        <CardAction
          label={hasPassword === false ? 'Set a password' : 'Change password'}
          onClick={onManage}
        />
      }
    >
      {hasPassword !== undefined && (
        <InfoList>
          <InfoRow label="Password">
            {hasPassword ? 'Set' : 'Not set. You sign in with Google or an emailed code.'}
          </InfoRow>
        </InfoList>
      )}
    </AccountCard>
  );
}
