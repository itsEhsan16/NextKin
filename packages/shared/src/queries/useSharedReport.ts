import { useMutation, useQuery } from '@tanstack/react-query';

import type { ReportCategory } from '../models/adminTrust';
import { sharedReportSchema, type SharedReport } from '../schemas/sharedReport';

import { qk } from './keys';

/**
 * A shared ATS report, read by its public link (ImBackendImplementationPlan P11-10; V2 §4.1). Not a
 * repository: the reader is anyone with the link, signed in or not, so it is one unauthenticated
 * read of the redacted snapshot, same origin. A revoked link and a wrong one both read as missing.
 */
export class SharedReportMissingError extends Error {
  constructor() {
    super('This report link has expired or does not exist.');
    this.name = 'SharedReportMissingError';
  }
}

export async function readSharedReport(token: string, baseUrl = ''): Promise<SharedReport> {
  const response = await fetch(`${baseUrl}/api/v1/public/shared-reports/${encodeURIComponent(token)}`, { headers: { accept: 'application/json' } });
  if (response.status === 404) throw new SharedReportMissingError();
  if (!response.ok) throw new Error(`The report could not be loaded (${response.status}).`);
  return sharedReportSchema.parse(await response.json());
}

export class TooManyReportsError extends Error {
  constructor() {
    super('That’s a lot of reports in a short time. Try again in a few minutes.');
    this.name = 'TooManyReportsError';
  }
}

/**
 * Reports a shared page to staff (audit M30). Anyone with the link can, signed in or not; the
 * server keeps nothing about who did, and limits how often one address can.
 */
export async function reportSharedReport(
  token: string,
  input: { category: ReportCategory; reason: string },
  baseUrl = '',
): Promise<void> {
  const response = await fetch(`${baseUrl}/api/v1/public/shared-reports/${encodeURIComponent(token)}/abuse-reports`, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (response.ok) return;
  if (response.status === 404) throw new SharedReportMissingError();
  if (response.status === 429) throw new TooManyReportsError();
  throw new Error(`The report could not be sent (${response.status}).`);
}

export function useReportSharedReport(token: string) {
  return useMutation({
    mutationFn: (input: { category: ReportCategory; reason: string }) => reportSharedReport(token, input),
  });
}

export function useSharedReport(token: string) {
  return useQuery({
    queryKey: qk.sharedReport(token),
    queryFn: () => readSharedReport(token),
    enabled: token.length > 0,
    // A missing link stays missing: no retries, so the reader sees the answer at once.
    retry: (count, error) => !(error instanceof SharedReportMissingError) && count < 2,
  });
}
