'use client';

import type { PrivacySettings } from '@nextkin/shared/models';
import { useUpdatePrivacySettings } from '@nextkin/shared/queries';

import { AccountCard } from '@/features/account/components/AccountCard';
import { SettingsMatchScoreIllustration, SettingsSecurityIllustration } from '@/ui/illustrations';
import { Switch } from '@/ui/Switch';

import { SaveStatus, useSaveStatus } from '../useSaveStatus';

import { SETTING_LIST, SettingRow } from './SettingRow';

/**
 * "Privacy settings" (Privacy & data mockup): V2 §8.5's analytics opt-out, saved the moment it
 * changes. The mockup's profile visibility, recruiter and search-engine rows are gone: there is no
 * public profile or recruiter search for them to control (`toreview.md` §30, §321).
 */
export function PrivacySettingsCard({ settings }: { settings: PrivacySettings }) {
  const update = useUpdatePrivacySettings();
  const saved = useSaveStatus();
  const save = (patch: Partial<PrivacySettings>) =>
    saved.run((options) => update.mutate(patch, options));

  return (
    <AccountCard
      Art={SettingsSecurityIllustration}
      title="Privacy settings"
      description="Choose how your information is used."
      action={<SaveStatus state={saved.state} />}
    >
      <ul className={SETTING_LIST}>
        <SettingRow
          Icon={SettingsMatchScoreIllustration}
          title="Share anonymized data"
          line="Help us improve NextKin by sharing anonymized usage data."
          control={(lineId) => (
            <Switch
              label="Share anonymized data"
              describedBy={lineId}
              checked={settings.shareAnonymizedData}
              onChange={(on) => save({ shareAnonymizedData: on })}
            />
          )}
        />
      </ul>
    </AccountCard>
  );
}
