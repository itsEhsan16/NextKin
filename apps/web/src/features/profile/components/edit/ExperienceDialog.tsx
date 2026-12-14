'use client';

import type { Experience } from '@nextkin/shared/models';
import { useUpsertExperience } from '@nextkin/shared/queries';
import { useState } from 'react';

import { DateRange } from '@/features/editor/components/DateRange';
import { FieldRow, TextArea, TextField } from '@/features/editor/components/fields';
import { SkillListField } from '@/features/jd/components/SkillListField';
import { showToast } from '@/lib/toast';

import { EditDialog, SAVE_FAILED } from './EditDialog';
import { keepDay, toMonth } from './dates';

type Draft = {
  title: string;
  company: string;
  location: string;
  start: string | null;
  end: string | null;
  highlights: string;
  skills: string[];
};

const draftOf = (role: Experience | null): Draft => ({
  title: role?.title ?? '',
  company: role?.company ?? '',
  location: role?.location ?? '',
  start: toMonth(role?.startDate),
  end: role && !role.current ? toMonth(role.endDate) : null,
  highlights: (role?.highlights ?? []).join('\n'),
  skills: role?.skills ?? [],
});

/**
 * One role on the profile, added or changed (toreview §294.7): the fields the profile keeps for
 * it, in the editor's inputs. A role needs a title, a company and when it started.
 */
export function ExperienceDialog({
  open,
  role,
  onClose,
}: {
  open: boolean;
  /** Null adds a role. */
  role: Experience | null;
  onClose: () => void;
}) {
  return open ? <ExperienceEditor role={role} onClose={onClose} /> : null;
}

function ExperienceEditor({ role, onClose }: { role: Experience | null; onClose: () => void }) {
  const initial = draftOf(role);
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const save = useUpsertExperience();
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const complete = draft.title.trim() && draft.company.trim() && draft.start;

  const onSave = () => {
    if (!complete) {
      setError('Add the job title, the company and when you started.');
      return;
    }
    setError(null);
    const highlights = draft.highlights
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const entry: Experience = {
      ...(role ?? {}),
      id: role?.id ?? `new-${Date.now().toString(36)}`,
      title: draft.title.trim(),
      company: draft.company.trim(),
      startDate: keepDay(role?.startDate, draft.start)!,
      current: draft.end === null,
      skills: draft.skills,
      highlights,
      ...(draft.location.trim() ? { location: draft.location.trim() } : {}),
      ...(draft.end ? { endDate: keepDay(role?.endDate, draft.end)! } : {}),
    };
    if (draft.end === null) delete entry.endDate;
    if (!draft.location.trim()) delete entry.location;
    save.mutate(entry, {
      onSuccess: () => {
        showToast(role ? 'Role saved.' : 'Role added.', { tone: 'success' });
        onClose();
      },
      onError: () => setError(SAVE_FAILED),
    });
  };

  return (
    <EditDialog
      open
      onClose={onClose}
      title={role ? 'Edit role' : 'Add a role'}
      dirty={JSON.stringify(draft) !== JSON.stringify(initial)}
      busy={save.isPending}
      error={error}
      onSave={onSave}
    >
      <FieldRow>
        <TextField
          label="Job title"
          value={draft.title}
          onChange={(title) => set({ title })}
          autoFocus
        />
        <TextField label="Company" value={draft.company} onChange={(company) => set({ company })} />
      </FieldRow>
      <DateRange
        start={draft.start}
        end={draft.end}
        onChange={({ start, end }) => set({ start, end })}
        before={
          <TextField
            label="Location"
            value={draft.location}
            onChange={(location) => set({ location })}
            className="min-w-48 flex-1"
          />
        }
      />
      <TextArea
        label="What you did"
        hint="One line each."
        value={draft.highlights}
        onChange={(highlights) => set({ highlights })}
        rows={5}
      />
      <div className="flex flex-col gap-1.5">
        <p className="text-body-m font-semibold text-text-primary">Skills used in this role</p>
        <SkillListField
          label="Skills used in this role"
          values={draft.skills}
          onChange={(skills) => set({ skills })}
        />
      </div>
    </EditDialog>
  );
}
