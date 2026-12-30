import { applyPageOf } from '@nextkin/shared/jobs/applyPage';
import { parseYears } from '@nextkin/shared/jobs/jdParse';
import { yearsAskedIn } from '@nextkin/shared/jobs/posting';
import type { Job, MatchBasis, Profile } from '@nextkin/shared/models';

import type { ScoreReason } from '@/ui/ScoreVerdict';
import type { JobFactsKnown } from '@nextkin/shared/queries';
import type { Route } from 'next';

/** The job's own page (724:2). */
export function jobPageHref(id: string): Route {
  return `/jobs/${encodeURIComponent(id)}` as Route;
}

/** The tailor flow for one job (734:2). */
export function tailorHref(id: string): Route {
  return `/jobs/${encodeURIComponent(id)}/tailor` as Route;
}

const norm = (value: string) => value.trim().toLowerCase();

/** Whether the profile lists a skill, matched on its words rather than its spelling. */
export const hasSkill = (profile: Profile | undefined, skill: string): boolean =>
  Boolean(profile?.skills.some((own) => norm(own) === norm(skill)));

export type MatchRow = {
  label: string;
  value: string;
  /** Null when there is nothing to compare: neither a tick nor a cross. */ met: boolean | null;
};

/**
 * The match card's four lines (724:2, "Experience level · Meets"), read off the profile against
 * the listing — so each says something true about this user, not a copy of the board's. For a job
 * description (`known`), a line the JD gives nothing for is left out rather than called a match.
 */
export function matchRows(
  job: Job,
  profile: Profile | undefined,
  known?: JobFactsKnown,
): MatchRow[] {
  const rows = listingMatchRows(job, profile);
  if (!known) return rows;
  return rows.filter(
    (row) =>
      (row.label !== 'Experience level' || known.years) &&
      (row.label !== 'Location' || known.location || known.remote) &&
      (row.label !== 'Work type' || known.remote),
  );
}

function listingMatchRows(job: Job, profile: Profile | undefined): MatchRow[] {
  // The server's count when there is one (the same ledger behind the number); else the tags.
  const basis = job.matchBasis;
  const skills = job.tags;
  // A skill only listed on the profile earns half credit (D-14): counted apart, never as met
  // (toreview §153), so "18 of 18" can't sit beside a 50% score.
  const have = basis
    ? basis.requiredMet
    : skills.filter((skill) => hasSkill(profile, skill)).length;
  const listed = basis?.requiredPartial ?? 0;
  const total = basis ? basis.requiredTotal : skills.length;
  const years = profile?.yearsExperience;
  const asked = job.experienceYears?.min ?? parseYears(yearsAskedIn(job.requirements) ?? '')?.min;
  const experienceMet = years == null || asked == null ? null : years >= asked;
  // No data is not a pass: the row says what's missing instead.
  const experienceValue =
    asked == null
      ? 'Not stated'
      : years == null
        ? 'Add to your profile'
        : experienceMet
          ? 'Meets'
          : 'Below';
  const places = profile?.preferences.locations ?? [];
  const remote = job.remote === 'remote' && !job.workplaceUnstated;
  const locationMet = remote
    ? true
    : places.length === 0
      ? null
      : places.some((place) => norm(job.location).includes(norm(place).split(',')[0] ?? ''));
  const locationValue = remote
    ? 'Remote'
    : places.length === 0
      ? 'Add to your profile'
      : locationMet
        ? 'Matches'
        : 'Differs';
  const wanted = profile?.preferences.remote;
  const workMet =
    !wanted || job.workplaceUnstated
      ? null
      : wanted === 'any' ||
        wanted === job.remote ||
        (wanted === 'hybrid' && job.remote !== 'remote');
  const skillsRow: MatchRow = {
    // The engine's basis counts the listing's requirements, not its skill tags. Calling it
    // "Skills" put "5 of 5" beside a Qualifications list showing 4 of 6 tags (audit JB-02/JB-18).
    label: basis ? 'Requirements' : 'Skills',
    value: listed > 0 ? `${have} shown · ${listed} listed of ${total}` : `${have} of ${total}`,
    met: have === total,
  };
  // Nothing marked required: the skills it was compared on instead, and no row at "0 of 0".
  const nice = basis && total === 0 ? basis.preferredTotal : 0;
  return [
    { label: 'Experience level', value: experienceValue, met: experienceMet },
    ...(total > 0 ? [skillsRow] : []),
    ...(basis && nice > 0
      ? [
          {
            label: 'Skills it mentions',
            value: `${basis.preferredMet} of ${nice}`,
            met: basis.preferredMet === nice,
          },
        ]
      : []),
    { label: 'Location', value: locationValue, met: locationMet },
    {
      label: 'Work type',
      value: job.workplaceUnstated
        ? 'Not stated'
        : !wanted
          ? 'Add to your profile'
          : workMet
            ? 'Matches'
            : 'Differs',
      met: workMet,
    },
  ];
}

/**
 * Why a job matches, from the engine's own criteria (redesign R5a, audit JB-04): the editorial
 * "Matches your…" line sat beside an AI sparkle but was fixture prose. What's met comes first, then
 * what's only partly met (D-14), then what's missing. Preferred-only criteria are left out.
 */
export function reasonsFromCriteria(job: Job, max: number): ScoreReason[] {
  const criteria = job.matchCriteria ?? [];
  const order = { met: 0, partial: 1, missing: 2 } as const;
  return criteria
    .filter((c): c is typeof c & { state: keyof typeof order } => c.state in order)
    .sort((a, b) => order[a.state] - order[b.state])
    .slice(0, max)
    .map((c) => ({ kind: c.state, label: c.label }));
}

/** "4 of 5 required": what a band rests on, short enough for a card (audit JB-05, G16). */
export function requiredCaption(basis: MatchBasis | undefined): string | undefined {
  if (!basis || basis.requiredTotal === 0) return undefined;
  return `${basis.requiredMet} of ${basis.requiredTotal} required`;
}

/** "Mountain View, CA" beside the company name: the headquarters' city and state, shortened. */
export function shortPlace(place: string | undefined): string | undefined {
  if (!place) return undefined;
  const [city, region] = place.split(',').map((part) => part.trim());
  const STATES: Record<string, string> = { California: 'CA', Washington: 'WA', 'New York': 'NY' };
  return region ? `${city}, ${STATES[region] ?? region}` : city;
}

/** The employer's site as written on the page: "google.com", whatever the stored form. */
export const siteLabel = (url: string): string =>
  url.replace(/^https?:\/\//, '').replace(/\/$/, '');

/** Where "Apply on company site" goes: the employer's application page, else its site. */
export const applyUrl = (job: Job): string => applyPageOf(job) ?? '';
