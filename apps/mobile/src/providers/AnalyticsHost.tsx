import { usePathname } from 'expo-router';
import { useEffect } from 'react';

import { useCurrentUser } from '@/data/queries';
import { useSessionStore } from '@/features/auth';
import { identifyUser, trackScreen } from '@/lib/analytics';

/** Counts screens and names the signed-in person to PostHog (toreview §302). Draws nothing. */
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
  useEffect(() => {
    if (user) identifyUser(user);
  }, [user]);
  return null;
}
