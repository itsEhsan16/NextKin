import type { ReactNode } from 'react';

import { ApplyAskHost } from '@/features/applications/components/ApplyAskHost';
import { OfferPopupHost } from '@/features/offers/OfferPopupHost';
import { ResumeSyncHost } from '@/features/profile/components/ResumeSyncHost';
import { RunWatcher } from '@/features/tailor/RunWatcher';
import { Sidebar } from '@/navigation/Sidebar';
import { AnalyticsIdentity } from '@/providers/AnalyticsIdentity';
import { AppOpened } from '@/providers/AppOpened';
import { SessionGate } from '@/providers/SessionGate';
import { TopBar } from '@/navigation/TopBar';
import { Toaster } from '@/ui/Toaster';

/**
 * The authenticated shell. The sidebar owns a 240px gutter (72 collapsed). The rest is the
 * app-wide top bar, pinned over the page, and the page itself, laid out by each screen's
 * `pageFrame` (`toreview.md` §16, §28). The toaster sits outside the page so a confirmation
 * outlives the route change that often follows it (`toreview.md` §85).
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <TopBar />
        <main id="main">{children}</main>
      </div>
      <Toaster />
      {/* Runs the user left with "Leave and notify me" (toreview §114). */}
      <RunWatcher />
      <ApplyAskHost />
      {/* The profile, filled from the base resume; asks when the resume changes. */}
      <ResumeSyncHost />
      {/* One offer popup at most a session: renewal, limit or yearly (toreview §301). */}
      <OfferPopupHost />
      <AppOpened />
      <AnalyticsIdentity />
      <SessionGate />
    </div>
  );
}
