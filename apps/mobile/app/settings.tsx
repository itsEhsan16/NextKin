import { Redirect } from 'expo-router';

/**
 * Settings are on Profile's own page now (owner, 2026-12-17), so an old link to /settings lands
 * there.
 */
export default function SettingsRoute() {
  return <Redirect href="/profile" />;
}
