'use client';

import { useMemo, useState } from 'react';

import { BOARD_SOURCE_LABEL, type AdminBoardCompany } from '@nextkin/shared/models';
import {
  useAdminBoardCompanies,
  useFetchBoardCompanyNow,
  useSetBoardCompanyEnabled,
} from '@nextkin/shared/queries';

import { cn } from '@/lib/cn';
import { showToast } from '@/lib/toast';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';
import { Switch } from '@/ui/Switch';

import { formatCount } from '../../format';
import { AdminBadge } from '../../ui/AdminBadge';
import { AdminCard, CardEmpty } from '../../ui/AdminCard';
import { adminButton } from '../../ui/adminButton';
import { adminTable, TableToolbar } from '../../ui/AdminTable';
import { SearchField } from '../../ui/SearchField';
import { IconButton, RowMenu } from '../ui/BusinessParts';
import { boardPageUrl, ORIGIN_LABEL, relativeTime, statusOf } from './jobBoardsFormat';

const failed = (error: unknown) =>
  showToast(error instanceof Error ? error.message : 'That didn’t save.', { tone: 'error' });

/** Every company board we fetch: its last fetch, the jobs it holds open, and its switch. */
export function CompaniesCard({ onAdd }: { onAdd: () => void }) {
  const companies = useAdminBoardCompanies();
  const toggle = useSetBoardCompanyEnabled();
  const fetchNow = useFetchBoardCompanyNow();
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = companies.data ?? [];
    return q
      ? all.filter((c) => `${c.name} ${c.token} ${c.source}`.toLowerCase().includes(q))
      : all;
  }, [companies.data, query]);

  const onToggle = (company: AdminBoardCompany, enabled: boolean) =>
    !toggle.isPending &&
    toggle.mutate(
      { id: company.id, enabled },
      {
        onSuccess: () => showToast(`${company.name} switched ${enabled ? 'on' : 'off'}`),
        onError: failed,
      },
    );

  return (
    <AdminCard
      icon="Building07"
      title="Company boards"
      trailing={
        <IconButton icon="Plus" onClick={onAdd} className={adminButton.small}>
          Add board
        </IconButton>
      }
      bodyClassName="p-0 overflow-x-auto"
    >
      {companies.isPending ? (
        <div aria-hidden className="flex flex-col gap-4 p-6">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-10 w-full" />
          ))}
        </div>
      ) : companies.isError ? (
        <StateView
          tone="danger"
          title="Couldn’t load the company boards"
          actionLabel="Try again"
          onAction={() => void companies.refetch()}
        />
      ) : companies.data.length === 0 ? (
        <CardEmpty
          title="No company boards"
          message="Add a company’s Greenhouse, Lever or Ashby board to start fetching its jobs."
        />
      ) : (
        <>
          <TableToolbar>
            <SearchField
              value={query}
              onChange={setQuery}
              label="Search boards"
              placeholder="Search by company or board"
              className="w-full max-w-80"
            />
            <p className="ml-auto text-body-s text-text-secondary">
              {formatCount(rows.length)} of {formatCount(companies.data.length)}
            </p>
          </TableToolbar>
          {rows.length === 0 ? (
            <CardEmpty title="No board matches" message="Try another company or board name." />
          ) : (
            <table className={cn(adminTable.table, 'min-w-250')}>
              <thead className={adminTable.head}>
                <tr>
                  <th scope="col" className={adminTable.th}>
                    Company
                  </th>
                  <th scope="col" className={cn(adminTable.th, 'w-38')}>
                    Last fetch
                  </th>
                  <th scope="col" className={cn(adminTable.th, 'w-30')}>
                    Next fetch
                  </th>
                  <th scope="col" className={cn(adminTable.th, 'w-30')}>
                    On the board
                  </th>
                  <th scope="col" className={cn(adminTable.th, 'w-28')}>
                    Open here
                  </th>
                  <th scope="col" className={cn(adminTable.th, 'w-20')}>
                    On
                  </th>
                  <th scope="col" className={cn(adminTable.th, 'w-13')}>
                    <span className="sr-only">More</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((company) => {
                  const status = statusOf(company);
                  const note = company.disabledReason ?? company.lastError;
                  return (
                    <tr key={company.id} className={adminTable.row}>
                      <td className={adminTable.td}>
                        <p className={adminTable.primary}>{company.name}</p>
                        <p className={adminTable.secondary}>
                          {BOARD_SOURCE_LABEL[company.source]} · {company.token} ·{' '}
                          {ORIGIN_LABEL[company.origin]}
                        </p>
                      </td>
                      <td className={adminTable.td}>
                        <AdminBadge tone={status.tone} dot>
                          {status.label}
                        </AdminBadge>
                        <p className={cn(adminTable.secondary, 'mt-1')} title={note ?? undefined}>
                          {note ??
                            (company.lastFetchedAt
                              ? relativeTime(company.lastFetchedAt)
                              : 'Not fetched yet')}
                        </p>
                      </td>
                      <td className={adminTable.td}>
                        {company.enabled ? relativeTime(company.nextFetchAt) : '—'}
                      </td>
                      <td className={adminTable.td}>
                        {company.lastJobCount === null ? '—' : formatCount(company.lastJobCount)}
                      </td>
                      <td className={cn(adminTable.td, 'font-semibold text-text-primary')}>
                        {formatCount(company.openJobs)}
                      </td>
                      <td className={adminTable.td}>
                        <Switch
                          checked={company.enabled}
                          label={`${company.name} ${company.enabled ? 'on' : 'off'}`}
                          onChange={(enabled) => onToggle(company, enabled)}
                        />
                      </td>
                      <td className={adminTable.td}>
                        <RowMenu
                          label={company.name}
                          items={[
                            {
                              label: 'Fetch now',
                              onSelect: () =>
                                fetchNow.mutate(company.id, {
                                  onSuccess: () =>
                                    showToast(`${company.name} fetches within a minute`),
                                  onError: failed,
                                }),
                            },
                            {
                              label: 'Open the board',
                              onSelect: () =>
                                window.open(boardPageUrl(company), '_blank', 'noreferrer'),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}
    </AdminCard>
  );
}
