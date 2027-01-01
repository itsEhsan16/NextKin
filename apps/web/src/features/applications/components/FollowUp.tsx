'use client';

import { followUpDue } from '@nextkin/shared/models';
import type { ApplicationWithJob } from '@nextkin/shared/models';
import { useCheckInApplication } from '@nextkin/shared/queries';
import { useState } from 'react';

import { showToast } from '@/lib/toast';
import { Button } from '@/ui/Button';

/** "Any news from Google?" once a follow-up is due, with "No news yet" as an answer (audit L1). */
export function FollowUp({ row }: { row: ApplicationWithJob }) {
  const { application, job } = row;
  const checkIn = useCheckInApplication();
  const [now] = useState(() => new Date());
  if (!followUpDue(application, now)) return null;

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface-brand px-4 py-3">
      <p className="text-body-m text-text-primary">
        Any news from {job.company}? Update the status, or say there’s none yet.
      </p>
      <Button
        variant="secondary"
        size="sm"
        loading={checkIn.isPending}
        onClick={() =>
          checkIn.mutate(application.id, {
            onError: () => showToast('We couldn’t save that. Try again.', { tone: 'error' }),
          })
        }
      >
        No news yet
      </Button>
    </div>
  );
}
