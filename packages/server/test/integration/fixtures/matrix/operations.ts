import type { MatrixEntry } from './types';

/** The authorization matrix's entries for Settings › Operations (audit M30). The bodies change nothing. */
export const operationsMatrix: Record<string, MatrixEntry> = {
  'GET /api/v1/admin/operations': { access: 'admin', permission: 'platform.manage' },
  'PUT /api/v1/admin/operations/ai': { access: 'admin', permission: 'platform.manage', body: { enabled: true, reason: 'Matrix probe', confirm: true } },
  'PUT /api/v1/admin/operations/app-versions': { access: 'admin', permission: 'platform.manage', body: { platform: 'ios', minimum: '0.0.0', latest: '0.0.0', confirm: true } },
};
