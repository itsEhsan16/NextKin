import type { AccountSession, ConnectedProvider, ProfileVisibility } from '@nextkin/shared/models';

import { formatCoarseAge } from '@/lib/format';

/**
 * How the Settings board (Figma 254:326) reads the account. See `toreview.md` §21.
 */

/**
 * The board's eight sections (254:1009) in its order, each one's name and the line under it
 * verbatim. Account, Preferences and Notifications are drawn; Privacy & data and Connected
 * accounts are built from mockups (`toreview.md` §30).
 */
export const SETTINGS_SECTIONS = {
  account: { label: 'Account', description: 'Email, phone, basic info' },
  preferences: { label: 'Preferences', description: 'App settings and language' },
  notifications: { label: 'Notifications', description: 'Manage what you receive' },
  privacy: { label: 'Privacy & data', description: 'Control your data' },
  connected: { label: 'Connected accounts', description: 'Google sign-in' },
  billing: { label: 'Billing & plan', description: 'Manage subscription' },
  security: { label: 'Security', description: 'Two-factor auth, sessions' },
  delete: { label: 'Delete account', description: 'Permanently delete your account' },
} as const satisfies Record<string, { label: string; description: string }>;

export type SettingsSection = keyof typeof SETTINGS_SECTIONS;

/** The ids in the board's order, for the list down the left. */
export const SETTINGS_SECTION_ORDER = Object.keys(SETTINGS_SECTIONS) as SettingsSection[];

export const isSettingsSection = (value: string): value is SettingsSection =>
  Object.hasOwn(SETTINGS_SECTIONS, value);

/**
 * "Profile visibility" (Privacy & data mockup). The mockup shows "Visible to recruiters" and names
 * the other two in the row's line: "recruiters, public, or private".
 */
export const PROFILE_VISIBILITY_OPTIONS: readonly ProfileVisibility[] = [
  'recruiters',
  'public',
  'private',
];

export const PROFILE_VISIBILITY_LABEL: Record<ProfileVisibility, string> = {
  recruiters: 'Visible to recruiters',
  public: 'Public',
  private: 'Private',
};

/** Connected accounts' rows: each provider's name and the mockup's line under it. */
export const CONNECTED_PROVIDER: Record<ConnectedProvider, { name: string; line: string }> = {
  google: { name: 'Google', line: 'Use Google to sign in and sync your data.' },
};

/** "Mac • Chrome" (254:572). */
export const sessionName = (session: AccountSession): string =>
  `${session.platform} • ${session.browser}`;

/** "Current session", or when a device was last used: "Last active 3 days ago" (254:577, 587). */
export function sessionActivity(session: AccountSession, now: Date = new Date()): string {
  if (session.current) return 'Current session';
  const age = formatCoarseAge(session.lastActiveAt, now);
  return `Last active ${age === 'Today' ? 'today' : age}`;
}
