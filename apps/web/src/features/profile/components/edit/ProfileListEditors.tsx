'use client';

import type { Education, Experience } from '@nextkin/shared/models';
import { useRemoveEducation, useRemoveExperience } from '@nextkin/shared/queries';
import { useState } from 'react';

import { roleDates, studyDates } from '../../profileLibrary';
import { EducationDialog } from './EducationDialog';
import { EntriesDialog } from './EntriesDialog';
import { ExperienceDialog } from './ExperienceDialog';

/** Which form is open over a list: the list itself, one entry, or a new one. */
type Open = { list: boolean; entry: string | 'new' | null };
const CLOSED: Open = { list: false, entry: null };

/** The Experience card's editors: the managed list, and one role's form. */
export function useExperienceEditors(roles: Experience[]) {
  const [open, setOpen] = useState<Open>(CLOSED);
  const remove = useRemoveExperience();
  const role =
    open.entry && open.entry !== 'new' ? (roles.find((r) => r.id === open.entry) ?? null) : null;
  const editors = (
    <>
      <EntriesDialog
        open={open.list && open.entry === null}
        onClose={() => setOpen(CLOSED)}
        title="Experience"
        line="The roles on your profile. Job matches and tailored resumes draw on them."
        noun="role"
        entries={roles.map((r) => ({
          id: r.id,
          title: `${r.title} · ${r.company}`,
          detail: roleDates(r).replace(/\s+/g, ' '),
        }))}
        onAdd={() => setOpen({ list: true, entry: 'new' })}
        onEdit={(id) => setOpen({ list: true, entry: id })}
        onRemove={(id, done) => remove.mutate(id, done)}
        removing={remove.isPending}
      />
      <ExperienceDialog
        open={open.entry !== null}
        role={role}
        // Back to the list it came from; a role opened from its card closes outright.
        onClose={() => setOpen((o) => ({ list: o.list, entry: null }))}
      />
    </>
  );
  return {
    editors,
    openList: () => setOpen({ list: true, entry: null }),
    openRole: (id: string) => setOpen({ list: false, entry: id }),
    openNew: () => setOpen({ list: false, entry: 'new' }),
  };
}

/** The Education card's editors. */
export function useEducationEditors(education: Education[]) {
  const [open, setOpen] = useState<Open>(CLOSED);
  const remove = useRemoveEducation();
  const entry =
    open.entry && open.entry !== 'new'
      ? (education.find((e) => e.id === open.entry) ?? null)
      : null;
  const editors = (
    <>
      <EntriesDialog
        open={open.list && open.entry === null}
        onClose={() => setOpen(CLOSED)}
        title="Education"
        line="The degrees and courses on your profile."
        noun="degree"
        entries={education.map((e) => ({
          id: e.id,
          title: e.field ? `${e.degree} in ${e.field}` : e.degree,
          detail: [e.institution, studyDates(e.startDate, e.endDate, e.current, e.endPrecision)]
            .filter(Boolean)
            .join(' · '),
        }))}
        onAdd={() => setOpen({ list: true, entry: 'new' })}
        onEdit={(id) => setOpen({ list: true, entry: id })}
        onRemove={(id, done) => remove.mutate(id, done)}
        removing={remove.isPending}
      />
      <EducationDialog
        open={open.entry !== null}
        entry={entry}
        onClose={() => setOpen((o) => ({ list: o.list, entry: null }))}
      />
    </>
  );
  return {
    editors,
    openList: () => setOpen({ list: true, entry: null }),
    openNew: () => setOpen({ list: false, entry: 'new' }),
  };
}
