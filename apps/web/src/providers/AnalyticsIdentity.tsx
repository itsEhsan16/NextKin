'use client';

import { useEffect } from 'react';

import { useCurrentUser } from '@nextkin/shared/queries';

import { identifyUser } from '@/lib/analytics';

/** Names the signed-in person to PostHog once their account has loaded (toreview §302). */
export function AnalyticsIdentity() {
  const { data: user } = useCurrentUser();
  useEffect(() => {
    if (user) identifyUser(user);
  }, [user]);
  return null;
}
