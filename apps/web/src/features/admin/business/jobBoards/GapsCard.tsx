'use client';

import { useAdminCategoryGaps } from '@nextkin/shared/queries';

import { cn } from '@/lib/cn';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';

import { formatCount } from '../../format';
import { AdminBadge } from '../../ui/AdminBadge';
import { AdminCard, CardEmpty } from '../../ui/AdminCard';
import { adminButton } from '../../ui/adminButton';
import { adminTable } from '../../ui/AdminTable';

/**
 * Roles active users want that no category covers. A role reaching the threshold becomes a
 * category on its own at the daily count; staff can make one sooner.
 */
export function GapsCard({ onMake }: { onMake: (role: string) => void }) {
  const gaps = useAdminCategoryGaps();

  return (
    <AdminCard icon="Users01" title="Roles with no category" bodyClassName="p-0 overflow-x-auto">
      {gaps.isPending ? (
        <div aria-hidden className="flex flex-col gap-4 p-6">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-10 w-full" />
          ))}
        </div>
      ) : gaps.isError ? (
        <StateView
          tone="danger"
          title="Couldn’t load the roles"
          actionLabel="Try again"
          onAction={() => void gaps.refetch()}
        />
      ) : gaps.data.roles.length === 0 ? (
        <CardEmpty
          title="Every role is covered"
          message="Each role active users want has a category."
        />
      ) : (
        <>
          <p className="border-b border-neutral-200 px-6 py-3 text-body-s text-text-secondary">
            A role wanted by {formatCount(gaps.data.threshold)} or more active users becomes a
            category on its own each day.
          </p>
          <table className={cn(adminTable.table, 'min-w-180')}>
            <thead className={adminTable.head}>
              <tr>
                <th scope="col" className={adminTable.th}>
                  Role
                </th>
                <th scope="col" className={cn(adminTable.th, 'w-36')}>
                  Users
                </th>
                <th scope="col" className={cn(adminTable.th, 'w-50')}>
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {gaps.data.roles.map((gap) => (
                <tr key={gap.role} className={adminTable.row}>
                  <td className={adminTable.td}>
                    <p className={adminTable.primary}>{gap.example}</p>
                    <p className={adminTable.secondary}>{gap.role}</p>
                  </td>
                  <td className={adminTable.td}>
                    <AdminBadge tone={gap.users >= gaps.data.threshold ? 'brand' : 'neutral'}>
                      {formatCount(gap.users)} user{gap.users === 1 ? '' : 's'}
                    </AdminBadge>
                  </td>
                  <td className={cn(adminTable.td, 'text-right')}>
                    {gap.canMake ? (
                      <button
                        type="button"
                        onClick={() => onMake(gap.example)}
                        className={adminButton.small}
                      >
                        Make a category
                      </button>
                    ) : (
                      <span className="text-text-tertiary">Too general</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </AdminCard>
  );
}
