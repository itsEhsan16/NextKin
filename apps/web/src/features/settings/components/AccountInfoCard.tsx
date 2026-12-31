import type { Profile, User } from '@nextkin/shared/models';

import type { Route } from 'next';
import Link from 'next/link';

import { AccountCard } from '@/features/account/components/AccountCard';
import { buttonClass } from '@/ui/Button';
import { SettingsAccountIllustration } from '@/ui/illustrations';
import { Tag } from '@/ui/Tag';

import { InfoList, InfoRow } from './InfoList';

/**
 * "Account information" (254:483): the name, the address and whether it is verified, the phone
 * and the place, read off the account every page shows. The board draws a Priya Sharma; this is
 * George, by your call (`toreview.md` §21). The phone and place are the profile's, so
 * they are edited there; the name and address have no form here yet (`toreview.md` §321).
 */
export function AccountInfoCard({ user, profile }: { user: User; profile: Profile }) {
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
        <InfoRow label="Full name">{`${user.firstName} ${user.lastName}`}</InfoRow>
        <InfoRow label="Email address">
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
