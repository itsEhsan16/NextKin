'use client';

import { marksLine } from '@nextkin/shared/interview/practiceRows';
import {
  interviewMarkCounts,
  setForApplication,
  type ApplicationWithJob,
} from '@nextkin/shared/models';
import { queryPhase, useInterviewSets } from '@nextkin/shared/queries';

import { AiCallout } from '@/ui/AiCallout';

import { interviewSetHref, newSetHref } from '../interviewLibrary';

/**
 * Practice for an application that reached an interview (286:1660, and the phone's
 * `ApplicationPractice`): the set already written for it, or the way to write one.
 */
export function ApplicationPractice({ row: { application, job } }: { row: ApplicationWithJob }) {
  const sets = useInterviewSets();
  if (queryPhase(sets) !== 'success') return null;
  const set = setForApplication(sets.data ?? [], application);
  return (
    <AiCallout
      tone="muted"
      title="Practice for this interview"
      message={
        set
          ? marksLine(interviewMarkCounts(set))
          : 'We write questions from your resume and this job.'
      }
      href={
        set
          ? interviewSetHref(set.id)
          : newSetHref({
              ...(application.resumeId ? { resumeId: application.resumeId } : {}),
              jobId: application.jobId,
              role: job.title,
            })
      }
    />
  );
}
