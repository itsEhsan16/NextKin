import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  appleSignInAvailable,
  appleSignInShown,
  backendAuth,
  googleSignInAvailable,
  useAppleSignIn,
  useGoogleSignIn,
  usePasswordSignIn,
  useResendSignUpCode,
} from '@/data/queries';

import {
  APPLE_NOT_CONNECTED,
  blankSignIn,
  CONFIRM_FIRST,
  validateSignIn,
  FIX_FIRST,
  GOOGLE_NOT_CONNECTED,
  signInErrorMessage,
  type SignInDraft,
} from '../authForms';
import { board } from '../board';
import { AppleButton } from '../components/AppleButton';
import { AuthDivider } from '../components/AuthDivider';
import { AuthField } from '../components/AuthField';
import { AuthFooterLink } from '../components/AuthFooterLink';
import { AuthLockup } from '../components/AuthLockup';
import { CodeStep } from '../components/CodeStep';
import { GoogleButton } from '../components/GoogleButton';
import { useFirstRunStore } from '../firstRunStore';
import { useOnboardingStore } from '../onboardingStore';
import { useSessionStore } from '../sessionStore';
import { SIGN_IN, signInDividerMargin } from '../signInLayout';
import { a11yHeader, hitSlopFor, openExternalUrl, WEB_URL } from '@/lib';
import { scaledSheet, useTheme } from '@/theme';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Reveal } from '@/ui/motion';
import { showActionFailed } from '@/ui/Toast';

/**
 * What the reset link would say, said instead. V2 §7.1 puts the whole flow behind Cognito — a
 * time-limited, single-use code sent by mail — so there is no part of it a mock data layer can
 * honestly stand in for, and a link that silently did nothing would be worse than one that
 * explains itself.
 */
const RESET_MOCK = {
  title: 'Password reset needs a real account',
  message:
    'Resetting a password means a single-use link emailed by our identity provider (V2 §7.1). ' +
    'This build has no server and no accounts behind it — any email and password sign you into ' +
    'the same pre-seeded demo account, so there is nothing to recover.',
  confirmLabel: 'Back to sign in',
};

/**
 * On the backend the reset runs on the website's sign-in page, whose form (Clerk's) emails the
 * code; the new password then works here too. A reset inside the app waits for its own screens
 * (toreview §173).
 */
const RESET_WEB = {
  title: 'Reset your password',
  message:
    'Open the NextKin website’s sign-in page and choose “Forgot password?”. We’ll email you a ' +
    'code; once you’ve set a new password, come back and sign in here with it.',
  confirmLabel: 'Open the website',
};

const RESET = backendAuth ? RESET_WEB : RESET_MOCK;

/**
 * Sign in (Figma 309:175).
 *
 * The screen §6.6 of toreview.md was waiting for: until this artboard landed, both "Sign in"
 * affordances in the flow pointed at a stand-in that said out loud it was design-gated.
 *
 * **No safe-area edges, deliberately** — the reason `SignUpScreen` sets out. The artboard is a
 * whole phone screen: 97 of head room down to a 131 floor, summing to its own 895, so the
 * padding at each end is already the allowance for the status bar and the gesture area. Asking
 * for `edges` as well adds them a second time.
 *
 * Nothing is fetched, so the loading, empty and error states the house recipe asks of a screen
 * have no query to hang off. What this ships instead is the form's own three — untouched,
 * invalid (per field, and a note under the button), and accepted. There is no submitting state:
 * signing in is a synchronous store flip, so there is no moment to show one in. There is no identity
 * provider behind it either: any address and password sign you into the pre-seeded mock account,
 * and neither is kept, because the session store holds a status and no user.
 */
