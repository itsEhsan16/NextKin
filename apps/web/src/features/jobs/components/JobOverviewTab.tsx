import { postingOf } from '@nextkin/shared/jobs/posting';
import type { Job } from '@nextkin/shared/models';

import { JobPosting } from './JobPosting';

export type JobOverviewTabProps = { job: Job };

/**
 * The posting in full (toreview §314): the employer's own headings, paragraphs and lists. It
 * replaced the text as one paragraph with "Show more" for the requirements (304:2734-2755).
 */
export function JobOverviewTab({ job }: JobOverviewTabProps) {
  return <JobPosting variant="panel" sections={postingOf(job)} />;
}
