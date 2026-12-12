import { ConfirmArt } from './ConfirmArt';
import { ConfirmSheet } from './ConfirmSheet';

export const DISCARD_TEXT_TITLE = 'Discard what you typed?';
export const DISCARD_TEXT_MESSAGE = 'It hasn’t been sent or saved. Going back now throws it away.';

/**
 * The one question before typed text is thrown away (UX audit F3): the profile forms' discard
 * sheet, for screens that send or create rather than edit. Pair it with `useUnsavedGuard`, which
 * also catches the edge swipe and Android's back. Mount it as a sibling of the page's scroller.
 */
export function DiscardSheet({
  open,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmSheet
      open={open}
      title={DISCARD_TEXT_TITLE}
      message={DISCARD_TEXT_MESSAGE}
      art={<ConfirmArt kind="discard" />}
      artGap={0}
      confirmLabel="Discard"
      cancelLabel="Keep editing"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
