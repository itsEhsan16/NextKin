import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useChangeSignInPassword, useHasSignInPassword } from '@/data/queries';
import { useUnsavedGuard } from '@/navigation';
import { DiscardSheet } from '@/ui/ConfirmSheet';
import { useTheme } from '@/theme';
import { Screen } from '@/ui/Screen';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { StateView } from '@/ui/StateView';

import {
  emptyPasswordDraft,
  NO_PASSWORD_MESSAGE,
  NO_PASSWORD_TITLE,
  PASSWORD_CHANGED,
  PASSWORD_CHANGE_FAILED,
  validatePasswordChange,
  type PasswordDraft,
} from '../accountForms';
import { CHANGE_PASSWORD, PasswordGroup } from '../components/PasswordGroup';
import { useAccountActions } from '../hooks/useAccountActions';

/** Clerk's sentence where it gave one: a leaked password, or two-factor being on. */
const passwordFailure = (error: unknown): string => {
  const { code, message, details } = (error ?? {}) as {
    code?: string;
    message?: string;
    details?: unknown;
  };
  return message && (code === 'CLERK' || details) ? message : PASSWORD_CHANGE_FAILED;
};

/**
 * Change password (V2 §7.1, §8.4), its own page since the UX audit (C9): Email & password keeps a
 * row that opens it, so the three boxes are never on screen beside the email form. The app
 * proxies the change to the identity provider and never verifies anything itself.
 *
 * There is no loading, empty or error state of its own: the form needs no data to draw, and a
 * refused change is printed under the button that caused it.
 */
export function PasswordScreen() {
  const { spacing } = useTheme();
  const actions = useAccountActions();
  const changePassword = useChangeSignInPassword();
  const hasPassword = useHasSignInPassword();

  const [draft, setDraft] = useState<PasswordDraft>(emptyPasswordDraft);
  /** Fields the reader has left. An error on the first keystroke reads as a telling-off. */
  const [touched, setTouched] = useState<Record<string, true>>({});
  const [refused, setRefused] = useState(false);
  const [changed, setChanged] = useState(false);

  const check = validatePasswordChange(draft);
  const errors: Record<string, string> = {};
  for (const [key, message] of Object.entries(check.ok ? {} : check.errors)) {
    if (refused || touched[key]) errors[key] = message;
  }

  const changeField = useCallback((key: keyof PasswordDraft, value: string) => {
    setDraft((entry) => ({ ...entry, [key]: value }));
    setChanged(false);
  }, []);

  const blurField = useCallback((key: keyof PasswordDraft) => {
    setTouched((entry) => ({ ...entry, [key]: true }));
  }, []);

  const submit = useCallback(() => {
    if (!validatePasswordChange(draft).ok) {
      setRefused(true);
      return;
    }
    changePassword.mutate(
      { current: draft.current, next: draft.next },
      {
        onSuccess: () => {
          setDraft(emptyPasswordDraft());
          setTouched({});
          setRefused(false);
          setChanged(true);
        },
      },
    );
  }, [changePassword, draft]);

  const status = changePassword.isError
    ? { message: passwordFailure(changePassword.error), tone: 'danger' as const }
    : changed
      ? { message: PASSWORD_CHANGED }
      : undefined;

  // Typed passwords are never dropped by Back without a question (UX audit F3).
  const typed = Object.values(draft).some((value) => value.length > 0);
  const guard = useUnsavedGuard(typed && !changePassword.isPending);
  const back = () => (typed ? guard.ask(actions.goBack) : actions.goBack());

  return (
    <View style={styles.root}>
      <Screen
        keyboard
        scroll
        edges={['top', 'bottom']}
        header={<ScreenHeader title={CHANGE_PASSWORD} onBack={back} />}
        contentContainerStyle={{ paddingBottom: spacing[8] }}
      >
        {hasPassword ? (
          <PasswordGroup
            draft={draft}
            errors={errors}
            onChange={changeField}
            onBlurField={blurField}
            status={status}
            busy={changePassword.isPending}
            disabled={!check.ok}
            onSubmit={submit}
          />
        ) : (
          <StateView icon="Lock01" title={NO_PASSWORD_TITLE} message={NO_PASSWORD_MESSAGE} />
        )}
      </Screen>
      <DiscardSheet open={guard.open} onConfirm={guard.confirm} onCancel={guard.cancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
