'use client';

import type { AdminJobCategory } from '@nextkin/shared/models';
import { useAdminJobCategories, useSetJobCategoryEnabled } from '@nextkin/shared/queries';

import { cn } from '@/lib/cn';
import { showToast } from '@/lib/toast';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';
import { Switch } from '@/ui/Switch';

import { formatCount } from '../../format';
import { AdminBadge, type AdminBadgeTone } from '../../ui/AdminBadge';
import { AdminCard, CardEmpty } from '../../ui/AdminCard';
import { adminButton } from '../../ui/adminButton';
import { adminTable } from '../../ui/AdminTable';
import { formatDate } from '../businessFormat';
import { IconButton } from '../ui/BusinessParts';

const ORIGIN: Record<AdminJobCategory['origin'], { tone: AdminBadgeTone; label: string }> = {
  seed: { tone: 'neutral', label: 'Starter' },
  auto: { tone: 'brand', label: 'From users’ roles' },
  staff: { tone: 'info', label: 'Added by staff' },
};

/**
 * The categories board jobs are sorted into. Only jobs in an enabled category are stored; a job
 * can sit in several (a Java full stack job is full stack too).
 */
export function CategoriesCard({ onAdd }: { onAdd: () => void }) {
  const categories = useAdminJobCategories();
  const toggle = useSetJobCategoryEnabled();

  const onToggle = (category: AdminJobCategory, enabled: boolean) =>
    !toggle.isPending &&
    toggle.mutate(
      { id: category.id, enabled },
      {
        onSuccess: () => showToast(`${category.label} switched ${enabled ? 'on' : 'off'}`),
        onError: (error) =>
          showToast(error instanceof Error ? error.message : 'That didn’t save.', {
            tone: 'error',
          }),
      },
    );

  return (
    <AdminCard
      icon="Tag01"
      title="Categories"
      trailing={
        <IconButton icon="Plus" onClick={onAdd} className={adminButton.small}>
          Add category
        </IconButton>
      }
      bodyClassName="p-0 overflow-x-auto"
    >
      {categories.isPending ? (
        <div aria-hidden className="flex flex-col gap-4 p-6">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-10 w-full" />
          ))}
        </div>
      ) : categories.isError ? (
        <StateView
          tone="danger"
          title="Couldn’t load the categories"
          actionLabel="Try again"
          onAction={() => void categories.refetch()}
        />
      ) : categories.data.length === 0 ? (
        <CardEmpty
          title="No categories"
          message="Without a category no board job is kept. Add one, or wait for users’ roles to make one."
        />
      ) : (
        <table className={cn(adminTable.table, 'min-w-216')}>
          <thead className={adminTable.head}>
            <tr>
              <th scope="col" className={adminTable.th}>
                Category
              </th>
              <th scope="col" className={cn(adminTable.th, 'w-44')}>
                Made by
              </th>
              <th scope="col" className={cn(adminTable.th, 'w-30')}>
                Open jobs
              </th>
              <th scope="col" className={cn(adminTable.th, 'w-32')}>
                Users wanting
              </th>
              <th scope="col" className={cn(adminTable.th, 'w-32')}>
                Added
              </th>
              <th scope="col" className={cn(adminTable.th, 'w-20')}>
                On
              </th>
            </tr>
          </thead>
          <tbody>
            {categories.data.map((category) => (
              <tr key={category.id} className={adminTable.row}>
                <td className={adminTable.td}>
                  <p className={adminTable.primary}>{category.label}</p>
                  <p className={adminTable.secondary}>
                    {category.slug} · {category.ruleCount} rule{category.ruleCount === 1 ? '' : 's'}
                  </p>
                </td>
                <td className={adminTable.td}>
                  <AdminBadge tone={ORIGIN[category.origin].tone}>
                    {ORIGIN[category.origin].label}
                  </AdminBadge>
                </td>
                <td className={cn(adminTable.td, 'font-semibold text-text-primary')}>
                  {formatCount(category.openJobs)}
                </td>
                <td className={adminTable.td}>{formatCount(category.usersWanting)}</td>
                <td className={adminTable.td}>{formatDate(category.createdAt)}</td>
                <td className={adminTable.td}>
                  <Switch
                    checked={category.enabled}
                    label={`${category.label} ${category.enabled ? 'on' : 'off'}`}
                    onChange={(enabled) => onToggle(category, enabled)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </AdminCard>
  );
}
