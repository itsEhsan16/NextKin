import type { Job } from '@nextkin/shared/models';

import { StateView } from '@/ui/StateView';

import { JobTagPills } from './JobTagPills';

/** Skills — the job's full `tags` list, uncapped (cards cap at 4 + overflow), at the panel's size. */
export function JobSkillsTab({ job }: { job: Job }) {
  if (job.tags.length === 0)
    return (
      <StateView
        title="No skills named"
        message="This listing doesn't name skills we recognize. Its requirements are in the overview."
        className="py-8"
      />
    );
  return <JobTagPills tags={job.tags} size="md" />;
}
