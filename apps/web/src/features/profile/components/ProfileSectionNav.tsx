'use client';

import { useEffect, useState, type MouseEvent } from 'react';

import { cn } from '@/lib/cn';
import { replaceQuery } from '@/lib/replaceQuery';
import { cardSurface } from '@/ui/Card';
import { CheckCircleIcon } from '@/ui/icons';

import { PROFILE_SECTIONS, sectionElementId, type ProfileSection } from '../profileLibrary';

const REDUCED = '(prefers-reduced-motion: reduce)';

/** Tells every nav on the page which section was just asked for. */
const CHOSEN = 'profile-section-chosen';

/**
 * The section last jumped to. It stays the highlighted one until the person scrolls by hand:
 * a short last section can never reach the top, so reading the position alone would light the
 * one above it.
 */
let chosen: ProfileSection | null = null;

/** Brings a section to the top, under the pinned bar (its `scroll-mt`), and keeps it in the address. */
export function scrollToSection(section: ProfileSection): void {
  const el = document.getElementById(sectionElementId(section));
  const reduced = typeof window.matchMedia === 'function' && window.matchMedia(REDUCED).matches;
  chosen = section;
  window.dispatchEvent(new CustomEvent(CHOSEN));
  el?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  replaceQuery('tab', section);
}

/** The last section whose top has passed a line 30% down the window; the last one at the end. */
function sectionInView(): ProfileSection {
  const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
  if (atEnd) return PROFILE_SECTIONS[PROFILE_SECTIONS.length - 1]!.id;
  const line = window.innerHeight * 0.3;
  let current: ProfileSection = 'details';
  for (const { id } of PROFILE_SECTIONS) {
    const top = document.getElementById(sectionElementId(id))?.getBoundingClientRect().top;
    if (top !== undefined && top <= line) current = id;
  }
  return current;
}

/** The section to highlight: the one jumped to, else the one in view. */
function useActiveSection(): ProfileSection {
  const [active, setActive] = useState<ProfileSection>('details');
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setActive(chosen ?? sectionInView()));
    };
    // Scrolling by hand lets the position decide again.
    const release = () => {
      chosen = null;
    };
    const keys = (event: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key))
        release();
    };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener(CHOSEN, update);
    window.addEventListener('wheel', release, { passive: true });
    window.addEventListener('touchmove', release, { passive: true });
    window.addEventListener('keydown', keys);
    update();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
      window.removeEventListener(CHOSEN, update);
      window.removeEventListener('wheel', release);
      window.removeEventListener('touchmove', release);
      window.removeEventListener('keydown', keys);
    };
  }, []);
  return active;
}

export type ProfileSectionNavProps = {
  /** Sections holding an unticked checklist item get a dot. */
  missing: Set<ProfileSection>;
  /** Every checklist item done: the rail says so in a line instead of the full card. */
  complete: boolean;
  /** `rail`: the sticky list beside the page; `bar`: a scrolling row above it on narrow screens. */
  variant: 'rail' | 'bar';
  className?: string;
};

/** "On this page" (toreview §295): every section one click away, and what is left to fill in. */
export function ProfileSectionNav({
  missing,
  complete,
  variant,
  className,
}: ProfileSectionNavProps) {
  const active = useActiveSection();
  const rail = variant === 'rail';

  const jump = (event: MouseEvent<HTMLAnchorElement>, section: ProfileSection) => {
    event.preventDefault();
    scrollToSection(section);
  };

  return (
    <nav
      aria-label={rail ? 'Profile sections' : 'Profile sections, compact'}
      className={cn(rail && cn(cardSurface, 'p-3'), className)}
    >
      {rail && (
        <p className="px-3 pb-1.5 pt-1 text-caption-m font-semibold uppercase tracking-caps text-text-tertiary">
          On this page
        </p>
      )}
      <ul
        className={cn(
          rail ? 'flex flex-col gap-0.5' : '-mx-1 flex gap-2 overflow-x-auto px-1 pb-1',
        )}
      >
        {PROFILE_SECTIONS.map(({ id, label }) => {
          const current = id === active;
          return (
            <li key={id} className="shrink-0">
              <a
                href={`#${sectionElementId(id)}`}
                onClick={(event) => jump(event, id)}
                aria-current={current ? 'location' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-2 text-body-m font-semibold transition-colors duration-press ease-standard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
                  rail ? 'rounded-md px-3' : 'rounded-full border px-4 shadow-card',
                  current
                    ? cn('bg-surface-brand text-brand-700', !rail && 'border-border-brand-strong')
                    : cn(
                        'text-text-secondary hover:bg-surface-muted hover:text-text-primary',
                        !rail && 'border-border-subtle bg-surface-card',
                      ),
                )}
              >
                <span className="flex-1">{label}</span>
                {missing.has(id) && (
                  <>
                    <span aria-hidden className="size-2 shrink-0 rounded-full bg-warning-500" />
                    <span className="sr-only">, something to add</span>
                  </>
                )}
              </a>
            </li>
          );
        })}
      </ul>
      {rail && complete && (
        <p className="mt-2 flex items-center gap-2 border-t border-border-subtle px-3 pb-1 pt-3 text-body-s font-semibold text-success-700">
          <CheckCircleIcon aria-hidden className="size-4 shrink-0 text-success-600" />
          Profile complete
        </p>
      )}
    </nav>
  );
}
