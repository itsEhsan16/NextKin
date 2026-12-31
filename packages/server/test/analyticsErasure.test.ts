import { describe, expect, it, vi } from 'vitest';

import { createAnalyticsErasure } from '../src/services/analyticsErasure';

const erase = (response: Response) => {
  const fetchImpl = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => response);
  return { fetchImpl, forget: createAnalyticsErasure({ host: 'https://us.posthog.com/', projectId: '42', key: 'phx_test', fetchImpl: fetchImpl as unknown as typeof fetch }) };
};

describe('deleting a person from PostHog (toreview §322)', () => {
  it('asks for the person by account id, events included', async () => {
    const { fetchImpl, forget } = erase(Response.json({ persons_found: 1, deletion_errors: [] }, { status: 202 }));
    await forget('user-1');
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://us.posthog.com/api/projects/42/persons/bulk_delete/');
    expect(JSON.parse(String(init.body))).toEqual({ distinct_ids: ['user-1'], delete_events: true });
  });

  it('fails on a refusal, and on a 202 that lists an error', async () => {
    await expect(erase(new Response('', { status: 403 })).forget('u')).rejects.toThrow('403');
    await expect(erase(Response.json({ deletion_errors: [{ step: 'person' }] }, { status: 202 })).forget('u')).rejects.toThrow('could not delete');
  });
});
