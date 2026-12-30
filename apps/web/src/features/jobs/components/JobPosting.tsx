import type { PostingLine, PostingSection } from '@nextkin/shared/jobs/posting';
import type { ComponentType, ReactNode, SVGProps } from 'react';

import { cn } from '@/lib/cn';
import {
  InsightsStarIllustration,
  JdArtDocumentSearchIllustration,
  ProfileCompanyIllustration,
  ProfileGoalsIllustration,
  ProfileLocationIllustration,
  ProfilePaperPlaneIllustration,
  ProfileSkillsIllustration,
  SettingsBillingIllustration,
} from '@/ui/illustrations';

import { JobSection } from './page/JobSections';

type Art = ComponentType<SVGProps<SVGSVGElement>>;

const ART: Record<PostingSection['kind'], Art> = {
  overview: JdArtDocumentSearchIllustration,
  about_company: ProfileCompanyIllustration,
  responsibilities: ProfileGoalsIllustration,
  requirements: ProfileSkillsIllustration,
  preferred: ProfileSkillsIllustration,
  benefits: InsightsStarIllustration,
  compensation: SettingsBillingIllustration,
  location: ProfileLocationIllustration,
  how_to_apply: ProfilePaperPlaneIllustration,
  other: JdArtDocumentSearchIllustration,
  legal: JdArtDocumentSearchIllustration,
};

/** Names for the prose an employer left without a heading; anything else goes unnamed. */
const UNNAMED: Partial<Record<PostingSection['kind'], string>> = {
  compensation: 'Pay',
  location: 'Where you’ll work',
};

/** A run of lines as drawn: paragraphs, and each stretch of bullets as one list. */
function runsOf(lines: readonly PostingLine[]): PostingLine[][] {
  const runs: PostingLine[][] = [];
  for (const line of lines) {
    const last = runs[runs.length - 1];
    if (last && line.bullet && last[0]?.bullet) last.push(line);
    else runs.push([line]);
  }
  return runs;
}

function Lines({ lines, className }: { lines: readonly PostingLine[]; className: string }) {
  return (
    <div className={cn('flex max-w-reading flex-col gap-3', className)}>
      {runsOf(lines).map((run, i) =>
        run[0]?.bullet ? (
          <ul key={i} className="flex flex-col gap-2">
            {run.map((line, at) => (
              <li key={at} className="flex items-start gap-2.5">
                {/* A line-high box, so the dot sits on the first line at either text size. */}
                <span aria-hidden className="flex h-lh shrink-0 items-center">
                  <span className="size-1 rounded-full bg-neutral-400" />
                </span>
                <span className="min-w-0 break-words">{line.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p key={i} className="break-words">
            {run[0]?.text}
          </p>
        ),
      )}
    </div>
  );
}

type Group = { head: PostingSection; parts: PostingSection[] };

/** Sections with the parts ("Backend" under "Requirements") that belong to each. */
function groupsOf(sections: readonly PostingSection[]): Group[] {
  const groups: Group[] = [];
  for (const section of sections) {
    const last = groups[groups.length - 1];
    if (section.part && last) last.parts.push(section);
    else groups.push({ head: section, parts: [] });
  }
  return groups;
}

/**
 * The employer's posting, in full and in their own words, headings and order (owner, 2026-12-30:
 * "we do not need to compress it at all or rewrite it, we need to present it very well"; toreview
 * §314). Only the closing legal text moves, to the end and a smaller size; nothing is folded away.
 *
 * `page` is the job page's sections with their art; `panel` the Jobs list's detail card, plainer
 * and closer. `skills` sits at the top of the first section that says what the job asks for.
 */
export function JobPosting({
  sections,
  variant,
  skills,
}: {
  sections: readonly PostingSection[];
  variant: 'page' | 'panel';
  skills?: ReactNode;
}) {
  const page = variant === 'page';
  const text = page ? 'text-body-m text-text-secondary' : 'text-prose text-text-secondary';
  const groups = groupsOf(sections.filter((s) => s.kind !== 'legal'));
  const legal = sections.filter((s) => s.kind === 'legal');
  const asks = groups.findIndex(
    (g) => g.head.kind === 'requirements' && (g.head.lines.length > 0 || g.parts.length > 0),
  );
  const legalLines = legal.flatMap((s): PostingLine[] => [
    ...(s.heading ? [{ text: s.heading, bullet: false }] : []),
    ...s.lines,
  ]);

  return (
    <div className={page ? undefined : 'flex flex-col gap-5'}>
      {groups.map(({ head, parts }, i) => {
        const title = head.heading ?? UNNAMED[head.kind];
        const body = (
          <div className="flex flex-col gap-4">
            {i === asks && skills}
            {head.lines.length > 0 && <Lines lines={head.lines} className={text} />}
            {parts.map((part, at) => (
              <div key={at}>
                <h3 className="mb-2 text-body-m font-semibold text-text-primary">{part.heading}</h3>
                <Lines lines={part.lines} className={text} />
              </div>
            ))}
          </div>
        );
        const id = `posting-${variant}-${i}`;
        if (!title)
          return (
            <div key={id} className={page ? 'px-8 py-3' : undefined}>
              {body}
            </div>
          );
        // The art says what a section is about; a heading of the employer's own that says something
        // else, or only introduces the next, is a plain one.
        if (page && (head.kind === 'other' || head.part || !(head.lines.length || parts.length)))
          return (
            <section key={id} aria-labelledby={id} className="px-8 py-3">
              <h2 id={id} className="mb-2 text-title-l text-text-primary">
                {title}
              </h2>
              {body}
            </section>
          );
        if (page)
          return (
            <JobSection key={id} id={id} Art={ART[head.kind]} title={title}>
              {body}
            </JobSection>
          );
        return (
          <section key={id} aria-labelledby={id}>
            <h3 id={id} className="mb-1.5 text-title-l font-bold text-neutral-800">
              {title}
            </h3>
            {body}
          </section>
        );
      })}
      {asks === -1 && skills && <div className={page ? 'px-8 py-5' : undefined}>{skills}</div>}
      {legalLines.length > 0 && (
        <section
          aria-label="Legal information from the employer"
          className={page ? 'px-8 pb-3 pt-5' : undefined}
        >
          <Lines
            lines={legalLines}
            className="border-t border-border-subtle pt-4 text-caption-m text-text-tertiary"
          />
        </section>
      )}
    </div>
  );
}
