'use client';

import { SUPPORT_TOPIC_LABEL, type AdminTicketRow } from '@nextkin/shared/models';

import { cn } from '@/lib/cn';

import { AdminBadge } from '../../ui/AdminBadge';
import { adminTable } from '../../ui/AdminTable';
import { formatReceived } from '../trustFormat';

const th = cn(adminTable.th, 'px-2 first:pl-6 last:pr-4');
const td = cn(adminTable.td, 'px-2 first:pl-6 last:pr-4');

/** One ticket per row: its topic and first words, when it came in, its replies and its status. */
export function TicketsTable({
  rows,
  focused,
  onFocus,
}: {
  rows: AdminTicketRow[];
  focused: string | null;
  onFocus: (id: string) => void;
}) {
  return (
    <table className={cn(adminTable.table, 'min-w-[720px]')}>
      <thead className={adminTable.head}>
        <tr>
          <th scope="col" className={th}>
            Message
          </th>
          <th scope="col" className={cn(th, 'w-[146px]')}>
            Received
          </th>
          <th scope="col" className={cn(th, 'w-[90px]')}>
            Replies
          </th>
          <th scope="col" className={cn(th, 'w-[110px]')}>
            Status
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.id}
            onClick={() => onFocus(row.id)}
            aria-selected={focused === row.id}
            className={cn(
              adminTable.row,
              'cursor-pointer',
              focused === row.id && 'bg-brand-50 hover:bg-brand-50',
            )}
          >
            <td className={cn(td, 'text-text-primary')}>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onFocus(row.id);
                }}
                className="flex w-full min-w-0 flex-col items-start rounded-tag text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                <span className="font-semibold">{SUPPORT_TOPIC_LABEL[row.topic]}</span>
                <span className="w-full truncate font-normal text-text-secondary">
                  {row.excerpt}
                </span>
              </button>
            </td>
            <td className={td}>
              <time dateTime={row.createdAt}>{formatReceived(row.createdAt)}</time>
            </td>
            <td className={cn(td, 'tabular-nums')}>{row.replies}</td>
            <td className={td}>
              <AdminBadge tone={row.status === 'open' ? 'warning' : 'neutral'} dot>
                {row.status === 'open' ? 'Open' : 'Closed'}
              </AdminBadge>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
