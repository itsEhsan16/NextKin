'use client';

import { useState } from 'react';

import { useAdminJobBoardSummary } from '@nextkin/shared/queries';

import { formatCount } from '../../format';
import { AdminBadge } from '../../ui/AdminBadge';
import { AdminPage } from '../../ui/AdminPage';
import { ButtonGroup } from '../../ui/ButtonGroup';
import { StatCard } from '../../ui/StatCard';
import { AddCategoryDialog } from '../jobBoards/AddCategoryDialog';
import { AddCompanyDialog } from '../jobBoards/AddCompanyDialog';
import { CategoriesCard } from '../jobBoards/CategoriesCard';
import { CompaniesCard } from '../jobBoards/CompaniesCard';
import { aiSortCaption, matchingCaption } from '../jobBoards/jobBoardsFormat';
import { GapsCard } from '../jobBoards/GapsCard';
import { NoteBar } from '../ui/BusinessParts';

type Tab = 'companies' | 'categories' | 'gaps';

/**
 * Job boards (toreview §288; no Figma board yet, built from the admin kit): the public company
 * boards we fetch twice a day, the categories their jobs are sorted into, and the roles users
 * want that no category covers. Every change is audited.
 */
export function JobBoardsScreen() {
  const summary = useAdminJobBoardSummary();
  const [tab, setTab] = useState<Tab>('companies');
  const [addingCompany, setAddingCompany] = useState(false);
  const [addingCategory, setAddingCategory] = useState<{ role?: string } | null>(null);
  const data = summary.data;
  const stat = <T,>(pick: (d: NonNullable<typeof data>) => T) => (data ? pick(data) : undefined);

  return (
    <AdminPage
      title="Job boards"
      subtitle="Company boards fetched twice a day, sorted into categories and served in job search. Every change is audited."
    >
      <div className="grid grid-cols-2 gap-4 @admin-md/admin:grid-cols-3">
        <StatCard
          icon="Database01"
          title="Open jobs"
          value={summary.isError ? '—' : stat((d) => formatCount(d.openJobs))}
          caption={
            data ? `${formatCount(data.closedJobs)} closed after leaving their board` : undefined
          }
        />
        <StatCard
          icon="Building07"
          title="Boards"
          value={summary.isError ? '—' : stat((d) => formatCount(d.companies.enabled))}
          badge={
            data && data.companies.failing > 0 ? (
              <AdminBadge tone="warning" dot>
                {formatCount(data.companies.failing)} failing
              </AdminBadge>
            ) : undefined
          }
          caption={data ? `on, of ${formatCount(data.companies.total)} on the list` : undefined}
        />
        <StatCard
          icon="RefreshCw01"
          title="Last 24 hours"
          value={summary.isError ? '—' : stat((d) => formatCount(d.lastDay.boards))}
          caption={
            data
              ? `boards fetched · ${formatCount(data.lastDay.stored)} jobs kept, ${formatCount(data.lastDay.closed)} closed`
              : undefined
          }
        />
        <StatCard
          icon="Clock"
          title="Fetch cycle"
          value={summary.isError ? '—' : stat((d) => `${d.settings.cycleHours} h`)}
          caption={
            data ? `a new category needs ${data.settings.categoryMinUsers} users` : undefined
          }
        />
        <StatCard
          icon="Stars02"
          title="AI sorting"
          value={summary.isError ? '—' : stat((d) => formatCount(d.aiSort.sorted))}
          badge={
            data && data.aiSort.failed > 0 ? (
              <AdminBadge tone="warning" dot>
                {formatCount(data.aiSort.failed)} unanswered
              </AdminBadge>
            ) : undefined
          }
          caption={data ? aiSortCaption(data.aiSort) : undefined}
        />
        <StatCard
          icon="Users01"
          title="Matching"
          value={summary.isError ? '—' : stat((d) => formatCount(d.matching.usersMatched))}
          caption={data ? matchingCaption(data.matching) : undefined}
        />
      </div>

      <ButtonGroup
        label="Job boards view"
        size="md"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'companies', label: 'Companies' },
          { id: 'categories', label: 'Categories' },
          { id: 'gaps', label: 'Roles with no category' },
        ]}
      />

      {tab === 'companies' && <CompaniesCard onAdd={() => setAddingCompany(true)} />}
      {tab === 'categories' && <CategoriesCard onAdd={() => setAddingCategory({})} />}
      {tab === 'gaps' && <GapsCard onMake={(role) => setAddingCategory({ role })} />}

      <NoteBar icon="InfoCircle" title="How jobs are kept">
        Only jobs in an enabled category are stored. A job leaving its board is closed at the
        board’s next fetch; a failed fetch closes nothing.
      </NoteBar>

      <AddCompanyDialog open={addingCompany} onOpenChange={setAddingCompany} />
      <AddCategoryDialog
        key={addingCategory?.role ?? 'new'}
        open={addingCategory !== null}
        onOpenChange={(open) => !open && setAddingCategory(null)}
        {...(addingCategory?.role ? { role: addingCategory.role } : {})}
      />
    </AdminPage>
  );
}
