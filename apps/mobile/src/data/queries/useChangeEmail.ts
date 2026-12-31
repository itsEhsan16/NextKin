import { useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { qk, useUpdateEmail } from '@nextkin/shared/queries';

import { clerk } from '../clerkSession';
import { auth, USES_CLERK } from '../dataSource';
import { useAction } from './useAction';
import { TWO_FACTOR_ON_WEB } from './useChangePassword';
import { fromClerk, needsReverification } from './useClerkAuth';

/**
 * Changing the sign-in address (toreview §322). On Clerk: a code goes to the new address, and
 * entering it makes that address the account's. When the sign-in is more than a few minutes old,
 * Clerk first checks it's still them with a code to the address they have. Our server then reads
 * the new address from Clerk; its webhook does the same if that call fails.
 */
export type EmailStep =
  /** Enter the code sent to `address`: their current one first (`identity`), or the new one. */
  | { done: false; codeSentTo: string; check: 'identity' | 'address' }
  | { done: true; email: string };

type EmailAddress = NonNullable<ReturnType<typeof clerk>['user']>['emailAddresses'][number];

const fail = (message: string) => ({ code: 'CLERK', message });
const isOurs = (error: unknown) => (error as { code?: unknown } | null)?.code === 'CLERK';

/** Our own sentence as it is; Clerk's error in the shape the screens read. */
const said = (error: unknown) => (isOurs(error) ? error : fromClerk(error));
const rethrow = (error: unknown): never => {
  throw said(error);
};

const signedIn = () => {
  const { user, session } = clerk();
  if (!user || !session) throw fail('Sign in again to change your email.');
  return { user, session };
};

async function sendToNew(address: string): Promise<EmailAddress> {
  const { user } = signedIn();
  // One left unfinished earlier is used again: Clerk refuses to add the same address twice.
  const known = user.emailAddresses.find(
    (e) => e.emailAddress.toLowerCase() === address.toLowerCase(),
  );
  const next = known ?? (await user.createEmailAddress({ email: address }));
  await next.prepareVerification({ strategy: 'email_code' });
  return next;
}

async function askWhoTheyAre(): Promise<string> {
  const { user, session } = signedIn();
  if (user.twoFactorEnabled) throw TWO_FACTOR_ON_WEB;
  const started = await session.startVerification({ level: 'first_factor' });
  const byEmail = started.supportedFirstFactors?.find((f) => f.strategy === 'email_code');
  if (!byEmail || !('emailAddressId' in byEmail))
    throw fail('Change your email on the NextKin website, under Settings.');
  await session.prepareFirstFactorVerification({
    strategy: 'email_code',
    emailAddressId: byEmail.emailAddressId,
  });
  return user.primaryEmailAddress?.emailAddress ?? byEmail.safeIdentifier;
}

function useClerkChangeEmail() {
  const queryClient = useQueryClient();
  const wanted = useRef('');
  const pending = useRef<EmailAddress | null>(null);

  const start = useAction(async (address: string): Promise<EmailStep> => {
    wanted.current = address;
    pending.current = null;
    try {
      pending.current = await sendToNew(address);
      return { done: false, codeSentTo: address, check: 'address' };
    } catch (error) {
      if (!needsReverification(error)) throw said(error);
      const codeSentTo = await askWhoTheyAre().catch(rethrow);
      return { done: false, codeSentTo, check: 'identity' };
    }
  });

  const confirm = useAction(async (code: string): Promise<EmailStep> => {
    try {
      const { user, session } = signedIn();
      if (!pending.current) {
        const checked = await session.attemptFirstFactorVerification({
          strategy: 'email_code',
          code,
        });
        if (checked.status !== 'complete') throw TWO_FACTOR_ON_WEB;
        pending.current = await sendToNew(wanted.current);
        return { done: false, codeSentTo: wanted.current, check: 'address' };
      }
      const old = user.primaryEmailAddress;
      const next = await pending.current.attemptVerification({ code });
      await user.update({ primaryEmailAddressId: next.id });
      // The old address stops signing in. One that Google brought stays with Google.
      if (old && old.id !== next.id) await old.destroy().catch(() => {});
      await auth.clerkSync().catch((error: { code?: string; message?: string }) => {
        if (error.code === 'CONFLICT') throw fail(error.message ?? 'That email is already in use.');
      });
      await queryClient.invalidateQueries({ queryKey: qk.user.all });
      return { done: true, email: next.emailAddress };
    } catch (error) {
      throw said(error);
    }
  });

  return { start, confirm };
}

/** The mock and the server's own sign-in change the address in one step. */
function useServerChangeEmail() {
  const update = useUpdateEmail();
  const start = useAction(async (address: string): Promise<EmailStep> => {
    await update.mutateAsync(address);
    return { done: true, email: address };
  });
  const confirm = useAction(async (_code: string): Promise<EmailStep> => {
    throw fail('There is no code to check.');
  });
  return { start, confirm };
}

export const useChangeSignInEmail = USES_CLERK ? useClerkChangeEmail : useServerChangeEmail;
