'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';

import { SUPPORT_TOPIC_LABEL, type AdminTicket } from '@nextkin/shared/models';
import { useReplyToTicket, useSetTicketStatus } from '@nextkin/shared/queries';

import { showToast } from '@/lib/toast';
import { Skeleton } from '@/ui/Skeleton';

import { errorMessage } from '../../content/format';
import { AdminBadge } from '../../ui/AdminBadge';
import { AdminCard } from '../../ui/AdminCard';
import { adminButton } from '../../ui/adminButton';
import { TextArea } from '../../ui/AdminForm';
import { formatReceived, masked } from '../trustFormat';

const REPLY_MAX = 4000;

/** The ticket in focus: who wrote and what, the replies so far, and the next one. */
export function TicketCard({ ticket }: { ticket: AdminTicket | undefined }) {
  const reply = useReplyToTicket();
  const setStatus = useSetTicketStatus();
  const [message, setMessage] = useState('');

  if (!ticket) {
    return (
      <AdminCard icon="Mail01" title="Ticket" bodyClassName="gap-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </AdminCard>
    );
  }

  const open = ticket.status === 'open';
  const text = message.trim();
  const busy = reply.isPending || setStatus.isPending;

  const send = () =>
    reply.mutate(
      { id: ticket.id, message: text },
      {
        onSuccess: () => {
          setMessage('');
          showToast('Reply saved. The email is on its way.');
        },
        onError: (error) => showToast(errorMessage(error), { tone: 'error' }),
      },
    );
  const move = () =>
    setStatus.mutate(
      { id: ticket.id, status: open ? 'closed' : 'open' },
      {
        onSuccess: () => showToast(open ? 'Ticket closed' : 'Ticket reopened'),
        onError: (error) => showToast(errorMessage(error), { tone: 'error' }),
      },
    );

  return (
    <AdminCard
      icon="Mail01"
      title={SUPPORT_TOPIC_LABEL[ticket.topic]}
      trailing={
        <AdminBadge tone={open ? 'warning' : 'neutral'} dot>
          {open ? 'Open' : 'Closed'}
        </AdminBadge>
      }
      bodyClassName="gap-5"
    >
      <div className="flex flex-col gap-0.5 text-body-s">
        <p className="break-words font-semibold text-text-primary">
          {ticket.email ?? 'Deleted account'}
        </p>
        <p className="text-text-secondary">
          Received {formatReceived(ticket.createdAt)} ·{' '}
          <Link
            href={`/admin/users/${ticket.userId}` as Route}
            className="rounded-tag font-semibold text-brand-700 hover:text-brand-600 focus-visible:outline-2 focus-visible:outline-brand-600"
          >
            {masked('user', ticket.userId)}
          </Link>
        </p>
        {ticket.requestId && (
          <p className="break-all text-text-tertiary">Error reference {ticket.requestId}</p>
        )}
      </div>

      <blockquote className="whitespace-pre-wrap break-words rounded-admin-md border border-neutral-200 bg-neutral-50 px-3.5 py-3 text-body-s text-neutral-800">
        {ticket.message}
      </blockquote>

      {ticket.replies.length > 0 && (
        <ul aria-label="Replies" className="flex flex-col gap-3">
          {ticket.replies.map((entry) => (
            <li
              key={entry.id}
              className="flex flex-col gap-1 border-l-2 border-brand-200 pl-3.5 text-body-s"
            >
              <p className="text-text-secondary">
                <span className="font-semibold text-text-primary">{entry.staff}</span> ·{' '}
                {formatReceived(entry.createdAt)} ·{' '}
                {entry.emailedAt ? 'Emailed' : 'Email on its way'}
              </p>
              <p className="whitespace-pre-wrap break-words text-neutral-800">{entry.message}</p>
            </li>
          ))}
        </ul>
      )}

      {open && ticket.email && (
        <TextArea
          label="Reply"
          value={message}
          maxLength={REPLY_MAX}
          rows={5}
          onChange={(event) => setMessage(event.target.value)}
          hint={`Sent by email to ${ticket.email}.`}
        />
      )}
      <div className="flex gap-3">
        <button
          type="button"
          onClick={move}
          disabled={busy}
          className={`${adminButton.secondary} flex-1`}
        >
          {open ? 'Close ticket' : 'Reopen ticket'}
        </button>
        {open && ticket.email && (
          <button
            type="button"
            onClick={send}
            disabled={busy || text === ''}
            className={`${adminButton.primary} flex-1`}
          >
            {reply.isPending ? 'Sending…' : 'Send reply'}
          </button>
        )}
      </div>
    </AdminCard>
  );
}
