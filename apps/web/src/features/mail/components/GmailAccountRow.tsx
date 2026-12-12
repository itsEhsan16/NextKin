'use client';

import { showToast } from '@/lib/toast';
import { Button } from '@/ui/Button';
import { SettingsEmailIllustration } from '@/ui/illustrations';
import { Tag } from '@/ui/Tag';
import { textLink } from '@/ui/textLink';

import type { GmailAccessError } from '../googleToken';
import { connectGmail, disconnectGmail, useMailAccount, useMailStore } from '../mailStore';

/** Where a person withdraws NextKin's Gmail access themselves. */
export const GOOGLE_CONNECTIONS_URL = 'https://myaccount.google.com/connections';

const ERROR_LINE: Partial<Record<GmailAccessError, string>> = {
  scope_denied: 'Gmail wasn’t ticked on Google’s screen, so nothing was connected. Try again.',
  failed: 'We couldn’t reach Google. Check your connection and try again.',
};

/**
 * "Gmail" on Settings → Connected accounts (spec-derived, no board yet; `toreview.md` §275).
 * Connecting asks Google for read-only Gmail access in this browser. The mail is read here, never
 * on NextKin's servers, and only to suggest status changes the person confirms on Applications.
 * Shown only when the Gmail client id is set (`gmailConfigured`).
 */
export function GmailAccountRow({ userId }: { userId: string | undefined }) {
  useMailAccount(userId);
  const mailbox = useMailStore((state) =>
    state.userId === userId ? state.device.mailbox : undefined,
  );
  const phase = useMailStore((state) => state.phase);
  const error = useMailStore((state) => state.error);
  const errorLine = phase === 'error' && error ? ERROR_LINE[error] : undefined;

  const connect = async () => {
    if (!userId) return;
    if (await connectGmail(userId)) showToast('Gmail connected');
  };
  const disconnect = () => {
    if (!userId) return;
    disconnectGmail(userId);
    showToast('Gmail disconnected');
  };

  return (
    <li className="rounded-md bg-neutral-50 px-5 py-4">
      <div className="flex flex-wrap items-center gap-4">
        <span
          aria-hidden
          className="flex size-12 shrink-0 items-center justify-center rounded-md border border-border-subtle bg-surface-card shadow-card"
        >
          <SettingsEmailIllustration className="h-auto w-7" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body-l text-text-primary">Gmail</p>
          <p className="text-body-s text-text-tertiary">
            {mailbox
              ? `Reading ${mailbox} on this device for replies from companies.`
              : 'Spot replies from companies you applied to, and update your applications.'}
          </p>
        </div>
        {mailbox ? (
          <Button variant="secondary" className="min-w-24" onClick={disconnect}>
            Disconnect
          </Button>
        ) : (
          <Button
            className="min-w-24"
            aria-label="Connect Gmail"
            loading={phase === 'connecting'}
            busyLabel="Connecting…"
            disabled={!userId}
            onClick={() => void connect()}
          >
            Connect
          </Button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border-subtle pt-4">
        <p className="min-w-0 flex-1 basis-72 text-body-s text-text-tertiary">
          Read-only. Your emails are read on this device and never sent to NextKin; you choose every
          change.{' '}
          <a href={GOOGLE_CONNECTIONS_URL} target="_blank" rel="noreferrer" className={textLink}>
            Manage access in your Google Account
          </a>
        </p>
        <Tag tone={mailbox ? 'success' : 'neutral'} shape="pill" className="gap-1.5">
          <span aria-hidden className="size-1.5 rounded-full bg-current" />
          {mailbox ? 'Connected' : 'Not connected'}
        </Tag>
      </div>
      {errorLine ? (
        <p role="alert" className="mt-2 text-body-s text-danger-text">
          {errorLine}
        </p>
      ) : null}
    </li>
  );
}
