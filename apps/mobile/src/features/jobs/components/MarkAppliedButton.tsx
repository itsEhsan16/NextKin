import { useApplications, useApplyToJob } from '@/data/queries';
import { Button } from '@/ui/Button';
import { showAppToast } from '@/ui/Toast';

export const MARK_APPLIED = 'Mark as applied';
export const VIEW_APPLICATION = 'View application';
export const MARK_APPLIED_FAILED = 'Couldn’t mark this as applied. Try again.';

/**
 * "Mark as applied" (owner, 2026-12-31, toreview §319): the one way a job gets into the Applied
 * list. NextKin never asks; the candidate says so here. Once marked, the same button opens the
 * application, in place, so nothing on the page moves.
 */
export function MarkAppliedButton({
  jobId,
  onView,
}: {
  jobId: string;
  onView: (applicationId: string) => void;
}) {
  const applications = useApplications();
  const apply = useApplyToJob();
  const application = applications.data?.find(
    (entry) => entry.application.jobId === jobId,
  )?.application;

  if (application) {
    return (
      <Button
        block
        variant="outline"
        icon="Check"
        label={VIEW_APPLICATION}
        onPress={() => onView(application.id)}
      />
    );
  }
  return (
    <Button
      block
      variant="outline"
      icon="Check"
      label={MARK_APPLIED}
      loading={apply.isPending}
      // Until the list is in, we can't say whether this job is already on it.
      disabled={applications.isPending}
      onPress={() =>
        apply.mutate(jobId, { onError: () => showAppToast(MARK_APPLIED_FAILED, 'error') })
      }
    />
  );
}
