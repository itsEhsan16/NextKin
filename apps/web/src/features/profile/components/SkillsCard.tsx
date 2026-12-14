'use client';

import { useState } from 'react';

import { cn } from '@/lib/cn';
import { ProfileSkillsIllustration } from '@/ui/illustrations';
import { textLink } from '@/ui/textLink';

import { sectionElementId, SKILLS_FOLD } from '../profileLibrary';
import { ProfileCard } from './ProfileCard';
import { SkillsDialog } from './edit/SkillsDialog';

const CHIP = 'rounded-full bg-surface-brand px-3.5 py-1.5 text-body-s font-semibold text-brand-700';

/**
 * "Skills" (476:875): the profile's skills as chips. A long list folds after the first few and
 * says plainly that it blurs job matches, with the way to trim it (toreview §294, §295).
 */
export function SkillsCard({ skills }: { skills: string[] }) {
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(false);
  const long = skills.length > SKILLS_FOLD;
  const shown = long && !all ? skills.slice(0, SKILLS_FOLD) : skills;

  return (
    <ProfileCard
      id={sectionElementId('skills')}
      title="Skills"
      count={skills.length}
      Art={ProfileSkillsIllustration}
      action={{ kind: 'edit', onClick: () => setEditing(true) }}
    >
      {skills.length === 0 ? (
        <p className="mt-3 text-body-m text-text-tertiary">
          Add your skills. Job matches weigh them against every listing.
        </p>
      ) : (
        <>
          {long && (
            <p className="mt-3 text-body-m text-text-secondary">
              A long list blurs your job matches.{' '}
              <button
                type="button"
                onClick={() => setEditing(true)}
                className={cn(textLink, 'text-body-m')}
              >
                Trim your skills
              </button>
            </p>
          )}
          <ul aria-label="Your skills" className="mt-4 flex flex-wrap gap-2">
            {shown.map((skill) => (
              <li key={skill} className={CHIP}>
                {skill}
              </li>
            ))}
          </ul>
          {long && (
            <button
              type="button"
              aria-expanded={all}
              onClick={() => setAll((was) => !was)}
              className={cn(textLink, 'mt-3 text-body-m')}
            >
              {all ? 'Show fewer' : `Show all ${skills.length}`}
            </button>
          )}
        </>
      )}
      <SkillsDialog open={editing} skills={skills} onClose={() => setEditing(false)} />
    </ProfileCard>
  );
}
