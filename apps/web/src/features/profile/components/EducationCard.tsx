'use client';

import type { Education } from '@nextkin/shared/models';

import { cn } from '@/lib/cn';
import { buttonClass } from '@/ui/Button';
import { PlusIcon } from '@/ui/icons';
import { ProfileEducationIllustration } from '@/ui/illustrations';
import { pressable } from '@/ui/pressable';

import { sectionElementId, studyDates } from '../profileLibrary';
import { InitialTile } from './ExperienceCard';
import { ProfileCard } from './ProfileCard';
import { useEducationEditors } from './edit/ProfileListEditors';

/**
 * "Education": each qualification laid out as a role is, the degree over the institution and the
 * years. Add opens a new one; Edit, the whole list.
 */
export function EducationCard({ education }: { education: Education[] }) {
  const { editors, openList, openNew } = useEducationEditors(education);
  return (
    <ProfileCard
      id={sectionElementId('education')}
      title="Education"
      count={education.length}
      Art={ProfileEducationIllustration}
      actions={
        <button
          type="button"
          onClick={openNew}
          aria-label="Add a degree"
          className={cn(buttonClass({ variant: 'ghost', size: 'sm' }), pressable)}
        >
          <PlusIcon className="size-3.5" />
          Add
        </button>
      }
      action={education.length > 0 ? { kind: 'edit', onClick: openList } : undefined}
    >
      {education.length === 0 ? (
        <p className="mt-3 text-body-m text-text-tertiary">
          Add your degrees and courses. Job matches read them.
        </p>
      ) : (
        <ul className="mt-5 flex flex-col divide-y divide-border-subtle">
          {education.map((entry) => (
            <li key={entry.id} className="flex items-start gap-3.5 py-4 first:pt-0 last:pb-0">
              <InitialTile letter={entry.institution} index={0} />
              <div className="min-w-0 flex-1">
                <p className="text-body-l font-semibold text-text-primary">
                  {entry.field ? `${entry.degree} in ${entry.field}` : entry.degree}
                </p>
                <p className="mt-0.5 text-body-m font-semibold text-text-secondary">
                  {entry.institution}
                </p>
                <p className="mt-0.5 text-body-s text-text-tertiary">
                  {studyDates(entry.startDate, entry.endDate, entry.current, entry.endPrecision)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editors}
    </ProfileCard>
  );
}
