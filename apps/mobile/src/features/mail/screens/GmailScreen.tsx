import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { useCurrentUser } from '@/data/queries';
import { a11yButton } from '@/lib';
import { useTheme } from '@/theme';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { StateView } from '@/ui/StateView';
import { Text } from '@/ui/Text';
import { showAppToast } from '@/ui/Toast';

import { gmailConfigured, gmailNeedsBuild, type GmailAccessError } from '../googleAuth';
import { connectGmail, disconnectGmail, useMailAccount, useMailStore } from '../mailStore';

/** Where a person withdraws NextKin's Gmail access themselves. */
export const GOOGLE_CONNECTIONS_URL = 'https://myaccount.google.com/connections';

export const GMAIL_TITLE = 'Gmail';
export const GMAIL_PRIVACY_NOTE =
  'Read-only. Your emails are read on this phone and never sent to NextKin. You choose every change.';

const ERROR_LINE: Partial<Record<GmailAccessError, string>> = {
  scope_denied: 'Gmail wasn’t ticked on Google’s screen, so nothing was connected. Try again.',
  failed: 'We couldn’t reach Google. Check your connection and try again.',
};

/**
 * Profile → Settings → Gmail (spec-derived, no board yet; `toreview.md` §275). Connecting asks
 * Google for read-only Gmail access on this phone; replies from companies then show as cards on
 * the Applied list, and nothing changes until the person taps Update.
 */
export function GmailScreen() {
  const { spacing, sizes } = useTheme();
  const userId = useCurrentUser().data?.id;
  const router = useRouter();
  useMailAccount(userId);
  const mailbox = useMailStore((state) =>
    state.userId === userId ? state.device.mailbox : undefined,
  );
  const phase = useMailStore((state) => state.phase);
  const error = useMailStore((state) => state.error);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const errorLine = phase === 'error' && error ? ERROR_LINE[error] : undefined;

  const header = <ScreenHeader title={GMAIL_TITLE} onBack={() => router.back()} />;

  if (!gmailConfigured() || gmailNeedsBuild()) {
    return (
      <Screen header={header} headerStyle={{ paddingTop: spacing.headerTop }}>
        <StateView
          icon="Mail01"
          title="Not available in this version"
          message="Connecting Gmail needs the NextKin app from the store. It isn’t in this preview."
        />
      </Screen>
    );
  }

  const connect = async () => {
    if (userId && (await connectGmail(userId))) showAppToast('Gmail connected');
  };
  const disconnect = async () => {
    setConfirmOpen(false);
    if (!userId) return;
    await disconnectGmail(userId);
    showAppToast('Gmail disconnected');
  };

  return (
    <>
      <Screen
        scroll
        edges={['top', 'bottom']}
        header={header}
        headerStyle={{ paddingBottom: spacing[4] }}
        contentContainerStyle={{ gap: spacing[4], paddingBottom: spacing[8] }}
      >
        <Card radius="card" padding={spacing[4]} style={{ gap: spacing[3] }}>
          <Text variant="calloutStrong">{mailbox ? 'Connected' : 'Not connected'}</Text>
          <Text variant="footnote" color="textSecondary">
            {mailbox
              ? `Reading ${mailbox} on this phone for replies from companies you applied to.`
              : 'Spot replies from companies you applied to, and update your applications in a tap.'}
          </Text>
          {mailbox ? (
            <Button
              label="Disconnect"
              variant="dangerOutline"
              onPress={() => setConfirmOpen(true)}
            />
          ) : (
            <Button
              label="Connect Gmail"
              loading={phase === 'connecting'}
              disabled={!userId}
              onPress={() => void connect()}
            />
          )}
          {errorLine ? (
            <Text variant="footnote" color="danger" accessibilityRole="alert">
              {errorLine}
            </Text>
          ) : null}
        </Card>

        <View style={{ gap: spacing[2] }}>
          <Text variant="footnote" color="textSecondary">
            {GMAIL_PRIVACY_NOTE}
          </Text>
          <Text variant="footnote" color="textSecondary">
            Only emails from companies you applied to, and from the hiring systems they use, are
            read. Attachments never are.
          </Text>
          <Pressable
            {...a11yButton('Manage access in your Google Account', 'Opens Google in the browser')}
            feedback="subtle"
            onPress={() => void Linking.openURL(GOOGLE_CONNECTIONS_URL)}
            style={{
              alignSelf: 'flex-start',
              justifyContent: 'center',
              minHeight: sizes.minHitTarget,
            }}
          >
            <Text variant="footnoteStrong" color="brand">
              Manage access in your Google Account
            </Text>
          </Pressable>
        </View>
      </Screen>
      <ConfirmSheet
        open={confirmOpen}
        tone="neutral"
        title="Disconnect Gmail?"
        message="NextKin stops reading your email on this phone and forgets the mailbox."
        confirmLabel="Disconnect"
        cancelLabel="Keep it"
        onConfirm={() => void disconnect()}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
