'use client';

import { useRevokeShareLink, useShareLinks } from '@nextkin/shared/queries';

import { AccountCard } from '@/features/account/components/AccountCard';
import { formatShortDate } from '@/lib/format';
import { showToast } from '@/lib/toast';
import { Button } from '@/ui/Button';
import { ProfileInsightsIllustration } from '@/ui/illustrations';

import { SETTING_LIST, SettingRow } from './SettingRow';

/**
 * The public links to ATS reports that still open, each with a way to stop it (audit M16). They
 * are made in the phone app, so with none there is nothing to show and no card. Only a hash of a
 * link is kept, so the address itself can't be shown again.
 */
export function SharedLinksCard() {
  const links = useShareLinks();
  const revoke = useRevokeShareLink();
  if (!links.data?.length) return null;

  return (
    <AccountCard
      Art={ProfileInsightsIllustration}
      title="Shared links"
      description="Anyone with one of these links can see that report’s score."
    >
      <ul className={SETTING_LIST}>
        {links.data.map((link) => (
          <SettingRow
            key={link.id}
            Icon={ProfileInsightsIllustration}
            title={link.title}
            line={`Shared ${formatShortDate(link.createdAt)}`}
            control={
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Stop sharing ${link.title}`}
                loading={revoke.isPending && revoke.variables === link.id}
                onClick={() =>
                  revoke.mutate(link.id, {
                    onSuccess: () => showToast('That link no longer works'),
                    onError: () =>
                      showToast('We couldn’t stop that link. Try again.', { tone: 'error' }),
                  })
                }
              >
                Stop sharing
              </Button>
            }
          />
        ))}
      </ul>
    </AccountCard>
  );
}
