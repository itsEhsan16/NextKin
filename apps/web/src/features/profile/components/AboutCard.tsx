'use client';

import type { Profile } from '@nextkin/shared/models';
import { useState } from 'react';

import { cn } from '@/lib/cn';
import { ProfileAccountIllustration } from '@/ui/illustrations';
import { textLink } from '@/ui/textLink';

import { ABOUT_FOLD, sectionElementId } from '../profileLibrary';
import { ProfileCard } from './ProfileCard';
import { DetailsDialog } from './edit/DetailsDialog';

/** "About" (476:645): the person's own words, at a reading width; a long bio folds to four lines. */
export function AboutCard({ profile }: { profile: Profile }) {
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const long = (profile.bio?.length ?? 0) > ABOUT_FOLD;
  return (
    <ProfileCard
      id={sectionElementId('about')}
      title="About"
      Art={ProfileAccountIllustration}
      action={{ kind: 'edit', onClick: () => setEditing(true) }}
    >
      {profile.bio ? (
        <>
          <p
            className={cn(
              'mt-3 max-w-prose whitespace-pre-line text-prose text-text-secondary',
              long && !expanded && 'line-clamp-4',
            )}
          >
            {profile.bio}
          </p>
          {long && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((open) => !open)}
              className={cn(textLink, 'mt-2 text-body-m')}
            >
              {expanded ? 'Show less' : 'Show more'}
            </button>
          )}
        </>
      ) : (
        <p className="mt-3 text-body-m text-text-tertiary">
          Add a few lines about yourself. Job matches and AI suggestions read them.
        </p>
      )}
      <DetailsDialog open={editing} profile={profile} onClose={() => setEditing(false)} />
    </ProfileCard>
  );
}
