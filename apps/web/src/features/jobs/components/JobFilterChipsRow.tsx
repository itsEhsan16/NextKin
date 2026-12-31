import type {
  EmploymentType,
  ExperienceLevel,
  Job,
  JobFilters,
  PostedWithin,
} from '@nextkin/shared/models';
import {
  EMPLOYMENT_TYPE_LABEL,
  EXPERIENCE_LEVEL_LABEL,
  POSTED_WITHIN_LABEL,
  SALARY_FILTER_MAX,
  SALARY_FILTER_MIN,
  SALARY_FILTER_STEP,
} from '@nextkin/shared/models';
import { useMemo } from 'react';

import { cn } from '@/lib/cn';
import { FilterChip } from '@/ui/FilterChip';
import { FilterCheckboxItem, FilterDropdown, FilterMenuSection } from '@/ui/FilterDropdown';
import { SlidersIcon } from '@/ui/icons';
import { ResetButton } from '@/ui/ResetButton';
import { useFitCount } from '@/ui/useFitCount';

/** Room always kept for Reset, so ticking a filter never moves the chip whose menu is open. */
const RESET_ROOM = 56;

export type JobFilterChipsRowProps = {
  filters: JobFilters;
  onChange: (patch: Partial<JobFilters>) => void;
  /**
   * The *unfiltered* catalogue, for deriving Location/Company option lists — narrowing this to
   * `jobs` (the currently-filtered result) would shrink each dropdown's own options as filters
   * apply, which is backwards.
   */
  allJobs: Job[];
  /** The jobs on screen: their places and companies are offered even when the catalogue isn't. */
  shownJobs?: Job[];
  /** Whether anything is narrowed (a chip or the search): Reset shows only then (§254). */
  active: boolean;
  onReset: () => void;
};

const toggle = <T,>(list: T[], value: T): T[] =>
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

/** Every distinct non-empty value, sorted, with the picked ones always among them. */
const optionsOf = (values: (string | undefined)[], picked: string[]): string[] =>
  Array.from(new Set([...values, ...picked].filter((v): v is string => Boolean(v?.trim())))).sort(
    (a, b) => a.localeCompare(b),
  );

/** What an empty Location or Company menu says, instead of opening as a blank strip. */
function EmptyOptions({ children }: { children: string }) {
  return <p className="px-3 py-2 text-body-m text-text-tertiary">{children}</p>;
}

/**
 * The six filter chip triggers (304:2410-2435) — no open state is drawn for any of them, so each
 * dropdown's contents are built from existing primitives and the labels the shared model already
 * defines, not transcribed from Figma. The board draws six independent pills, not one combined
 * panel, so each opens its own `FilterDropdown`; the ones with no room move into More filters.
 */
