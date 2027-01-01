import type { MatrixEntry } from './types';

/** The authorization matrix's entries for the support queue (audit A4): support and admins, never curators. */
export const supportMatrix: Record<string, MatrixEntry> = {
  'GET /api/v1/admin/support/tickets': { access: 'admin', permission: 'support.manage' },
  'GET /api/v1/admin/support/tickets/{id}': { access: 'admin', permission: 'support.manage' },
  'POST /api/v1/admin/support/tickets/{id}/replies': { access: 'admin', permission: 'support.manage', body: { message: 'Matrix probe' } },
  'PUT /api/v1/admin/support/tickets/{id}/status': { access: 'admin', permission: 'support.manage', body: { status: 'closed' } },
};
