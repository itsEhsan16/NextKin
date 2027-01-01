'use client';

import { useDeferredValue, useState } from 'react';

import type { SkillsAliasFilter } from '@nextkin/shared/models';
import { useSkills, useSkillsOverview } from '@nextkin/shared/queries';

import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';

import { downloadCsv } from '../../exportCsv';
import { TrendBadge } from '../../ui/AdminBadge';
import { AdminCard, CardEmpty, NotConnected } from '../../ui/AdminCard';
import { AdminPage } from '../../ui/AdminPage';
import { Pager, TableToolbar } from '../../ui/AdminTable';
import { ButtonGroup } from '../../ui/ButtonGroup';
import { SearchField } from '../../ui/SearchField';
import { StatCard } from '../../ui/StatCard';
import { formatCount } from '../format';
import { TaxonomyCard, UnmappedCard } from '../skills/SkillsSide';
import { MergesCard, SkillsTable } from '../skills/SkillsTable';
import { ActionButton, InfoAlert } from '../ui/ContentBits';

/**
 * Skills & aliases (Figma 406:1829), read-only (audit M27): parsing and the ATS check read the
 * taxonomy that ships in the code, not these tables, so an edit here would change nothing. Pick a
 * category to see its skills, this week's unmatched terms and the aliases parsing suggests.
 */
export function SkillsScreen() {
  const overview = useSkillsOverview();
  const [categoryId, setCategoryId] = useState('cloud');
  const [filter, setFilter] = useState<SkillsAliasFilter>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  // The board's own order until the header is clicked.
  const [sort, setSort] = useState<'asc' | 'desc' | null>(null);
  const deferred = useDeferredValue(query);
  // The repo sorts before it pages, so the order holds across all 52 pages.
  const skills = useSkills({ categoryId, filter, query: deferred, page, sort });

  const data = overview.data;
  const category = data?.categories.find((c) => c.id === categoryId);
  const rows = skills.data?.rows ?? [];
  const pages = skills.data ? Math.max(1, Math.ceil(skills.data.total / skills.data.pageSize)) : 1;
  const reset = (next: () => void) => {
    next();
    setPage(1);
  };

  if (overview.isError) {
    return (
      <AdminPage title="Skills & aliases">
        <StateView
          tone="danger"
          title="Couldn’t load the taxonomy"
          actionLabel="Try again"
          onAction={() => void overview.refetch()}
        />
      </AdminPage>
    );
  }

  return (
    <AdminPage
      title="Skills & aliases"
      subtitle="The skills and aliases on record, and the terms parsing has met."
    >
      {overview.isSuccess && data === null ? (
        <AdminCard icon="Tag01" title="Skills & aliases">
          <NotConnected what="the skills editor" />
        </AdminCard>
      ) : (
        <>
          <InfoAlert title="Read-only">
            Resume parsing and the ATS check use the skills list that ships with each release of
            NextKin. This page shows what is on record; to add a skill or an alias, ask engineering.
          </InfoAlert>
          <div className="grid grid-cols-2 gap-4 @admin-lg/admin:grid-cols-4">
            <StatCard
              icon="Tag01"
              title="Skills"
              value={data ? formatCount(data.stats.skills) : undefined}
              badge={data && <TrendBadge up>{data.stats.added30d}</TrendBadge>}
              caption="added in the last 30 days"
            />
            <StatCard
              icon="Link01"
              title="Aliases"
              value={data ? formatCount(data.stats.aliases) : undefined}
              caption={data ? `${data.stats.perSkill} per skill on average` : undefined}
            />
            <StatCard
              icon="GitBranch01"
              title="Merge suggestions"
              value={data ? data.merges.length : undefined}
              caption="from resume parsing, last 30 days"
            />
            <StatCard
              icon="HelpCircle"
              title="Unmapped this week"
              value={data ? data.stats.unmapped : undefined}
              caption="terms the parser couldn’t match"
            />
          </div>

          <div className="grid items-start gap-6 @admin-xl/admin:grid-cols-[320px_minmax(0,1fr)]">
            <div className="grid gap-6 @admin-sm/admin:grid-cols-2 @admin-xl/admin:grid-cols-1">
              {data ? (
                <>
                  <TaxonomyCard
                    overview={data}
                    categoryId={categoryId}
                    onCategory={(id) => reset(() => setCategoryId(id))}
                  />
                  <UnmappedCard overview={data} />
                </>
              ) : (
                <Skeleton className="h-[445px] rounded-lg" />
              )}
            </div>

            <div className="flex min-w-0 flex-col gap-6">
              <AdminCard
                icon="Tag01"
                title={
                  category ? `${category.name} · ${formatCount(category.count)} skills` : 'Skills'
                }
                trailing={
                  <ActionButton
                    variant="small"
                    disabled={rows.length === 0}
                    onClick={() =>
                      downloadCsv(`nextkin-skills-${categoryId}.csv`, [
                        ['skill', 'aliases', 'parent', 'used_in_resumes'],
                        ...rows.map((r) => [r.name, r.aliases.join('; '), r.parent, r.usedIn]),
                      ])
                    }
                  >
                    Export
                  </ActionButton>
                }
                bodyClassName="p-0"
              >
                <TableToolbar>
                  <SearchField
                    value={query}
                    onChange={(next) => reset(() => setQuery(next))}
                    placeholder="Search skills or aliases"
                    className="w-[320px]"
                  />
                  <span className="flex-1" />
                  <ButtonGroup
                    label="Aliases"
                    size="md"
                    value={filter}
                    onChange={(next) => reset(() => setFilter(next))}
                    options={[
                      { id: 'all', label: 'All' },
                      { id: 'with', label: 'With aliases' },
                      { id: 'none', label: 'No aliases' },
                    ]}
                  />
                </TableToolbar>
                {skills.isPending ? (
                  <div aria-hidden className="flex flex-col gap-3 p-6">
                    {Array.from({ length: 6 }, (_, i) => (
                      <Skeleton key={i} className="h-11 w-full" />
                    ))}
                  </div>
                ) : skills.isError ? (
                  <StateView
                    tone="danger"
                    title="Couldn’t load the skills"
                    actionLabel="Try again"
                    onAction={() => void skills.refetch()}
                  />
                ) : rows.length === 0 ? (
                  <CardEmpty
                    title={deferred || filter !== 'all' ? 'No skills match' : 'No skills here'}
                    message={
                      page > 1
                        ? 'This page has no skills.'
                        : deferred
                          ? 'Try another skill or alias.'
                          : category
                            ? 'This category has no skills.'
                            : 'No categories are on record.'
                    }
                  />
                ) : (
                  <SkillsTable
                    rows={rows}
                    sort={sort}
                    onSort={() => reset(() => setSort((d) => (d === 'desc' ? 'asc' : 'desc')))}
                  />
                )}
                {skills.data && skills.data.total > 0 && (
                  <Pager page={page} pages={pages} onPage={setPage} />
                )}
              </AdminCard>
              {data && <MergesCard merges={data.merges} total={data.merges.length} />}
            </div>
          </div>
        </>
      )}
    </AdminPage>
  );
}
