import type { Job } from '@nextkin/shared/models';
import { applyPageOf } from '@nextkin/shared/queries';

import { showToast } from '@/lib/toast';

/** "Apply": the employer's page in a new tab. NextKin submits nothing, and asks nothing after. */
export function openApplyPage(job: Job) {
  const page = applyPageOf(job);
  if (page) window.open(page, '_blank', 'noreferrer');
  else showToast('This job has no page to apply on.', { tone: 'error' });
}
