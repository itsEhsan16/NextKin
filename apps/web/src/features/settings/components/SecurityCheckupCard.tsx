import type { AccountSecurity } from '@nextkin/shared/models';
import type { ComponentType, SVGProps } from 'react';

import { AccountCard } from '@/features/account/components/AccountCard';
import { cn } from '@/lib/cn';
import {
  SettingsDevicePhoneIllustration,
  SettingsPasswordIllustration,
  SettingsPrivacyIllustration,
  SettingsSessionsIllustration,
} from '@/ui/illustrations';
import { Tag } from '@/ui/Tag';

type Check = {
  key: string;
  Art: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  value: string;
  line: string;
  /** Drawn in the warning ink, and counted in "2 to review". */
  review: boolean;
};

function checks(security: AccountSecurity): Check[] {
  const { hasPassword, twoFactorEnabled } = security;
  const others = security.sessions.filter((session) => !session.current).length;
  const devices = security.sessions.length;

  return [
    {
      key: 'password',
      Art: SettingsPasswordIllustration,
      label: 'Password',
      value: hasPassword ? 'Set' : 'No password',
      line: hasPassword ? 'You can sign in with it' : 'You sign in another way',
      review: false,
    },
    {
      key: 'two-factor',
      Art: SettingsDevicePhoneIllustration,
      label: 'Two-factor',
      value: twoFactorEnabled ? 'On' : 'Off',
      line: twoFactorEnabled ? 'Your account asks for a code' : 'Turn it on below',
      // Only a password can be stolen; Google's own two-factor guards the other way in.
      review: Boolean(hasPassword) && !twoFactorEnabled,
    },
    {
      key: 'sessions',
      Art: SettingsSessionsIllustration,
      label: 'Active sessions',
      value: `${devices} device${devices === 1 ? '' : 's'}`,
      line:
        others === 0
          ? 'Only this device'
          : `This device and ${others} other${others === 1 ? '' : 's'}`,
      review: false,
    },
  ];
}

/**
 * "Security checkup" (577:4142): whether there is a password, two-factor and the signed-in devices at a
 * glance, read off the same account security the cards under it show. What needs a look is drawn
 * in the warning ink and counted in the pill.
 */
export function SecurityCheckupCard({ security }: { security: AccountSecurity }) {
  const items = checks(security);
  const toReview = items.filter((item) => item.review).length;

  return (
    <AccountCard
      Art={SettingsPrivacyIllustration}
      title="Security checkup"
      description="A quick look at how your account is protected."
      action={
        <Tag
          tone={toReview > 0 ? 'warning' : 'success'}
          shape="pill"
          className="shrink-0 gap-1.5 self-center"
        >
          <span aria-hidden className="size-1.5 rounded-full bg-current" />
          {toReview > 0 ? `${toReview} to review` : 'All good'}
        </Tag>
      }
    >
      <ul className="mt-5 grid grid-cols-3 gap-4">
        {items.map(({ key, Art, label, value, line, review }) => (
          <li
            key={key}
            className="flex min-w-0 items-center gap-3 rounded-md bg-neutral-50 px-4 py-3.5"
          >
            <span aria-hidden className="flex w-9 shrink-0 justify-center">
              <Art className="h-auto max-h-8 w-9" />
            </span>
            <span className="min-w-0">
              <span className="block text-body-s text-text-tertiary">{label}</span>
              <span
                className={cn(
                  'block truncate text-body-l',
                  review ? 'text-warning-text' : 'text-text-primary',
                )}
              >
                {value}
                {review && <span className="sr-only">, needs a look</span>}
              </span>
              <span className="block truncate text-body-s text-text-tertiary">{line}</span>
            </span>
          </li>
        ))}
      </ul>
    </AccountCard>
  );
}
