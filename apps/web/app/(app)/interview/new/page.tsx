import { Suspense } from 'react';

import { NewInterviewSetRoute } from '@/features/interview/screens/NewInterviewSetRoute';
import { NewInterviewSetScreen } from '@/features/interview/screens/NewInterviewSetScreen';
import { PageTransition } from '@/ui/PageTransition';

/** A new practice set, from a resume or a role title. */
export default function NewInterviewSetPage() {
  return (
    <PageTransition>
      <Suspense fallback={<NewInterviewSetScreen />}>
        <NewInterviewSetRoute />
      </Suspense>
    </PageTransition>
  );
}
