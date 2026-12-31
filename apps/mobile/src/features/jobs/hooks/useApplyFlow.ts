import { useCallback } from 'react';

import type { Job } from '@/data/models';
import { applyPageOf } from '@/data/queries';
import { openExternalUrl } from '@/lib';
import { showAppToast } from '@/ui/Toast';

export const APPLY_PAGE_UNAVAILABLE = 'We couldn’t open this job’s page. Try again in a moment.';

/**
 * "Apply now". NextKin submits nothing, so this opens the employer's page, and asks nothing
 * after (toreview §317).
 */
export function useApplyFlow(job: Job | undefined) {
  const apply = useCallback(() => {
    if (!job) return;
    const page = applyPageOf(job);
    void (async () => {
      if (!page || (await openExternalUrl(page)) === 'unavailable') {
        showAppToast(APPLY_PAGE_UNAVAILABLE, 'error');
      }
    })();
  }, [job]);

  return { apply };
}
