import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  useChangeSignInEmail,
  useCurrentUser,
  useResetSession,
  useSignOutEverywhere,
  type EmailStep,
} from '@/data/queries';
import { useSessionStore } from '@/features/auth';
import { CODE_LENGTH, codeComplete, confirmErrorMessage } from '@/features/auth/authForms';
import { PROFILE_ROW_ART } from '@/features/profile/profileRowArt';
import { useTheme } from '@/theme';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { Screen } from '@/ui/Screen';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { StateView } from '@/ui/StateView';

import {
  codeHelper,
  emailChangedNote,
  EMAIL_PASSWORD_TITLE,
  EMAIL_SEND_FAILED,
  SESSIONS_NOTE,
  SIGN_OUT_EVERYWHERE_FAILED,
  validateNewEmail,
} from '../accountForms';
import { EmailGroup, EmailGroupSkeleton } from '../components/EmailGroup';
import { AccountHero } from '../components/AccountHero';
import { PasswordRow } from '../components/PasswordGroup';
import { SessionsGroup } from '../components/SessionsGroup';
import { useAccountActions } from '../hooks/useAccountActions';

const SIGN_OUT_MESSAGE = `${SESSIONS_NOTE} You’ll need to sign back in here.`;

/** Clerk's own sentence, where it gave one that fits ("That email already has an account"). */
const clerkSentence = (error: unknown): string | undefined => {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  return code === 'CLERK' && message ? message : undefined;
};

type Status = { message: string; tone?: 'neutral' | 'danger' } | undefined;

// ACCOUNT 01 at 390 (577:2462), in artboard units.
const HEADER_TO_HERO = 14 / 0.75;
const HERO_TO_CARDS = 24 / 0.75;
const CARD_GAP = 15 / 0.75;

/**
 * Email, password and sessions (V2 §7.1, §8.4), drawn as ACCOUNT 01 (577:2462): a hero that names
 * the page, then three cards down one keyboard-aware scroll, each owning its own action and its
 * own answer. The password card is a way to its own page since the UX audit (C9).
 * §8.4 shapes the middle group: only the identity provider ever holds a password, so the
 * app proxies the change and reports what comes back — it never verifies anything itself.
 * Confirmation is printed under the group that earned it, never as a toast, so it stays beside the
 * control long enough to be read. See `AccountStatusLine`.
 */
