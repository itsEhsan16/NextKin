import { useState } from 'react';

import { queryPhase, useRevokeShareLink, useShareLinks } from '@/data/queries';
import { formatShortDate } from '@/lib';
import { PROFILE_ROW_ART } from '@/features/profile/profileRowArt';
import { useTheme } from '@/theme';
import { ConfirmSheetBody } from '@/ui/ConfirmSheet';
import { ListRow, RowGroup } from '@/ui/ListRow';
import { Screen } from '@/ui/Screen';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { Sheet } from '@/ui/Sheet';
import { SkeletonListRow } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';
import { showAppToast } from '@/ui/Toast';

import { useAccountActions } from '../hooks/useAccountActions';

export const SHARED_LINKS_TITLE = 'Shared links';

/**
 * The public links to ATS reports that still open, and a way to stop each (audit M16). Only a hash
 * of a link is kept, so the address can't be shown or copied again. A tap asks first: whoever holds
 * the link loses it at once.
 */
export function SharedLinksScreen() {
  const { s, sizes, spacing } = useTheme();
  const actions = useAccountActions();
  const links = useShareLinks();
  const revoke = useRevokeShareLink();
  // Kept after closing, so the words stay put while the sheet leaves.
  const [chosen, setChosen] = useState<{ id: string; title: string } | null>(null);
  const [open, setOpen] = useState(false);
  const phase = queryPhase(links);

  const stop = () => {
    if (!chosen || revoke.isPending) return;
    revoke.mutate(chosen.id, {
      onSuccess: () => {
        setOpen(false);
        showAppToast('That link no longer works.');
      },
      onError: () => showAppToast('Couldn’t stop that link. Try again.', 'error'),
    });
  };

  return (
    <>
      <Screen
        scroll
        edges={['top', 'bottom']}
        header={<ScreenHeader title={SHARED_LINKS_TITLE} onBack={actions.goBack} />}
        contentContainerStyle={{ paddingBottom: spacing[8] }}
      >
        {phase === 'error' ? (
          <StateView
            tone="danger"
            title="Couldn’t load your links"
            message="Check your connection and try again."
            actionLabel="Try again"
            onAction={() => void links.refetch()}
          />
        ) : !links.data ? (
          <SkeletonListRow
            height={sizes.listRow}
            thumb={s(32)}
            lines={1}
            style={{ paddingHorizontal: spacing.cardPad }}
          />
        ) : links.data.length === 0 ? (
          <StateView
            icon="Link01"
            title="Nothing shared"
            message="When you share an ATS report as a link, you can stop it here."
          />
        ) : (
          <RowGroup title="Anyone with the link can see the score" inset="art">
            {links.data.map((link) => (
              <ListRow
                key={link.id}
                art={PROFILE_ROW_ART.exportData}
                label={link.title}
                value={formatShortDate(link.createdAt)}
                accessibilityHint="Asks to stop sharing"
                onPress={() => {
                  setChosen(link);
                  setOpen(true);
                }}
              />
            ))}
          </RowGroup>
        )}
      </Screen>
      {chosen ? (
        <Sheet
          open={open}
          onClose={() => {
            if (!revoke.isPending) setOpen(false);
          }}
          height={sizes.sheetPickerHeight}
          accessibilityLabel="Stop sharing this report?"
        >
          <ConfirmSheetBody
            tone="danger"
            title="Stop sharing this report?"
            message={`The link to “${chosen.title}” stops working at once, for everyone who has it.`}
            confirmLabel="Stop sharing"
            busy={revoke.isPending}
            onConfirm={stop}
            onCancel={() => setOpen(false)}
          />
        </Sheet>
      ) : null}
    </>
  );
}
