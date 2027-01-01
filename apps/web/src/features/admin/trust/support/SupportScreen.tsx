'use client';

import { useState } from 'react';

import type { SupportTicketFilter } from '@nextkin/shared/models';
import { useAdminTicket, useAdminTickets } from '@nextkin/shared/queries';

import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';

import { formatCount } from '../../format';
import { AdminBadge } from '../../ui/AdminBadge';
import { AdminCard, CardEmpty } from '../../ui/AdminCard';
import { AdminPage } from '../../ui/AdminPage';
import { Pager, TableToolbar } from '../../ui/AdminTable';
import { ButtonGroup } from '../../ui/ButtonGroup';
import { TicketCard } from './TicketCard';
import { TicketsTable } from './TicketsTable';

const EMPTY: Record<SupportTicketFilter, { title: string; message: string }> = {
  open: { title: 'No open tickets', message: 'Everyone who wrote in has an answer.' },
  closed: { title: 'No closed tickets', message: 'Tickets you close show here.' },
  all: { title: 'No tickets', message: 'Messages people send from Help show here.' },
};

/**
 * Support (audit A4): what people sent from Help, newest first, beside the ticket in focus. It is
 * laid out as Abuse reports is. Opening a ticket, replying and closing are written to the audit
 * log on the server.
 */
export function SupportScreen() {
  const [filter, setFilter] = useState<SupportTicketFilter>('open');
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<string | null>(null);

  const tickets = useAdminTickets(filter, page);
  const list = tickets.data;
  const ticket = useAdminTicket(chosen);

  const tabs: { id: SupportTicketFilter; label: string; count?: number; countTone?: 'brand' }[] = [
    {
      id: 'open',
      label: 'Open',
      countTone: 'brand',
      ...(list ? { count: list.counts.open } : {}),
    },
    { id: 'closed', label: 'Closed' },
    { id: 'all', label: 'All' },
  ];

  return (
    <AdminPage
      title="Support"
      subtitle="Messages people send from Help. Replies go out by email, and every action is audited."
    >
      <div className="grid items-start gap-6 @admin-2xl/admin:grid-cols-[minmax(0,1fr)_440px]">
        <AdminCard
          icon="Mail01"
          title="Tickets"
          trailing={list && <AdminBadge tone="neutral">{formatCount(list.counts.all)}</AdminBadge>}
          bodyClassName="p-0"
        >
          <TableToolbar>
            <ButtonGroup
              label="Ticket status"
              size="md"
              options={tabs}
              value={filter}
              onChange={(next) => {
                setFilter(next);
                setPage(1);
                setChosen(null);
              }}
            />
          </TableToolbar>
          {tickets.isPending ? (
            <div aria-hidden className="flex flex-col gap-4 p-6">
              {Array.from({ length: 8 }, (_, index) => (
                <Skeleton key={index} className="h-10 w-full" />
              ))}
            </div>
          ) : tickets.isError ? (
            <StateView
              tone="danger"
              title="Couldn’t load the tickets"
              actionLabel="Try again"
              onAction={() => void tickets.refetch()}
            />
          ) : list && list.rows.length === 0 ? (
            <CardEmpty title={EMPTY[filter].title} message={EMPTY[filter].message} />
          ) : (
            list && (
              <>
                <div className="overflow-x-auto">
                  <TicketsTable rows={list.rows} focused={chosen} onFocus={setChosen} />
                </div>
                <Pager page={list.page} pages={list.pages} onPage={setPage} />
              </>
            )
          )}
        </AdminCard>

        {chosen ? (
          ticket.isError ? (
            <AdminCard icon="Mail01" title="Ticket">
              <StateView
                tone="danger"
                title="Couldn’t open this ticket"
                actionLabel="Try again"
                onAction={() => void ticket.refetch()}
              />
            </AdminCard>
          ) : (
            // Keyed by the ticket, so a half-written reply never moves to someone else's.
            <TicketCard key={chosen} ticket={ticket.data} />
          )
        ) : (
          list &&
          list.rows.length > 0 && (
            <AdminCard icon="Mail01" title="Ticket">
              <CardEmpty
                title="Choose a ticket"
                message="Opening one shows the message and the person’s email."
              />
            </AdminCard>
          )
        )}
      </div>
    </AdminPage>
  );
}
