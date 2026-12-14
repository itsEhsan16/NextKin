'use client';

import type { Education } from '@nextkin/shared/models';
import { useUpsertEducation } from '@nextkin/shared/queries';
import { useState } from 'react';

import { DateRange } from '@/features/editor/components/DateRange';
import { FieldRow, TextField } from '@/features/editor/components/fields';
import { showToast } from '@/lib/toast';

import { EditDialog, SAVE_FAILED } from './EditDialog';
import { keepDay, toMonth } from './dates';

type Draft = {
  institution: string;
  degree: string;
  field: string;
  start: string | null;
  end: string | null;
};

const draftOf = (entry: Education | null): Draft => ({
  institution: entry?.institution ?? '',
  degree: entry?.degree ?? '',
  field: entry?.field ?? '',
  start: toMonth(entry?.startDate),
  end: entry && !entry.current ? toMonth(entry.endDate) : null,
});

/** One degree or course on the profile, added or changed (toreview §294.7). */
export function EducationDialog({
  open,
  entry,
  onClose,
}: {
  open: boolean;
  /** Null adds one. */
  entry: Education | null;
  onClose: () => void;
}) {
  return open ? <EducationEditor entry={entry} onClose={onClose} /> : null;
}

function EducationEditor({ entry, onClose }: { entry: Education | null; onClose: () => void }) {
  const initial = draftOf(entry);
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const save = useUpsertEducation();
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const onSave = () => {
    if (!draft.institution.trim() || !draft.degree.trim()) {
      setError('Add the school and the degree or course.');
      return;
    }
    setError(null);
    const endUnchanged = entry?.endDate !== undefined && toMonth(entry.endDate) === draft.end;
    const next: Education = {
      id: entry?.id ?? `new-${Date.now().toString(36)}`,
      institution: draft.institution.trim(),
      degree: draft.degree.trim(),
      startDate: keepDay(entry?.startDate, draft.start) ?? '',
      current: draft.start !== null && draft.end === null,
      ...(draft.field.trim() ? { field: draft.field.trim() } : {}),
      ...(draft.end ? { endDate: keepDay(entry?.endDate, draft.end)! } : {}),
      // A year-only end stays year-only while its date is left alone.
      ...(endUnchanged && entry?.endPrecision ? { endPrecision: entry.endPrecision } : {}),
    };
    save.mutate(next, {
      onSuccess: () => {
        showToast(entry ? 'Education saved.' : 'Education added.', { tone: 'success' });
        onClose();
      },
      onError: () => setError(SAVE_FAILED),
    });
  };

  return (
    <EditDialog
      open
      onClose={onClose}
      title={entry ? 'Edit education' : 'Add education'}
      dirty={JSON.stringify(draft) !== JSON.stringify(initial)}
      busy={save.isPending}
      error={error}
      onSave={onSave}
      size="md"
    >
      <TextField
        label="School or university"
        value={draft.institution}
        onChange={(institution) => set({ institution })}
        autoFocus
      />
      <FieldRow>
        <TextField
          label="Degree or course"
          value={draft.degree}
          onChange={(degree) => set({ degree })}
        />
        <TextField
          label="Field of study"
          value={draft.field}
          onChange={(field) => set({ field })}
        />
      </FieldRow>
      <DateRange
        start={draft.start}
        end={draft.end}
        onChange={({ start, end }) => set({ start, end })}
      />
    </EditDialog>
  );
}
