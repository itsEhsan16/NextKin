'use client';

import { useState } from 'react';

import type { MergeSuggestion, Skill } from '@nextkin/shared/models';

import { cn } from '@/lib/cn';
import { AdminIcon } from '@/ui/animated/AdminIcon';

import { AdminBadge } from '../../ui/AdminBadge';
import { AdminCard, CardEmpty } from '../../ui/AdminCard';
import { adminTable, SortHeader } from '../../ui/AdminTable';
import { FeaturedIcon } from '../../ui/FeaturedIcon';
import { formatCount, formatPaddedDay, formatPaddedShort } from '../format';
import { AliasChips, TextAction } from '../ui/ContentBits';

/**
 * The board's columns sit 16px apart (406:2114), so the cells pad 8 a side; each width below is
 * the board's content width plus that padding (24 before the first, 16 after the ⋮).
 */
const th = cn(adminTable.th, 'px-2 first:pl-6 last:pr-4');
const td = cn(adminTable.td, 'px-2 first:pl-6 last:pr-4');

/** A category's skills (Figma 406:1829): aliases, parent, how many resumes use it, last edit. */
export function SkillsTable({
  rows,
  sort,
  onSort,
}: {
  rows: Skill[];
  sort: 'asc' | 'desc' | null;
  onSort: () => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className={cn(adminTable.table, 'min-w-[960px]')}>
        <thead className={adminTable.head}>
          <tr>
            <th scope="col" className={cn(th, 'w-[232px]')}>
              Skill
            </th>
            <th scope="col" className={th}>
              Aliases
            </th>
            <th scope="col" className={cn(th, 'w-[216px]')}>
              Parent category
            </th>
            <th
              scope="col"
              className={cn(th, 'w-[146px] whitespace-nowrap')}
              aria-sort={sort === null ? 'none' : sort === 'asc' ? 'ascending' : 'descending'}
            >
              <SortHeader label="Used in resumes" direction={sort} onToggle={onSort} />
            </th>
            <th scope="col" className={cn(th, 'w-[156px]')}>
              Last edited
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((skill) => (
            <tr key={skill.id} className={adminTable.row}>
              <td className={cn(td, 'font-semibold text-text-primary')}>{skill.name}</td>
              <td className={td}>
                <AliasChips aliases={skill.aliases} empty="No aliases" pill />
              </td>
              <td className={td}>{skill.parent}</td>
              <td className={td}>{formatCount(skill.usedIn)}</td>
              <td className={td}>
                <div className="flex flex-col">
                  <span className="text-text-primary">{formatPaddedDay(skill.editedAt)}</span>
                  <span>{skill.editedBy}</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const MERGES_SHOWN = 4;

/** Terms parsing thinks are aliases of a skill (406:1829 "Merge suggestions"), for the next release. */
export function MergesCard({ merges, total }: { merges: MergeSuggestion[]; total: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? merges : merges.slice(0, MERGES_SHOWN);
  return (
    <AdminCard
      icon="GitBranch01"
      title="Likely aliases"
      trailing={<AdminBadge tone="brand">{total}</AdminBadge>}
      bodyClassName="py-1"
    >
      {merges.length === 0 ? (
        <CardEmpty title="No suggestions" message="Parsing hasn't flagged a likely alias lately." />
      ) : (
        <>
          <ul>
            {shown.map((merge) => (
              <li
                key={merge.id}
                className="flex items-center gap-3.5 border-b border-neutral-100 py-4"
              >
                <FeaturedIcon name="GitBranch01" tone="brand" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-body-s">
                  <p className="font-semibold text-text-primary">
                    “{merge.alias}” looks like an alias of “{merge.target}” — seen in{' '}
                    {formatCount(merge.seenIn)} resumes
                  </p>
                  <p className="text-text-secondary">
                    First seen {formatPaddedShort(merge.firstSeen)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2 py-3 text-body-s text-text-secondary">
            <AdminIcon name="InfoCircle" size="sm" className="text-neutral-400" />
            <p className="flex-1">
              Showing {shown.length} of {total}.
            </p>
            {merges.length > MERGES_SHOWN && (
              <TextAction size="md" onClick={() => setAll((open) => !open)} className="self-center">
                {all ? 'Show fewer' : `View all ${total}`}
              </TextAction>
            )}
          </div>
        </>
      )}
    </AdminCard>
  );
}
