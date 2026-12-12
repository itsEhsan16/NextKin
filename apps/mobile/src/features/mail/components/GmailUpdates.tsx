import type { ApplicationStatus, ApplicationWithJob } from '@nextkin/shared/models';
import { APPLICATION_STATUS_CHOICES } from '@nextkin/shared/models';
import { suggestStatus, type MailDateParts, type MailSuggestion } from '@nextkin/shared/mail';
import { useRouter } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { AppState, Linking, View } from 'react-native';

import { a11yButton, formatRelativeTime, formatWeekdayDate } from '@/lib';
import { useTheme } from '@/theme';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { LogoTile } from '@/ui/LogoTile';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

import { gmailConfigured } from '../googleAuth';
import { resolveSuggestion, scanGmail, useMailAccount, useMailStore } from '../mailStore';

export const KIND_LINE: Record<MailSuggestion['kind'], string> = {
  confirmation: 'Confirmed your application',
  assessment: 'Sent you an assessment',
  interview: 'Invited you to interview',
  rejection: 'Isn’t moving forward',
  offer: 'Made you an offer',
};

export const GMAIL_ROUTE = '/account/gmail';

const stageLabel = (status: ApplicationStatus): string =>
  APPLICATION_STATUS_CHOICES.find((choice) => choice.status === status)?.label ?? status;

/** An email's interview day as an instant on this phone; an untimed day is kept at local noon. */
export const interviewInstant = (parts: MailDateParts): string =>
  new Date(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour ?? 12,
    parts.minute ?? 0,
  ).toISOString();

export type GmailUpdatesProps = {
  userId: string | undefined;
  rows: readonly ApplicationWithJob[];
  /** Saves the status the person chose, through the screen's ordinary status call. */
  onApply: (row: ApplicationWithJob, status: ApplicationStatus, interviewAt?: string) => void;
};

/**
 * "Updates from Gmail" over the Applied list (spec-derived, no board yet; `toreview.md` §275).
 * Scans when the list arrives and each time the app comes back to the front. Each card is a
 * suggestion: nothing changes until the person taps Update.
 */
export function GmailUpdates({ userId, rows, onApply }: GmailUpdatesProps) {
  const { spacing } = useTheme();
  const router = useRouter();
  useMailAccount(userId);
  const ours = useMailStore((state) => state.userId === userId);
  const device = useMailStore((state) => state.device);
  const phase = useMailStore((state) => state.phase);
  const suggestions = useMailStore((state) => state.suggestions);

  const connected = ours && !!device.mailbox;
  const hasRows = rows.length > 0;
  useEffect(() => {
    if (!connected || !hasRows || !userId) return;
    void scanGmail(userId, rows);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void scanGmail(userId, rows);
    });
    return () => sub.remove();
    // Once per arrival and per return to the app: a status change shouldn't rescan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, hasRows, userId]);

  // A card the list has already caught up with (changed by hand, or on another device) goes.
  const cards = useMemo(
    () =>
      suggestions.flatMap((card) => {
        const row = rows.find((r) => r.application.id === card.applicationId);
        if (!row) return [];
        const still = suggestStatus(row.application.status, card.kind, {
          interviewAt: row.application.interviewAt,
          interviewDate: card.interviewDate,
        });
        return still ? [{ card, row }] : [];
      }),
    [suggestions, rows],
  );

  if (!gmailConfigured() || !ours || !userId) return null;
  if (!connected) {
    return (
      <Card radius="card" padding={spacing[4]} style={{ gap: spacing[3] }}>
        <Text variant="footnote" color="textSecondary">
          Spot replies from companies in your Gmail, read only on this phone.
        </Text>
        <Button
          label="Connect Gmail"
          variant="secondary"
          onPress={() => router.push(GMAIL_ROUTE)}
        />
      </Card>
    );
  }

  const status =
    phase === 'scanning'
      ? 'Checking Gmail…'
      : phase === 'expired'
        ? 'Gmail access ended. Connect it again in Gmail settings.'
        : phase === 'error'
          ? 'We couldn’t check Gmail. Try again.'
          : device.lastScanAt
            ? `Gmail checked ${formatRelativeTime(device.lastScanAt).toLowerCase()}`
            : 'Gmail connected.';

  return (
    <View accessibilityLabel="Updates from Gmail" style={{ gap: spacing[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
        <Text
          variant="footnote"
          color={phase === 'error' ? 'danger' : 'textSecondary'}
          accessibilityLiveRegion="polite"
          style={{ flex: 1 }}
        >
          {status}
          {phase === 'done' && cards.length === 0 ? ' Nothing new.' : ''}
        </Text>
        <Button
          label={phase === 'expired' ? 'Reconnect' : 'Check Gmail'}
          variant="secondary"
          loading={phase === 'scanning'}
          onPress={() =>
            phase === 'expired' ? router.push(GMAIL_ROUTE) : void scanGmail(userId, rows)
          }
        />
      </View>
      {cards.map(({ card, row }) => (
        <SuggestionCard
          key={card.messageId}
          card={card}
          row={row}
          onUpdate={() => {
            const interviewAt =
              card.status === 'interview' && card.interviewDate
                ? interviewInstant(card.interviewDate)
                : undefined;
            onApply(row, card.status, interviewAt);
            resolveSuggestion(userId, card.messageId);
          }}
          onDismiss={() => resolveSuggestion(userId, card.messageId)}
        />
      ))}
    </View>
  );
}

function SuggestionCard({
  card,
  row,
  onUpdate,
  onDismiss,
}: {
  card: MailSuggestion;
  row: ApplicationWithJob;
  onUpdate: () => void;
  onDismiss: () => void;
}) {
  const { spacing, sizes } = useTheme();
  const { job } = row;
  const heading = `${job.company} · ${job.title}`;
  const stage = stageLabel(card.status);
  const day =
    card.status === 'interview' && card.interviewDate
      ? formatWeekdayDate(interviewInstant(card.interviewDate))
      : undefined;

  return (
    <Card radius="card" padding={spacing[4]} style={{ gap: spacing[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] }}>
        <LogoTile name={job.company} logoUrl={job.companyLogoUrl} />
        <View style={{ flex: 1, gap: spacing[1] }}>
          <Text variant="footnoteStrong" numberOfLines={1}>
            {heading}
          </Text>
          <Text variant="footnote" color="textSecondary">
            {KIND_LINE[card.kind]} · {formatWeekdayDate(card.receivedAt)}
          </Text>
          {card.evidence[0] ? (
            <Text variant="footnote" color="textTertiary" numberOfLines={2}>
              “{card.evidence[0]}”
            </Text>
          ) : null}
          <Text variant="footnoteStrong" color="textSecondary">
            {day ? `Move to ${stage} · ${day}` : `Move to ${stage}`}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
        <Button label="Update" size="md" onPress={onUpdate} style={{ flex: 1 }} />
        <Button
          label="Not right"
          variant="ghost"
          size="md"
          onPress={onDismiss}
          style={{ flex: 1 }}
        />
      </View>
      <Pressable
        {...a11yButton('View in Gmail', 'Opens the email in Gmail')}
        feedback="subtle"
        onPress={() =>
          void Linking.openURL(
            `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(card.threadId)}`,
          )
        }
        style={{ minHeight: sizes.minHitTarget, justifyContent: 'center', alignSelf: 'flex-start' }}
      >
        <Text variant="footnoteStrong" color="brand">
          View in Gmail
        </Text>
      </Pressable>
    </Card>
  );
}
