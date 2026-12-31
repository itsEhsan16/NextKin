import type { Profile, User } from '@nextkin/shared/models';

import type { Route } from 'next';
import Link from 'next/link';

import { AccountCard } from '@/features/account/components/AccountCard';
import { Button, buttonClass } from '@/ui/Button';
import { SettingsAccountIllustration } from '@/ui/illustrations';
import { Tag } from '@/ui/Tag';

import { InfoList, InfoRow } from './InfoList';
import { NameRow } from './NameRow';

/**
 * "Account information" (254:483): the name, the address and whether it is verified, the phone
 * and the place, read off the account every page shows. The board draws a Priya Sharma; this is
 * George, by your call (`toreview.md` §21). The phone and place are the profile's, so
 * they are edited there. The name is edited in its row, and the address in the sign-in service's own
 * window (`toreview.md` §322).
 */
export function AccountInfoCard({
  user,
  profile,
  onManage,
}: {
  user: User;
  profile: Profile;
  /** Opens the window that changes the email; null where there is none. */
  onManage: (() => void) | null;
}) {
  return (
    <AccountCard
      Art={SettingsAccountIllustration}
      title="Account information"
      description="The details on your account."
      action={
        <Link
          href={'/profile' as Route}
          className={buttonClass({ variant: 'secondary', size: 'sm' })}
        >
          Edit phone and location
        </Link>
      }
    >
      <InfoList>
        <NameRow user={user} />
        <InfoRow
          label="Email address"
          trailing={
            onManage && (
              <Button variant="secondary" size="sm" aria-label="Change email" onClick={onManage}>
                Change
              </Button>
            )
          }
        >
          <span className="flex min-w-0 items-center gap-4">
            <span className="truncate">{user.email}</span>
            {user.emailVerified && (
              <Tag tone="success" className="gap-1.5">
                <span aria-hidden className="size-1.5 rounded-full bg-success-600" />
                Verified
              </Tag>
            )}
          </span>
        </InfoRow>
        <InfoRow label="Phone number">{profile.phone ?? 'Not added'}</InfoRow>
        <InfoRow label="Location">{profile.location ?? 'Not added'}</InfoRow>
      </InfoList>
    </AccountCard>
  );
}