export function JobFilterChipsRow({
  filters,
  onChange,
  allJobs,
  shownJobs = [],
  active,
  onReset,
}: JobFilterChipsRowProps) {
  const locations = useMemo(
    () =>
      optionsOf(
        [...allJobs, ...shownJobs].map((job) => job.location),
        filters.locations,
      ),
    [allJobs, shownJobs, filters.locations],
  );
  const companies = useMemo(
    () =>
      optionsOf(
        [...allJobs, ...shownJobs].map((job) => job.company),
        filters.companies,
      ),
    [allJobs, shownJobs, filters.companies],
  );

  // In the board's order. The last ones are the first to move into More filters.
  const menus = [
    {
      label: 'Location',
      active: filters.locations.length > 0,
      options: (
        <>
          {locations.map((location) => (
            <FilterCheckboxItem
              key={location}
              checked={filters.locations.includes(location)}
              onCheckedChange={() => onChange({ locations: toggle(filters.locations, location) })}
            >
              {location}
            </FilterCheckboxItem>
          ))}
          {locations.length === 0 && <EmptyOptions>No locations to filter by yet</EmptyOptions>}
        </>
      ),
    },
    {
      label: 'Job type',
      active: filters.employmentTypes.length > 0,
      options: (
        <>
          {(Object.entries(EMPLOYMENT_TYPE_LABEL) as [EmploymentType, string][]).map(
            ([value, label]) => (
              <FilterCheckboxItem
                key={value}
                checked={filters.employmentTypes.includes(value)}
                onCheckedChange={() =>
                  onChange({ employmentTypes: toggle(filters.employmentTypes, value) })
                }
              >
                {label}
              </FilterCheckboxItem>
            ),
          )}
        </>
      ),
    },
    {
      label: 'Experience',
      active: filters.experienceLevels.length > 0,
      options: (
        <>
          {(Object.entries(EXPERIENCE_LEVEL_LABEL) as [ExperienceLevel, string][]).map(
            ([value, label]) => (
              <FilterCheckboxItem
                key={value}
                checked={filters.experienceLevels.includes(value)}
                onCheckedChange={() =>
                  onChange({ experienceLevels: toggle(filters.experienceLevels, value) })
                }
              >
                {label}
              </FilterCheckboxItem>
            ),
          )}
        </>
      ),
    },
    {
      label: 'Salary',
      active: filters.salaryMin != null || filters.salaryMax != null,
      options: (
        <>
          <div className="flex w-64 flex-col gap-3 px-3 py-2">
            <label className="flex flex-col gap-1 text-caption-m text-text-secondary">
              {/* US dollars a year: the shared filter's unit (toreview §247). */}
              Minimum — ${((filters.salaryMin ?? SALARY_FILTER_MIN) / 1000).toFixed(0)}k/yr
              <input
                type="range"
                min={SALARY_FILTER_MIN}
                max={SALARY_FILTER_MAX}
                step={SALARY_FILTER_STEP}
                value={filters.salaryMin ?? SALARY_FILTER_MIN}
                onChange={(event) => onChange({ salaryMin: Number(event.target.value) })}
                className="accent-brand-600"
              />
            </label>
            <label className="flex flex-col gap-1 text-caption-m text-text-secondary">
              Maximum — ${((filters.salaryMax ?? SALARY_FILTER_MAX) / 1000).toFixed(0)}k/yr
              <input
                type="range"
                min={SALARY_FILTER_MIN}
                max={SALARY_FILTER_MAX}
                step={SALARY_FILTER_STEP}
                value={filters.salaryMax ?? SALARY_FILTER_MAX}
                onChange={(event) => onChange({ salaryMax: Number(event.target.value) })}
                className="accent-brand-600"
              />
            </label>
          </div>
        </>
      ),
    },
    {
      label: 'Company',
      active: filters.companies.length > 0,
      options: (
        <>
          {companies.map((company) => (
            <FilterCheckboxItem
              key={company}
              checked={filters.companies.includes(company)}
              onCheckedChange={() => onChange({ companies: toggle(filters.companies, company) })}
            >
              {company}
            </FilterCheckboxItem>
          ))}
          {companies.length === 0 && <EmptyOptions>No companies to filter by yet</EmptyOptions>}
        </>
      ),
    },
  ];
  const [row, fits] = useFitCount(menus.length, RESET_ROOM);
  const moved = menus.slice(fits ?? menus.length);

  return (
    // One line at every width (owner, 2026-12-31): the filters that don't fit are sections of More
    // filters. Clipped only until it has been measured, so nothing spills on the first paint.
    <div
      ref={row}
      className={cn('flex min-w-0 items-center gap-2', fits === null && 'overflow-x-clip')}
    >
      {menus.slice(0, fits ?? menus.length).map((menu, index) => (
        <FilterDropdown
          key={menu.label}
          trigger={<FilterChip label={menu.label} active={menu.active} data-fit={index} />}
        >
          {menu.options}
        </FilterDropdown>
      ))}

      <FilterDropdown
        trigger={
          <FilterChip
            label="More filters"
            active={filters.postedWithin != null || moved.some((menu) => menu.active)}
            icon={<SlidersIcon className="size-3.5 shrink-0" />}
            chevron="outside"
            data-fit-always
          />
        }
      >
        <FilterMenuSection label={moved.length > 0 ? 'Date posted' : undefined}>
          {(Object.entries(POSTED_WITHIN_LABEL) as [PostedWithin, string][]).map(
            ([value, label]) => (
              <FilterCheckboxItem
                key={value}
                checked={filters.postedWithin === value}
                onCheckedChange={() =>
                  onChange({ postedWithin: filters.postedWithin === value ? undefined : value })
                }
              >
                {label}
              </FilterCheckboxItem>
            ),
          )}
        </FilterMenuSection>
        {moved.map((menu) => (
          <FilterMenuSection key={menu.label} label={menu.label}>
            {menu.options}
          </FilterMenuSection>
        ))}
      </FilterDropdown>

      {active && <ResetButton onClick={onReset} />}
    </div>
  );
}
