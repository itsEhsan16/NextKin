import { qk } from '@nextkin/shared/queries';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';

import { clerkAccountAppearance } from '@/features/auth/clerkAppearance';
import { CLERK_ENABLED } from '@/lib/clerk';
import { auth } from '@/lib/dataSource';
import { showToast } from '@/lib/toast';

/** The part of Clerk's browser object this uses; ClerkProvider puts it on `window`. */
type ClerkWindow = {
  user?: { updatedAt?: Date | null } | null;
  openUserProfile(props: { appearance: typeof clerkAccountAppearance }): void;
  addListener(listener: (state: { user?: { updatedAt?: Date | null } | null }) => void): () => void;
};

/**
 * Opens Clerk's own account window, where the email, password, two-factor and Google sign-in are
 * changed (toreview §322). While Settings is open, a change made there is read back: the server
 * takes the new email, and the cards refetch. Null when sign-in doesn't go through Clerk, and the
 * buttons are not drawn.
 */
export function useAccountWindow(): (() => void) | null {
  const queryClient = useQueryClient();
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const open = useCallback(() => {
    const clerk = (window as { Clerk?: ClerkWindow }).Clerk;
    if (!clerk?.user) {
      showToast('Sign out and in again to change how you sign in.', { tone: 'error' });
      return;
    }
    let seen = clerk.user.updatedAt?.getTime();
    stop.current?.();
    stop.current = clerk.addListener(({ user }) => {
      const now = user?.updatedAt?.getTime();
      if (!user || now === seen) return;
      seen = now;
      void auth
        .clerkSync()
        .catch((error: { code?: string; message?: string }) => {
          if (error.code === 'CONFLICT' && error.message) {
            showToast(error.message, { tone: 'error' });
          }
        })
        .then(() => queryClient.invalidateQueries({ queryKey: qk.user.all }));
    });
    clerk.openUserProfile({ appearance: clerkAccountAppearance });
  }, [queryClient]);

  return CLERK_ENABLED ? open : null;
}
