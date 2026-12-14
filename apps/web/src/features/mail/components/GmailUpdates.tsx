'use client';

import type { ApplicationStatus, ApplicationWithJob } from '@nextkin/shared/models';
import { suggestStatus, type MailSuggestion } from '@nextkin/shared/mail';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { STAGE_LABEL, STAGE_TONE } from '@/features/applications/applicationStage';
import { formatMonthDay, formatRelativeTime } from '@/lib/format';
import { Button } from '@/ui/Button';
import { Callout } from '@/ui/Callout';
import { CompanyLogo } from '@/ui/CompanyLogo';
import { Tag } from '@/ui/Tag';
import { textLink } from '@/ui/textLink';

import { gmailConfigured } from '../googleToken';
import {
  resolveSuggestion,
  scanGmail,
  toLocalInput,
  useMailAccount,
  useMailStore,
} from '../mailStore';

const KIND_LINE: Record<MailSuggestion['kind'], string> = {
  confirmation: 'Confirmed your application',
  assessment: 'Sent you an assessment',
  interview: 'Invited you to interview',
  rejection: 'Isn’t moving forward',
  offer: 'Made you an offer',
};

export type GmailUpdatesProps = {
  userId: string | undefined;
  rows: readonly ApplicationWithJob[];
  /** Saves the status the person chose, through the page's ordinary status call. */
  onApply: (row: ApplicationWithJob, status: ApplicationStatus, interviewAt?: string) => void;
};

/**
 * "Updates from Gmail" over the Applications list (spec-derived, no board yet; `toreview.md`
 * §275). Scans when the page still holds Google's token, or when the person taps Check Gmail.
 * Each card is a suggestion: nothing changes until they tap Update.
 */
export function GmailUpdates({ userId, rows, onApply }: GmailUpdatesProps) {
  useMailAccount(userId);
  const ours = useMailStore((state) => state.userId === userId);
  const device = useMailStore((state) => state.device);
  const phase = useMailStore((state) => state.phase);
  const suggestions = useMailStore((state) => state.suggestions);

  const connected = ours && !!device.mailbox;
  // Quietly, once the list is here, when this page still has a token from earlier.
  const hasRows = rows.length > 0;
  useEffect(() => {
    if (connected && hasRows && userId) void scanGmail(userId, rows, { interactive: false });
    // Once per arrival: a status change shouldn't rescan.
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
      <Callout tone="info" className="flex-none">
        Spot replies from companies in your Gmail, read only on this device.{' '}
        <Link href="/settings?tab=connected" className={textLink}>
          Connect Gmail
        </Link>
      </Callout>
    );
  }

  const status =
    phase === 'scanning'
      ? 'Checking Gmail…'
      : phase === 'expired'
        ? 'Gmail access expired. Check again to reconnect.'
        : phase === 'error'
          ? 'We couldn’t check Gmail. Try again.'
          : device.lastScanAt
            ? `Gmail checked ${formatRelativeTime(device.lastScanAt).toLowerCase()}`
            : 'Gmail connected. Check it for replies.';

  return (
    <section aria-label="Updates from Gmail" className="flex flex-none flex-col gap-2">
      <div className="flex items-center gap-3">
        <p
          role="status"
          className={
            phase === 'error'
              ? 'flex-1 text-body-s text-danger-text'
              : 'flex-1 text-body-s text-text-tertiary'
          }
        >
          {status}
          {phase === 'done' && cards.length === 0 ? ' Nothing new.' : ''}
        </p>
        <Button
          variant="secondary"
          size="sm"
          loading={phase === 'scanning'}
          busyLabel="Checking…"
          onClick={() => void scanGmail(userId, rows, { interactive: true })}
        >
          Check Gmail
        </Button>
      </div>
      {cards.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {cards.map(({ card, row }) => (
            <SuggestionCard
              key={card.messageId}
              card={card}
              row={row}
              onUpdate={(interviewAt) => {
                onApply(row, card.status, interviewAt);
                resolveSuggestion(userId, card.messageId);
              }}
              onDismiss={() => resolveSuggestion(userId, card.messageId)}
            />
          ))}
        </ul>
      ) : null}
    </section>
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
  onUpdate: (interviewAt?: string) => void;
  onDismiss: () => void;
}) {
  const { job } = row;
  const [when, setWhen] = useState(card.interviewDate ? toLocalInput(card.interviewDate) : '');
  const interview = card.status === 'interview';
  const heading = `${job.company} · ${job.title}`;

  return (
    <li className="animate-reveal rounded-md border border-border-subtle bg-surface-card px-4 py-3 shadow-card">
      <div className="flex items-start gap-3">
        <CompanyLogo company={job.company} logoUrl={job.companyLogoUrl} variant="inline" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-body-m font-semibold text-text-primary">{heading}</p>
          <p className="text-body-s text-text-secondary">
            {KIND_LINE[card.kind]} · {formatMonthDay(card.receivedAt)}
          </p>
          {card.evidence[0] ? (
            <p className="mt-0.5 truncate text-body-s text-text-tertiary">“{card.evidence[0]}”</p>
          ) : null}
        </div>
        <Tag tone={STAGE_TONE[card.status]}>{STAGE_LABEL[card.status]}</Tag>
      </div>

      {interview ? (
        <label className="mt-3 flex flex-wrap items-center gap-2 text-body-s text-text-secondary">
          Interview on
          <input
            type="datetime-local"
            value={when}
            onChange={(event) => setWhen(event.target.value)}
            className="h-control-sm rounded-md border border-border-default bg-surface-card px-2 text-body-s text-text-primary"
          />
        </label>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          aria-label={`Update ${heading} to ${STAGE_LABEL[card.status]}`}
          onClick={() => onUpdate(interview && when ? new Date(when).toISOString() : undefined)}
        >
          Update
        </Button>
        <Button size="sm" variant="ghost" aria-label={`Not right: ${heading}`} onClick={onDismiss}>
          Not right
        </Button>
        <a
          href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(card.threadId)}`}
          target="_blank"
          rel="noreferrer"
          className={`${textLink} ml-auto text-body-s`}
        >
          View in Gmail
        </a>
      </div>
    </li>
  );
}
