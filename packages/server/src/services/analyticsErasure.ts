import { guardedFetch } from '../net/egress';

/**
 * Deletes a person from PostHog when their account is purged (toreview §322; privacy policy, "How
 * long we keep it"). PostHog knows them by their account id alone. The bulk endpoint takes that id,
 * and an id it has never seen simply finds nobody. PostHog queues the events for deletion.
 */
export type ForgetAnalytics = (userId: string) => Promise<void>;

export interface AnalyticsErasureOptions {
  host: string;
  projectId: string;
  key: string;
  fetchImpl?: typeof fetch;
}

export function createAnalyticsErasure(options: AnalyticsErasureOptions): ForgetAnalytics {
  const fetcher = options.fetchImpl ?? guardedFetch;
  return async (userId) => {
    const res = await fetcher(`${options.host.replace(/\/$/, '')}/api/projects/${encodeURIComponent(options.projectId)}/persons/bulk_delete/`, {
      method: 'POST',
      headers: { authorization: `Bearer ${options.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ distinct_ids: [userId], delete_events: true }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`PostHog answered ${res.status}`);
    // It answers 202 even when it could not delete someone, and lists them.
    const body = (await res.json().catch(() => ({}))) as { deletion_errors?: unknown[] };
    if (body.deletion_errors?.length) throw new Error('PostHog could not delete the person');
  };
}
