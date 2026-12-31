import { useMutation, useQueryClient } from '@tanstack/react-query';

import { qk, useChangePassword as useServerChangePassword } from '@nextkin/shared/queries';

import { clerk } from '../clerkSession';
import { USES_CLERK } from '../dataSource';
import { fromClerk, needsReverification } from './useClerkAuth';

/** Clerk asks for the second step here too, which only the website draws. */
export const TWO_FACTOR_ON_WEB = {
  code: 'CLERK',
  message: 'Your account uses two-factor, so make this change on the NextKin website.',
};

/**
 * Changing the password (V2 §7.1). On Clerk (toreview §173) the password is Clerk's, so it changes
 * there; the server's `/auth/password/change` refuses under Clerk. Same mutation surface, so the
 * account screen is unchanged. Other devices stay signed in. When the sign-in is more than a few
 * minutes old Clerk checks it's still them first, and the current password just typed answers.
 */
function useClerkChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ current, next }: { current: string; next: string }) => {
      const { user, session } = clerk();
      if (!user || !session)
        throw { code: 'UNAUTHENTICATED', message: 'Sign in again to change your password.' };
      const change = () =>
        user.updatePassword({
          currentPassword: current,
          newPassword: next,
          signOutOfOtherSessions: false,
        });
      try {
        await change().catch(async (error: unknown) => {
          if (!needsReverification(error)) throw error;
          if (user.twoFactorEnabled) throw TWO_FACTOR_ON_WEB;
          await session.startVerification({ level: 'first_factor' });
          await session.attemptFirstFactorVerification({ strategy: 'password', password: current });
          await change();
        });
      } catch (error) {
        throw error === TWO_FACTOR_ON_WEB ? error : fromClerk(error);
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.user.security() }),
  });
}

export const useChangeSignInPassword = USES_CLERK
  ? useClerkChangePassword
  : useServerChangePassword;

/** False for an account that only signs in with Google, Apple or a code: there is none to change. */
export const useHasSignInPassword = (): boolean =>
  USES_CLERK ? (clerk().user?.passwordEnabled ?? true) : true;
