import type { ProfilePreferences } from '@nextkin/shared/models';

import { JobPreferencesCard } from './JobPreferencesCard';
import { PreferencesAside } from './PreferencesAside';

export type PreferencesSectionProps = {
  preferences: ProfilePreferences;
};

/**
 * "Settings → Preferences" (356:2): the job preferences beside a column about them (356:183). The
 * board's App settings and Content & AI cards are gone: nothing read them (`toreview.md` §321).
 * The column is 256px, the board's 280 less enough that the time zone fits beside it at 1396 with
 * the sidebar open. It stays beside the cards while the section is at least 800px wide and drops
 * under them when it isn't (1280 with the sidebar open), so no card gets narrower than its fields.
 * The panel it sits in is the container that width is measured on.
 */
export function PreferencesSection({ preferences }: PreferencesSectionProps) {
  return (
    <div className="grid items-start gap-6 @min-[50rem]:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="flex min-w-0 flex-col gap-6">
        <JobPreferencesCard preferences={preferences} />
      </div>
      <PreferencesAside />
    </div>
  );
}
