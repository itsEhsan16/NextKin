import type { Profile } from '@nextkin/shared/models';
import type { Route } from 'next';

import { preferredJobType } from '@/features/account/accountLibrary';
import { ProfileGoalsIllustration } from '@/ui/illustrations';

import { sectionElementId } from '../profileLibrary';
import { ProfileCard } from './ProfileCard';

const CHIP =
  'rounded-full border border-border-subtle bg-surface-card px-3.5 py-1.5 text-body-s font-semibold text-text-primary';

/**
 * "Job preferences" (476:910): the roles wanted as chips, then where and what kind of job. Job
 * lists and matches start from these. Settings edits them, so Edit goes there (toreview §294.7).
 */
export function CareerPreferencesCard({ profile }: { profile: Profile }) {
  const { desiredRoles, locations } = profile.preferences;
  const facts = [
    { label: 'Locations', value: locations.join(' · ') },
    { label: 'Job type', value: preferredJobType(profile) },
  ].filter((fact) => fact.value);

  return (
    <ProfileCard
      id={sectionElementId('preferences')}
      title="Job preferences"
      Art={ProfileGoalsIllustration}
      action={{ kind: 'editAt', href: '/settings?tab=preferences' as Route }}
    >
      {desiredRoles.length === 0 && facts.length === 0 ? (
        <p className="mt-3 text-body-m text-text-tertiary">
          Say what you&apos;re looking for. Job matches start from it.
        </p>
      ) : (
        <>
          {desiredRoles.length > 0 && (
            <ul aria-label="Roles you want" className="mt-4 flex flex-wrap gap-2">
              {desiredRoles.map((role) => (
                <li key={role} className={CHIP}>
                  {role}
                </li>
              ))}
            </ul>
          )}
          {facts.length > 0 && (
            <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {facts.map(({ label, value }) => (
                <div key={label} className="min-w-0">
                  <dt className="text-body-s font-semibold text-text-tertiary">{label}</dt>
                  <dd className="mt-0.5 text-body-m font-semibold text-text-primary">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
    </ProfileCard>
  );
}
