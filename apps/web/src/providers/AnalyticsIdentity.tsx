'use client';

import { useEffect } from 'react';

import { useCurrentUser, usePrivacySettings } from '@nextkin/shared/queries';

import { identifyUser, setAnalyticsAllowed } from '@/lib/analytics';

/**
 * Ties PostHog's events to the signed-in account's id once it has loaded, and stops PostHog when the
 * account has "Share anonymized data" off (toreview §302, §306).
 */
export function AnalyticsIdentity() {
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