export function SignInScreen() {
  const router = useRouter();
  const { sizes, s } = useTheme();
  const styles = useStyles();
  const signIn = useSessionStore((state) => state.signIn);
  const markSeen = useOnboardingStore((state) => state.markSeen);
  const markFirstRun = useFirstRunStore((state) => state.mark);
  const googleRequest = useGoogleSignIn();
  const appleRequest = useAppleSignIn();

  const [draft, setDraft] = useState<SignInDraft>(blankSignIn);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [refused, setRefused] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const signInRequest = usePasswordSignIn();
  const [serverError, setServerError] = useState<string | null>(null);
  /** An account whose email was never confirmed gets its code here, on this screen (§184). */
  const [codeStep, setCodeStep] = useState(false);
  const resendCode = useResendSignUpCode();

  const passwordRef = useRef<TextInputInstance>(null);

  const validation = validateSignIn(draft);
  const allErrors = validation.ok ? {} : validation.errors;
  // Only the messages the reader has earned: a blurred field, or a refused submit. An error on
  // the first keystroke reads as a telling-off — the rule `useEntryForm` established.
  const errors: Record<string, string> = {};
  for (const [key, message] of Object.entries(allErrors)) {
    if (refused || touched[key]) errors[key] = message;
  }

  const patch = (part: Partial<SignInDraft>) => setDraft((current) => ({ ...current, ...part }));
  const blur = (key: string) => setTouched((current) => ({ ...current, [key]: true }));

  // Signing in flips the root layout's guard, which unmounts this group and lands on the tabs.
  // There is no navigation call to make: the gate is a pure state flip. `markSeen` goes with it
  // so that signing out later returns to this screen rather than replaying the slides.
  const enter = () => {
    markSeen();
    signIn();
  };

  const submit = () => {
    if (!validation.ok) {
      setRefused(true);
      // The note below carries `accessibilityLiveRegion`, which is Android-only, and `refused`
      // latches — so on the second refused press nothing changes and even Android would stay
      // silent. Announcing here covers both, the way TextField announces a new error.
      AccessibilityInfo.announceForAccessibility(FIX_FIRST);
      return;
    }
    // On the mock any details sign you in, synchronously, as before. On the backend (P5-08) the
    // local identity provider checks them first; a refusal is said under the button.
    if (!backendAuth) {
      enter();
      return;
    }
    if (signInRequest.isPending) return;
    setServerError(null);
    signInRequest.mutate(draft, {
      onSuccess: ({ needsCode }) => {
        if (!needsCode) {
          enter();
          return;
        }
        // Clerk checking a new device has emailed a code: it is asked for right here (§173, §184).
        setCodeStep(true);
      },
      onError: refuse,
    });
  };

  const refuse = (error: unknown) => {
    const message = signInErrorMessage(error);
    if (message === CONFIRM_FIRST) {
      // Send a fresh code and ask for it right here, instead of a dead end.
      resendCode.mutate(draft.email.trim(), { onError: showActionFailed });
      setCodeStep(true);
      return;
    }
    setServerError(message);
    AccessibilityInfo.announceForAccessibility(message);
  };

  /** Google and Apple: the provider's own sheet, then in, or through first run for a new account. */
  const withProvider = (
    request: typeof googleRequest,
    available: boolean,
    notConnected: string,
  ) => {
    if (!backendAuth) {
      enter();
      return;
    }
    if (!available) {
      setServerError(notConnected);
      AccessibilityInfo.announceForAccessibility(notConnected);
      return;
    }
    if (googleRequest.isPending || appleRequest.isPending) return;
    setServerError(null);
    request.mutate(undefined, {
      onSuccess: ({ signedIn, newAccount }) => {
        if (!signedIn) return;
        if (newAccount) markFirstRun();
        enter();
      },
      onError: refuse,
    });
  };
  const google = () => withProvider(googleRequest, googleSignInAvailable, GOOGLE_NOT_CONNECTED);
  const apple = () => withProvider(appleRequest, appleSignInAvailable, APPLE_NOT_CONNECTED);

  // The board sets the chevron beside the lock-up rather than above it, so it comes out of the
  // flow: stacked, its 48pt tap target pushed the whole page down by that much. The offset
  // centres that target on the 23.5 glyph the board draws, so the target stays a full 48 — and
  // the glyph is asked for at that size, because IconButton's own default is a 16 read off the
  // 520 board, which is barely half of what this one is drawn at.
  const backGlyph = s(board(SIGN_IN.backGlyph));
  const backInset = (sizes.iconButton - backGlyph) / 2;
  const insets = useSafeAreaInsets();

  return (
    <>
      <Screen
        keyboard
        scroll
        edges={[]}
        padded={false}
        contentContainerStyle={{ paddingHorizontal: s(board(SIGN_IN.gutter)) }}
      >
        <View
          style={{
            position: 'absolute',
            // The outline back sits on the page gutter, as every pushed page's does (UX audit N3).
            left: s(board(SIGN_IN.gutter)),
            // Below the status bar on a phone whose bar is taller than the board's.
            top: Math.max(s(board(SIGN_IN.backY)) - backInset, insets.top),
            zIndex: 1,
          }}
        >
          <IconButton
            icon="ArrowLeft"
            label="Back"
            variant="outline"
            onPress={() => router.back()}
          />
        </View>

        <AuthLockup />

        <View
          accessible
          {...a11yHeader('Sign in')}
          style={[styles.centred, { marginTop: s(board(SIGN_IN.headingTop)) }]}
        >
          <Text variant="title1" color="onboardingInk" align="center">
            {codeStep ? 'Confirm your email' : 'Sign in'}
          </Text>
        </View>

        {codeStep ? (
          <Reveal stateKey="code" style={{ marginTop: s(board(SIGN_IN.fieldsTop)) }}>
            <CodeStep
              email={draft.email.trim()}
              password={draft.password}
              onDone={(newAccount) => {
                // An account confirmed only now starts its first run; a device check does not.
                if (newAccount) markFirstRun();
                enter();
              }}
              onChangeEmail={() => setCodeStep(false)}
            />
          </Reveal>
        ) : (
          <Reveal stateKey="form">
            <View
              style={{ marginTop: s(board(SIGN_IN.fieldsTop)), gap: s(board(SIGN_IN.fieldGap)) }}
            >
              <AuthField
                label="Email address"
                metrics={SIGN_IN}
                icon="Mail01"
                value={draft.email}
                onChangeText={(email) => patch({ email })}
                onBlur={() => blur('email')}
                error={errors.email}
                keyboardType="email-address"
                autoComplete="email"
                returnKeyType="next"
                onSubmit={() => passwordRef.current?.focus()}
              />
              <AuthField
                ref={passwordRef}
                label="Password"
                metrics={SIGN_IN}
                icon="Lock01"
                value={draft.password}
                onChangeText={(password) => patch({ password })}
                onBlur={() => blur('password')}
                error={errors.password}
                secure
                autoComplete="current-password"
                returnKeyType="done"
                onSubmit={submit}
              />
            </View>

            <Pressable
              // The rows' slight press, so the tap is felt before the sheet answers it (§85).
              feedback="subtle"
              accessibilityRole="button"
              accessibilityLabel="Forgot password?"
              hitSlop={hitSlopFor(s(board(SIGN_IN.forgotHeight)))}
              onPress={() => setResetOpen(true)}
              style={[
                styles.forgot,
                {
                  marginTop: s(board(SIGN_IN.forgotTop)),
                  marginBottom: s(board(SIGN_IN.forgotFloor)),
                },
              ]}
            >
              <Text variant="callout" color="textSecondary" style={styles.underline}>
                Forgot password?
              </Text>
            </Pressable>

            <Button
              label="Sign in"
              size="xl"
              block
              onPress={submit}
              loading={signInRequest.isPending}
              style={{ marginTop: s(board(SIGN_IN.ctaTop)) }}
            />

            {(refused && !validation.ok) || serverError ? (
              <Text
                variant="callout"
                color="danger"
                align="center"
                accessibilityLiveRegion="polite"
                style={{ marginTop: s(board(SIGN_IN.fieldErrorGap)) }}
              >
                {refused && !validation.ok ? FIX_FIRST : serverError}
              </Text>
            ) : null}

            <AuthDivider
              margin={signInDividerMargin}
              gap={SIGN_IN.dividerGap}
              hairline={SIGN_IN.hairline}
            />

            <GoogleButton
              height={SIGN_IN.googleHeight}
              logo={SIGN_IN.googleLogo}
              gap={SIGN_IN.googleGap}
              hairline={SIGN_IN.hairline}
              onPress={google}
            />

            {appleSignInShown() ? (
              <View style={{ marginTop: s(board(SIGN_IN.fieldGap)) }}>
                <AppleButton
                  height={SIGN_IN.googleHeight}
                  logo={SIGN_IN.googleLogo}
                  gap={SIGN_IN.googleGap}
                  onPress={apple}
                />
              </View>
            ) : null}

            <AuthFooterLink
              prompt="Don’t have an account?"
              action="Create one"
              top={SIGN_IN.footerTop}
              height={SIGN_IN.footerHeight}
              gap={SIGN_IN.footerGap}
              floor={SIGN_IN.floor}
              // Replace, not push, and sign-up's footer replaces back (§85): the two forms swap in
              // place, so however often the reader switches, back leaves for where they came from.
              onPress={() => router.replace('/(auth)/sign-up')}
            />
          </Reveal>
        )}
      </Screen>

      {/* A sibling of the page, never a child of its scroller: the sheet’s root is an absolute fill. */}
      <ConfirmSheet
        open={resetOpen}
        tone="neutral"
        title={RESET.title}
        message={RESET.message}
        confirmLabel={RESET.confirmLabel}
        cancelLabel="Close"
        onConfirm={() => {
          setResetOpen(false);
          if (backendAuth) openExternalUrl(`${WEB_URL}/sign-in`);
        }}
        onCancel={() => setResetOpen(false)}
      />
    </>
  );
}

const useStyles = scaledSheet(() => ({
  centred: { alignItems: 'center' },
  forgot: { alignSelf: 'flex-end' },
  underline: { textDecorationLine: 'underline' },
}));
