import Link from 'next/link';

import { cn } from '@/lib/cn';
import { buttonClass } from '@/ui/Button';
import { ArrowRightIcon, ExternalLinkIcon } from '@/ui/icons';

import { jobPageHref } from '../jobPageLibrary';
import { MarkAppliedButton } from './MarkAppliedButton';

export type JobDetailActionsProps = {
  onApply: () => void;
  applied: boolean;
  /** The listing has closed: there is nothing to apply to (audit JB-26). */
  closed?: boolean;
  /** The job whose full page "View Job" opens (724:2). */
  jobId: string;
};

const half = 'w-full';

/**
 * "Apply Now" + "View Job" (304:2772): two `lg` halves. The board's second button was "Save Job";
 * the owner asked for the job's full page there (2026-11-13), and saving moved to the ⋯ menu and
 * the list card's bookmark. NextKin submits nothing: Apply opens the employer's page, and "Mark as
 * applied" under it is how the candidate says they did (toreview §319).
 */
export function JobDetailActions({
  onApply,
  applied,
  closed = false,
  jobId,
}: JobDetailActionsProps) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <button
        type="button"
        onClick={onApply}
        disabled={applied || closed}
        className={cn(buttonClass({ size: 'lg' }), half)}
      >
        {applied ? 'Applied' : closed ? 'Listing closed' : 'Apply Now'}
        {!applied && !closed && <ExternalLinkIcon aria-hidden className="size-4" />}
      </button>
      <Link
        href={jobPageHref(jobId)}
        className={cn(buttonClass({ variant: 'secondary', size: 'lg' }), half)}
      >
        View Job
        <ArrowRightIcon aria-hidden className="size-4" />
      </Link>
      {/* Keyed: one job's press never shows as busy on the next job opened. */}
      <MarkAppliedButton key={jobId} jobId={jobId} size="lg" className="col-span-2 w-full" />
    </div>
  );
}
