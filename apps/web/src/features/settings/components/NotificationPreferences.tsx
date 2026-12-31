'use client';

import {
  DEFAULT_NOTIFICATION_PREFS,
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
} from '@nextkin/shared/models';
import { useNotificationPrefs, useSetNotificationPrefs } from '@nextkin/shared/queries';
import type { ComponentType, SVGProps } from 'react';

import { AccountCard } from '@/features/account/components/AccountCard';
import { cn } from '@/lib/cn';
import { BUTTON_VARIANT } from '@/ui/buttonStyles';
import { InfoCircleIcon, RefreshIcon } from '@/ui/icons';
import {
  ProfileExperienceIllustration,
  ProfileInsightsIllustration,
  ProfileTermsIllustration,
  SettingsCalendarIllustration,
  SettingsDevicePhoneIllustration,
  SettingsMegaphoneIllustration,
  SettingsPrivacyIllustration,
} from '@/ui/illustrations';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';
import { Switch } from '@/ui/Switch';

type Glyph = ComponentType<SVGProps<SVGSVGElement>>;

/** The board's duotone glyphs (356:645-813), by the category each now stands for. */
const CATEGORY_ICON: Record<NotificationCategory, Glyph> = {
  matches: ProfileExperienceIllustration,
  closing: SettingsCalendarIllustration,
  applications: ProfileTermsIllustration,
  ai: ProfileInsightsIllustration,
  billing: SettingsPrivacyIllustration,
};

type Row = {
  id: string;
  label: string;
  description: string;
  Icon: Glyph;
  checked: boolean;
  set: (on: boolean) => void;
};

/**
 * "Notification preferences" (247:1290), over the same settings the phone app has: five categories
 * and two delivery switches, saved the moment they flip. The board's own channels and topics were
 * read by nothing (audit H9, `toreview.md` §321). What the server does with a switch is decide
 * what reaches the phone; the feed under the bell always has everything.
 */
export function NotificationPreferences() {
  const prefs = useNotificationPrefs();
  const save = useSetNotificationPrefs();

  if (prefs.isPending) return <Skeleton className="h-[34rem] rounded-lg" />;
  // Data first: past the skeleton, only a load with nothing to show is an error. A failed
  // background refresh keeps what is on screen (`toreview.md` §84).
  if (prefs.data === undefined) {
    return (
      <StateView
        tone="danger"
        title="Couldn't load your notification settings"
        message="Check your connection and try again."
        actionLabel="Try again"
        onAction={() => void prefs.refetch()}
      />
    );
  }

  const value = prefs.data;
  const rows: Row[] = [
    ...NOTIFICATION_CATEGORIES.map(({ key, label, description }) => ({
      id: key,
      label,
      description,
      Icon: CATEGORY_ICON[key],
      checked: value.categories[key],
      set: (on: boolean) =>
        save.mutate({ ...value, categories: { ...value.categories, [key]: on } }),
    })),
    {
      id: 'quietHours',
      label: 'Quiet hours',
      description: '10pm – 8am, held until morning',
      Icon: SettingsDevicePhoneIllustration,
      checked: value.quietHours,
      set: (on) => save.mutate({ ...value, quietHours: on }),
    },
    {
      id: 'weeklyDigest',
      label: 'Weekly digest',
      description: 'Anything you missed, Sunday 9am',
      Icon: SettingsMegaphoneIllustration,
      checked: value.weeklyDigest,
      set: (on) => save.mutate({ ...value, weeklyDigest: on }),
    },
  ];

  return (
    <AccountCard
      title="Notification preferences"
      description="Choose what the NextKin app sends to your phone."
      action={
        <button
          type="button"
          onClick={() => save.mutate(DEFAULT_NOTIFICATION_PREFS)}
          className={cn(
            BUTTON_VARIANT.secondary,
            'h-control-sm shrink-0 gap-1.5 rounded-md px-3.5 text-body-s font-semibold',
          )}
        >
          <RefreshIcon aria-hidden className="size-4" />
          Reset to default
        </button>
      }
    >
      <ul
        aria-label="Notifications"
        className="-mx-6 mt-6 divide-y divide-border-subtle border-y border-border-subtle"
      >
        {rows.map(({ id, label, description, Icon, checked, set }) => (
          <li key={id} className="flex min-h-16 items-center gap-4 px-6 py-3">
            <span aria-hidden className="flex w-10 shrink-0 justify-center">
              <Icon className="h-auto max-h-8 w-10" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-body-m font-semibold text-text-primary">{label}</p>
              <p className="text-body-s text-text-tertiary">{description}</p>
            </div>
            <Switch label={label} checked={checked} onChange={set} />
          </li>
        ))}
      </ul>

      <p className="mt-6 flex items-center gap-3 rounded-md bg-surface-brand px-4 py-3 text-body-s text-text-secondary">
        <InfoCircleIcon aria-hidden className="size-5 shrink-0 text-brand-600" />
        Everything still appears under the bell here. A failed payment always reaches your phone.
      </p>
    </AccountCard>
  );
}