export function EmailPasswordScreen() {
  const { spacing, s } = useTheme();
  const actions = useAccountActions();

  const user = useCurrentUser();
  const { start: startChange, confirm: confirmChange } = useChangeSignInEmail();
  const signOutEverywhere = useSignOutEverywhere();
  const resetSession = useResetSession();
  const signOut = useSessionStore((state) => state.signOut);

  const [email, setEmail] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [step, setStep] = useState<EmailStep | undefined>(undefined);
  const [code, setCode] = useState('');
  /** Said under the box that earned it; cleared by the next keystroke. */
  const [emailFailed, setEmailFailed] = useState<string | undefined>(undefined);

  const [confirmOpen, setConfirmOpen] = useState(false);

  const emailCheck = validateNewEmail(email, user.data?.email ?? '');
  const emailError = emailTouched && !emailCheck.ok ? emailCheck.errors.email : undefined;

  const changeEmail = useCallback((value: string) => {
    setEmail(value);
    // The previous answer was about the previous address; it lapses on the next keystroke.
    setStep(undefined);
    setEmailFailed(undefined);
  }, []);

  const send = useCallback(() => {
    const account = user.data;
    if (!account) return;
    const address = email.trim();
    if (!validateNewEmail(address, account.email).ok) {
      setEmailTouched(true);
      return;
    }
    setEmailFailed(undefined);
    startChange.mutate(address, {
      onSuccess: (next) => {
        setStep(next);
        setCode('');
        if (!next.done) return;
        setEmail('');
        setEmailTouched(false);
      },
      onError: (error) => setEmailFailed(clerkSentence(error) ?? EMAIL_SEND_FAILED),
    });
  }, [email, startChange, user.data]);

  const confirm = () => {
    if (!codeComplete(code)) return;
    confirmChange.mutate(code.trim(), {
      onSuccess: (next) => {
        setStep(next);
        setCode('');
        if (!next.done) return;
        setEmail('');
        setEmailTouched(false);
      },
      onError: (error) => setEmailFailed(clerkSentence(error) ?? confirmErrorMessage(error)),
    });
  };

  const endEverySession = useCallback(() => {
    signOutEverywhere.mutate(undefined, {
      onSuccess: () => {
        // Order is load-bearing (as in `ProfileSheetsHost`): close the sheet and clear caches
        // while mounted, then flip the session LAST — the flip unmounts this tree. It flips
        // because this device is one of the sessions the server just revoked (§7.1).
        setConfirmOpen(false);
        resetSession();
        signOut();
      },
      // Closed on failure too, so the Sessions card behind it can print the reason.
      onError: () => setConfirmOpen(false),
    });
  }, [resetSession, signOut, signOutEverywhere]);

  const waiting = step && !step.done ? step : undefined;
  const emailStatus: Status =
    emailFailed && !waiting
      ? { message: emailFailed, tone: 'danger' }
      : step?.done
        ? { message: emailChangedNote(step.email) }
        : undefined;

  const sessionStatus: Status = signOutEverywhere.isError
    ? { message: SIGN_OUT_EVERYWHERE_FAILED, tone: 'danger' }
    : undefined;

  const page = (children: ReactNode) => (
    <View style={styles.root}>
      <Screen
        keyboard
        scroll
        edges={['top', 'bottom']}
        header={
          <ScreenHeader title={EMAIL_PASSWORD_TITLE} showTitle={false} onBack={actions.goBack} />
        }
        headerStyle={{ paddingBottom: s(HEADER_TO_HERO) }}
        contentContainerStyle={{ paddingBottom: spacing[8] }}
      >
        <AccountHero
          art={PROFILE_ROW_ART.emailPassword}
          artWidth={64}
          artGap={14}
          title={EMAIL_PASSWORD_TITLE}
        />
        <View style={{ marginTop: s(HERO_TO_CARDS), gap: s(CARD_GAP) }}>{children}</View>
      </Screen>

      {/* A sibling of the page, never a child of its scroller: its root is an absolute fill. */}
      <ConfirmSheet
        open={confirmOpen}
        title="Sign out everywhere?"
        message={SIGN_OUT_MESSAGE}
        confirmLabel="Sign out"
        cancelLabel="Stay signed in"
        busy={signOutEverywhere.isPending}
        onConfirm={endEverySession}
        onCancel={() => setConfirmOpen(false)}
      />
    </View>
  );

  if (user.isError) {
    return page(
      <StateView
        tone="danger"
        icon="AlertTriangle"
        title="Couldn’t load your account"
        message="Check your connection and try again."
        actionLabel="Try again"
        onAction={() => void user.refetch()}
      />,
    );
  }

  // There is no empty state: a signed-in account always has an email address.
  return page(
    <>
      {user.data ? (
        <EmailGroup
          currentEmail={user.data.email}
          value={email}
          onChange={changeEmail}
          onBlur={() => setEmailTouched(true)}
          error={emailError}
          status={emailStatus}
          busy={startChange.isPending}
          // A failure leaves the button live, so pressing it again is the retry.
          disabled={!emailCheck.ok}
          onSend={send}
          code={
            waiting && {
              value: code,
              helper: codeHelper(waiting),
              error: emailFailed,
              onChange: (value) => {
                setCode(value.replace(/\D/g, '').slice(0, CODE_LENGTH));
                setEmailFailed(undefined);
              },
              onSubmit: confirm,
              onCancel: () => {
                setStep(undefined);
                setEmailFailed(undefined);
              },
              busy: confirmChange.isPending,
              disabled: !codeComplete(code),
            }
          }
        />
      ) : (
        <EmailGroupSkeleton />
      )}

      <PasswordRow onPress={actions.openPassword} />

      <SessionsGroup status={sessionStatus} onSignOutEverywhere={() => setConfirmOpen(true)} />
    </>,
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
