import type { Job } from '@nextkin/shared/models';

import { StateView } from '@/ui/StateView';

import { siteLabel } from '../jobPageLibrary';
import { hasCompanyDetails } from './page/JobSections';

/** About — what the listing says of its employer (`companyAbout`/`companyIndustry`/`companySize`/
    `companyWebsite`); a row it gives nothing for is left out. */
export function JobAboutTab({ job }: { job: Job }) {
  if (!hasCompanyDetails(job) && !job.companyIndustry)
    return (
      <StateView
        title="No company details"
        message={`This listing doesn't describe ${job.company} separately. Anything it says is in the overview.`}
        className="py-8"
      />
    );
  const rows = [
    { label: 'Industry', value: job.companyIndustry },
    { label: 'Size', value: job.companySize },
  ].filter((row) => row.value);
  return (
    <div>
      {job.companyAbout && <p className="text-body-l text-text-secondary">{job.companyAbout}</p>}

      <dl className="mt-4 flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.label} className="flex gap-2 text-body-s">
            <dt className="w-24 shrink-0 text-text-tertiary">{row.label}</dt>
            <dd className="text-text-primary">{row.value}</dd>
          </div>
        ))}
        {job.companyWebsite && (
          <div className="flex gap-2 text-body-s">
            <dt className="w-24 shrink-0 text-text-tertiary">Website</dt>
            <dd>
              <a
                href={`https://${siteLabel(job.companyWebsite)}`}
                target="_blank"
                rel="noreferrer"
                className="text-brand-700 hover:underline"
              >
                {siteLabel(job.companyWebsite)}
              </a>
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}
