import { Suspense } from 'react';

import { JobFlowScreen } from '@/features/create/jobFlow/JobFlowScreen';
import { BuildRoute } from '@/features/create/screens/CreateRoutes';
import { PageTransition } from '@/ui/PageTransition';

/** Build Resume — the job first, then the resume, the comparison and what to improve (toreview §126). */
export default function BuildFlowPage() {
  return (
    <PageTransition>
      <Suspense fallback={<JobFlowScreen flow="build" />}>
        <BuildRoute />
      </Suspense>
    </PageTransition>
  );
}
