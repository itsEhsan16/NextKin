'use client';

import { useApplications, useApplyToJob } from '@nextkin/shared/queries';
import Link from 'next/link';

import { applicationHref } from '@/features/applications/applicationHref';
import { cn } from '@/lib/cn';
import { showToast } from '@/lib/toast';
import { Button, buttonClass } from '@/ui/Button';
import { Check } from '@/ui/lineIcons';

/**
 * "Mark as applied" (owner, 2026-12-31, toreview §319): the one way a job gets into Applications.
 * NextKin never asks; the candidate says so here. Once marked, the same button opens the
 * application, in place, so nothing on the page moves.
 */
export function MarkAppliedButton({
  jobId,
  size = 'md',
  pill = false,
  className,
}: {
  jobId: string;
  size?: 'md' | 'lg';
  pill?: boolean;
  className?: string;
}) {
  const applications = useApplications();
  const apply = useApplyToJob();
  const application = applications.data?.find(
    (entry) => entry.application.jobId === jobId,
  )?.application;

  if (application) {
    return (
      <Link
        href={applicationHref(application.id)}
        className={cn(buttonClass({ variant: 'secondary', size, pill }), className)}
      >
        <Check aria-hidden className="size-4" />
        View application
      </Link>
    );
  }
  return (
    <Button
      variant="secondary"
      size={size}
      pill={pill}
      icon={<Check aria-hidden className="size-4" />}
      loading={apply.isPending}
      // Until the list is in, we can't say whether this job is already on it.
      disabled={applications.isPending}
      onClick={() =>
        apply.mutate(jobId, {
          onError: () => showToast('Couldn’t mark this as applied. Try again.', { tone: 'error' }),
        })
      }
      {...(className ? { className } : {})}
    >
      Mark as applied
    </Button>
  );
}
