import { usePathname } from 'expo-router';
import { useEffect } from 'react';

import { useCurrentUser, usePrivacySettings } from '@/data/queries';
import { useSessionStore } from '@/features/auth';
import { identifyUser, setAnalyticsAllowed, trackScreen } from '@/lib/analytics';

/**
 * Counts screens and ties them to the signed-in account's id in PostHog (toreview §302, §306), and
 * stops PostHog when the account has "Share anonymized data" off. Draws nothing.
 */
export function AnalyticsHost() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname) trackScreen(pathname);
  }, [pathname]);
  const signedIn = useSessionStore((state) => state.status === 'signed_in');
  return signedIn ? <Identify /> : null;
}

function Identify() {
  const { data: user } = useCurrentUser();
  const { data: privacy } = usePrivacySettings();
  const allowed = privacy?.shareAnonymizedData !== false;
  useEffect(() => {
    setAnalyticsAllowed(allowed);
  }, [allowed]);
  useEffect(() => {
    if (user && allowed) identifyUser(user.id);
  }, [user, allowed]);
  return null;
}
