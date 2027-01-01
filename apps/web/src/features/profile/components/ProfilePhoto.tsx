'use client';

import { useUpdateAvatar } from '@nextkin/shared/queries';
import { useRef, useState } from 'react';

import { cn } from '@/lib/cn';
import { squarePhoto } from '@/lib/squarePhoto';
import { showToast } from '@/lib/toast';
import { buttonClass } from '@/ui/Button';
import { UserAvatar } from '@/ui/UserAvatar';

/** The photo at the top of the profile, and the way to change it (audit M12). */
export function ProfilePhoto({ name, avatarUrl }: { name: string; avatarUrl?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const update = useUpdateAvatar();
  const [preparing, setPreparing] = useState(false);
  const busy = preparing || update.isPending;

  const choose = async (file: File) => {
    setPreparing(true);
    let uri: string;
    try {
      uri = URL.createObjectURL(await squarePhoto(file));
    } catch {
      showToast('We couldn’t read that picture. Choose a JPG, PNG or WebP.', { tone: 'error' });
      return;
    } finally {
      setPreparing(false);
    }
    update.mutate(uri, {
      onSuccess: () => showToast('Photo updated'),
      onError: () => showToast('We couldn’t update your photo. Try again.', { tone: 'error' }),
      onSettled: () => URL.revokeObjectURL(uri),
    });
  };

  return (
    <div className="flex shrink-0 flex-col items-center gap-2">
      <UserAvatar
        name={name}
        {...(avatarUrl ? { avatarUrl } : {})}
        className="size-20 rounded-full bg-neutral-100 text-h2"
      />
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Profile photo"
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared, so choosing the same file again still counts as a choice.
          event.target.value = '';
          if (file) void choose(file);
        }}
      />
      <button
        type="button"
        aria-disabled={busy}
        onClick={() => {
          if (!busy) input.current?.click();
        }}
        className={cn(buttonClass({ variant: 'ghost', size: 'sm' }), busy && 'opacity-60')}
      >
        {busy ? 'Saving…' : avatarUrl ? 'Change photo' : 'Add photo'}
      </button>
    </div>
  );
}
