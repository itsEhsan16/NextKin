import type { ApplicationWithJob } from '@nextkin/shared/models';

import { formatShortDate } from '@/lib/format';
import { DetailRow } from '@/ui/DetailRow';
import { HugeCalendar, HugeCalendarCheck, HugeFile } from '@/ui/hugeIcons';

import type { ApplicationStage } from '../applicationStage';
import { InterviewDay } from './InterviewDay';
import { ResumeSent } from './ResumeSent';

export type ApplicationSubmissionTabProps = { row: ApplicationWithJob; stage: ApplicationStage };

/**
 * The Application tab (286:1587), which the board names but never opens. It shows what the model
 * actually holds about the submission: when it went in, which resume went with it, and when
 * the interview is. Only the candidate knows the last two, so they say. Nothing is invented.
 */
export function ApplicationSubmissionTab({ row, stage }: ApplicationSubmissionTabProps) {
  const { application } = row;

  return (
    <dl className="flex flex-col gap-3">
      <DetailRow icon={<HugeCalendarCheck className="size-4" />} label="Applied on">
        {formatShortDate(application.appliedAt)}
      </DetailRow>
      <DetailRow icon={<HugeFile className="size-4" />} label="Resume sent">
        <ResumeSent row={row} />
      </DetailRow>
      {stage === 'interview' && (
        <DetailRow icon={<HugeCalendar className="size-4" />} label="Interview">
          <InterviewDay application={application} />
        </DetailRow>
      )}
    </dl>
  );
}
