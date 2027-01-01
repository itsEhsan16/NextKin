'use client';

import type { Application } from '@nextkin/shared/models';
import { useUpdateApplicationStatus } from '@nextkin/shared/queries';
import { useState } from 'react';

import { showToast } from '@/lib/toast';
import { Button } from '@/ui/Button';

const two = (n: number) => String(n).padStart(2, '0');

/** An ISO time as a `datetime-local` field writes it: the reader's own clock, no zone. */
const toField = (iso: string | undefined): string => {
  if (!iso) return '';
  const at = new Date(iso);
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}`;
};

/** When the interview is, which is what the reminder the day before goes by (audit M4). */
export function InterviewDay({ application }: { application: Application }) {
  const saved = toField(application.interviewAt);
  const [edited, setEdited] = useState<string | null>(null);
  const update = useUpdateApplicationStatus();
  const when = edited ?? saved;
  const save = () =>
    update.mutate(
      {
        id: application.id,
        status: 'interview',
        interviewAt: when ? new Date(when).toISOString() : null,
      },
      {
        onSuccess: () => {
          setEdited(null);
          showToast(when ? 'Saved. We’ll remind you the day before.' : 'Interview date removed');
        },
        onError: () => showToast('We couldn’t save the date. Try again.', { tone: 'error' }),
      },
    );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        type="datetime-local"
        aria-label="Interview date and time"
        value={when}
        onChange={(event) => setEdited(event.target.value)}
        className="h-control-sm rounded-md border border-border-default bg-surface-card px-2 text-body-s text-text-primary"
      />
      {when !== saved && (
        <Button size="sm" loading={update.isPending} onClick={save}>
          Save
        </Button>
      )}
    </div>
  );
}
