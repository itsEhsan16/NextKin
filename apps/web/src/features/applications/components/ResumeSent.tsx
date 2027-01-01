'use client';

import type { ApplicationWithJob, Job, Resume } from '@nextkin/shared/models';
import { useResumes, useSetApplicationResume } from '@nextkin/shared/queries';
import Link from 'next/link';

import { resumeHref } from '@/features/resumes/resumeHref';
import { cn } from '@/lib/cn';
import { showToast } from '@/lib/toast';
import { FilterDropdown, FilterRadioGroup } from '@/ui/FilterDropdown';
import { Skeleton } from '@/ui/Skeleton';
import { textLink } from '@/ui/textLink';

const same = (a: string | undefined, b: string) =>
  a?.trim().toLowerCase() === b.trim().toLowerCase();

/** The newest resume made for this very job, which is the likeliest one to have gone with it. */
export function resumeMadeFor(job: Pick<Job, 'company' | 'title'>, resumes: readonly Resume[]) {
  return resumes
    .filter((r) => same(r.targetCompany, job.company) && same(r.targetRole, job.title))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

const NONE = '';

/**
 * Which resume went with the application (audit M6). NextKin sends nothing, so it can't know: it
 * suggests the one made for this job and the candidate says.
 */
export function ResumeSent({ row }: { row: ApplicationWithJob }) {
  const { application, job } = row;
  const resumes = useResumes();
  const save = useSetApplicationResume();
  if (resumes.isPending) return <Skeleton className="h-4 w-32" />;

  const mine = (resumes.data ?? []).filter((r) => r.docType !== 'cover_letter');
  const sent = mine.find((r) => r.id === application.resumeId);
  const likely = sent ? undefined : resumeMadeFor(job, mine);
  const record = (resumeId: string | null) =>
    save.mutate(
      { id: application.id, resumeId },
      {
        onError: () => showToast('We couldn’t save that. Try again.', { tone: 'error' }),
      },
    );
  const press = cn(textLink, 'text-body-s');

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {sent ? (
        <Link href={resumeHref(sent.id)} className={textLink}>
          {sent.title}
        </Link>
      ) : likely ? (
        <>
          <span className="font-normal text-text-secondary">Was it {likely.title}?</span>
          <button
            type="button"
            className={press}
            disabled={save.isPending}
            onClick={() => record(likely.id)}
          >
            Yes
          </button>
        </>
      ) : (
        <span className="font-normal text-text-secondary">Not recorded</span>
      )}
      {mine.length > 0 && (
        <FilterDropdown
          trigger={
            <button type="button" className={press} disabled={save.isPending}>
              {sent ? 'Change' : likely ? 'Another one' : 'Choose'}
            </button>
          }
        >
          <FilterRadioGroup
            value={sent?.id ?? NONE}
            onValueChange={(id) => record(id === NONE ? null : id)}
            options={[
              [NONE, 'Not recorded'] as const,
              ...mine.map((r) => [r.id, r.title] as const),
            ]}
          />
        </FilterDropdown>
      )}
    </div>
  );
}
