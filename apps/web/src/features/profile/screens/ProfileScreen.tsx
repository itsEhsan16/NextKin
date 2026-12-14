'use client';

import { completionItems } from '@/features/account/accountLibrary';
import { queryPhase, useCurrentUser, useProfile } from '@nextkin/shared/queries';
import { useEffect, useRef } from 'react';

import { cn } from '@/lib/cn';
import { useReveal } from '@/lib/useReveal';
import { PageHeader } from '@/navigation/PageHeader';
import { pageFillMin, pageFrameInBar } from '@/ui/pageFrame';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';

import { AboutCard } from '../components/AboutCard';
import { CareerPreferencesCard } from '../components/CareerPreferencesCard';
import { CompletionCard } from '../components/CompletionCard';
import { EducationCard } from '../components/EducationCard';
import { ExperienceCard } from '../components/ExperienceCard';
import { ProfileHeader } from '../components/ProfileHeader';
import { ProfileSectionNav, scrollToSection } from '../components/ProfileSectionNav';
import { SkillsCard } from '../components/SkillsCard';
import { SuggestionsCard } from '../components/SuggestionsCard';
import { missingSections, type ProfileSection } from '../profileLibrary';

export type ProfileScreenProps = {
  /** The section to bring into view on arrival: `/profile?tab=skills`. The top otherwise. */
  initialSection?: ProfileSection;
};

/**
 * "Your profile", reworked as one page (toreview §295): who you are at the top, then About,
 * Experience, Education, Skills and Job preferences down one readable column. Beside it, a sticky
 * "On this page" list jumps to any section and marks what is missing; the completion card shows
 * only while something is, and two AI suggestions sit under the list.
 *
 * It replaced the board's six tabs (476:4), which hid each section behind a thin page and
 * repeated the same facts across three Overview cards. It scrolls as a document, as Home does,
 * and starts in the top bar's band (`toreview.md` §87, §91).
 */
export function ProfileScreen({ initialSection }: ProfileScreenProps) {
  const user = useCurrentUser();
  const profile = useProfile();
  const me = user.data;
  const mine = profile.data;
  // The first load fades in (`toreview.md` §102).
  const loaded = useReveal(Boolean(me && mine));

  // A deep link lands on its section once there is a page to scroll.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || !me || !mine || !initialSection || initialSection === 'details') return;
    arrived.current = true;
    scrollToSection(initialSection);
  }, [me, mine, initialSection]);

  if (queryPhase(user) === 'error' || queryPhase(profile) === 'error') {
    return (
      <div className={cn(pageFillMin, 'flex items-center justify-center')}>
        <StateView
          tone="danger"
          title="Something went wrong"
          message="We couldn't load your profile. Check your connection and try again."
          actionLabel="Try again"
          onAction={() => {
            void user.refetch();
            void profile.refetch();
          }}
        />
      </div>
    );
  }

  const items = me && mine ? completionItems(me, mine) : [];
  const complete = items.every((item) => item.done);
  const missing = missingSections(items);

  return (
    <div className={cn(pageFrameInBar, 'flex flex-col gap-6 pb-10')}>
      <PageHeader
        eyebrow="Profile"
        title="Your profile"
        subtitle="What job matches and tailored resumes read about you. Keep it short and true."
      />

      {me && mine && (
        <ProfileSectionNav
          variant="bar"
          missing={missing}
          complete={complete}
          className="lg:hidden"
        />
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_var(--spacing-aside-rail)]">
        <div className={cn('flex min-w-0 flex-col gap-6', loaded && 'animate-reveal')}>
          {!me || !mine ? (
            <>
              <Skeleton className="h-52 rounded-lg" />
              <Skeleton className="h-40 rounded-lg" />
              <Skeleton className="h-72 rounded-lg" />
            </>
          ) : (
            <>
              <ProfileHeader user={me} profile={mine} />
              <AboutCard profile={mine} />
              <ExperienceCard roles={mine.experiences} />
              <EducationCard education={mine.education} />
              <SkillsCard skills={mine.skills} />
              <CareerPreferencesCard profile={mine} />
            </>
          )}
        </div>

        {/* Stretched to the column's height, so the list inside can stay pinned while it scrolls. */}
        <aside aria-label="Profile progress" className="flex min-w-0 flex-col gap-6">
          {!me || !mine ? (
            <Skeleton className="h-80 rounded-lg" />
          ) : (
            <>
              {!complete && (
                <div className={cn(loaded && 'animate-reveal')}>
                  <CompletionCard
                    user={me}
                    profile={mine}
                    sweep={loaded}
                    onOpenSection={scrollToSection}
                  />
                </div>
              )}
              <div className="flex flex-col gap-6 lg:sticky lg:top-below-topbar">
                <ProfileSectionNav
                  variant="rail"
                  missing={missing}
                  complete={complete}
                  className="hidden lg:block"
                />
                <SuggestionsCard profile={mine} />
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
