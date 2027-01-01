'use client';

import { useDeferredValue, useState } from 'react';

import type { TemplateSort, TemplateStatus } from '@nextkin/shared/models';
import { useAdminTemplates } from '@nextkin/shared/queries';

import { cn } from '@/lib/cn';
import { AdminIcon } from '@/ui/animated/AdminIcon';
import { FilterCheckboxItem, FilterDropdown } from '@/ui/FilterDropdown';
import { chevronTurn, menuTrigger } from '@/ui/menuMotion';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';

import { AdminCard, CardEmpty } from '../../ui/AdminCard';
import { adminButton } from '../../ui/adminButton';
import { AdminPage } from '../../ui/AdminPage';
import { ButtonGroup } from '../../ui/ButtonGroup';
import { SearchField } from '../../ui/SearchField';
import { TemplateCard } from '../templates/TemplateCard';
import { InfoAlert } from '../ui/ContentBits';

type Tab = 'all' | TemplateStatus;

const SORTS: { id: TemplateSort; label: string }[] = [
  { id: 'most_used', label: 'Most used' },
  { id: 'recent', label: 'Recently edited' },
  { id: 'name', label: 'Name' },
];

/**
 * Templates (Figma 407:1841), read-only (audit M27): the resume templates on record with their
 * certification, state and use. The app and the exports use the templates in the code.
 */
export function TemplatesScreen() {
  const templates = useAdminTemplates();
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<TemplateSort>('most_used');
  const needle = useDeferredValue(query).trim().toLowerCase();

  const all = templates.data ?? [];
  // No count until the list has loaded: a zero there would claim there are no templates.
  const count = (status: Tab) =>
    templates.isSuccess
      ? status === 'all'
        ? all.length
        : all.filter((t) => t.status === status).length
      : undefined;
  const tabOption = (id: Tab, label: string) => ({
    id,
    label,
    count: count(id),
    countTone: id === tab ? ('brand' as const) : ('neutral' as const),
  });
  const shown = all
    .filter(
      (t) =>
        (tab === 'all' || t.status === tab) && (!needle || t.name.toLowerCase().includes(needle)),
    )
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name)
        : sort === 'recent'
          ? b.editedAt.localeCompare(a.editedAt)
          : // Most used keeps the archived ones after the live ones, as the board orders them.
            Number(a.status === 'archived') - Number(b.status === 'archived') || b.inUse - a.inUse,
    );

  return (
    <AdminPage
      title="Templates"
      subtitle="The resume templates on record, and how many resumes use each."
    >
      <InfoAlert title="Read-only">
        Templates ship with a release of NextKin. Adding, publishing or archiving one is done in the
        code, so nothing can be changed here.
      </InfoAlert>
      <div className="flex flex-wrap items-center gap-3">
        <ButtonGroup
          label="Templates to show"
          size="md"
          value={tab}
          onChange={setTab}
          options={[
            tabOption('all', 'All'),
            tabOption('published', 'Published'),
            tabOption('draft', 'Drafts'),
            tabOption('archived', 'Archived'),
          ]}
        />
        <span className="flex-1" />
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="Search templates"
          className="w-[280px]"
        />
        <FilterDropdown
          align="end"
          trigger={
            <button
              type="button"
              aria-label={`Sort: ${SORTS.find((s) => s.id === sort)?.label}`}
              className={cn(adminButton.secondary, menuTrigger)}
            >
              {SORTS.find((s) => s.id === sort)?.label}
              <AdminIcon
                name="ChevronDown"
                size="sm"
                className={cn('text-neutral-500', chevronTurn)}
              />
            </button>
          }
        >
          {SORTS.map((option) => (
            <FilterCheckboxItem
              key={option.id}
              checked={option.id === sort}
              onCheckedChange={() => setSort(option.id)}
              closeOnSelect
            >
              {option.label}
            </FilterCheckboxItem>
          ))}
        </FilterDropdown>
      </div>

      {templates.isError ? (
        <StateView
          tone="danger"
          title="Couldn’t load the templates"
          actionLabel="Try again"
          onAction={() => void templates.refetch()}
        />
      ) : templates.isPending ? (
        <div aria-hidden className="grid gap-6 @admin-lg/admin:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-[469px] rounded-lg" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <AdminCard icon="File06" title="Templates">
          <CardEmpty
            title={all.length ? 'No templates match' : 'No templates yet'}
            message={all.length ? 'Try another name or tab.' : 'No template is on record.'}
          />
        </AdminCard>
      ) : (
        <div className="grid gap-6 @admin-xs/admin:grid-cols-2 @admin-lg/admin:grid-cols-3">
          {shown.map((template) => (
            <TemplateCard key={template.slug} template={template} />
          ))}
        </div>
      )}
    </AdminPage>
  );
}
