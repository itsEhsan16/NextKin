import { describe, expect, it, vi } from 'vitest';

import { createMockRepos } from '../src/repos';
import { createHttpClient } from '../src/repos/http/client';
import { createHttpGenerationsRepo } from '../src/repos/http/generationsRepo';
import { createHttpJdRepo } from '../src/repos/http/jdRepo';
import { createMockStore } from '../src/repos/state';

/**
 * A job-board listing's JD is read by the model on the server (toreview §320), so it comes back
 * `extracting`. Everything that starts from a listing waits for it: the tailor comparison, the
 * Build screen's `forJob`, and a run started with only a `jobId`.
 */

const JOB = '0b6a8e5e-4c1f-4f7a-9a51-2c3d4e5f6a7b';
const JD = '7d1c2b3a-5e6f-4a8b-9c0d-1e2f3a4b5c6d';
const RESUME = '3f2e1d0c-9b8a-4c7d-8e6f-5a4b3c2d1e0f';

const draft = (status: 'extracting' | 'ready', skills: string[] = []) => ({
  id: JD,
  source: 'job',
  title: 'Full Stack Software Engineer',
  jobId: JOB,
  requiredSkills: skills,
  preferredSkills: [],
  tools: [],
  responsibilities: [],
  rawText: 'Full Stack Software Engineer at Acme',
  requirements: [],
  status,
  createdAt: '2026-12-31T00:00:00.000Z',
});

/** A server whose listing JD is ready on the second look. */
function server() {
  const calls: string[] = [];
  let looks = 0;
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
      .replace('http://api.test', '')
      .replace(/^\/api\/v1/, '');
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${path}`);
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    if (method === 'POST' && path === '/jd') return json(draft('extracting'), 202);
    if (method === 'GET' && path === `/jd/${JD}`)
      return json(
        (looks += 1) >= 2
          ? draft('ready', ['Incident management', 'TypeScript'])
          : draft('extracting'),
      );
    return json({ error: { code: 'NOT_FOUND', message: 'not here' } }, 404);
  });
  const http = createHttpClient({
    baseUrl: 'http://api.test',
    client: 'web',
    fetch: fetch as unknown as typeof globalThis.fetch,
  });
  return { http, calls };
}

describe('a listing’s job description is awaited', () => {
  it('forJob hands back the finished reading, not the one still being read', async () => {
    const { http, calls } = server();
    const repo = createHttpJdRepo(http, undefined, createMockRepos(createMockStore()).jd, {
      everyMs: 1,
    });
    const done = await repo.forJob(JOB);
    expect(done).toMatchObject({
      status: 'ready',
      requiredSkills: ['Incident management', 'TypeScript'],
    });
    expect(calls.filter((c) => c === `GET /jd/${JD}`).length).toBeGreaterThanOrEqual(2);
  });

  it('the comparison is asked for only once the reading is ready', async () => {
    const { http, calls } = server();
    const repo = createHttpJdRepo(http, undefined, createMockRepos(createMockStore()).jd, {
      everyMs: 1,
    });
    await repo.compare(RESUME, JOB).catch(() => undefined);
    const compared = calls.findIndex((c) => c.startsWith(`GET /jd/${JD}/comparison`));
    const lastLook = calls.lastIndexOf(`GET /jd/${JD}`);
    expect(compared).toBeGreaterThan(lastLook);
    expect(calls.filter((c) => c === `GET /jd/${JD}`).length).toBeGreaterThanOrEqual(2);
  });

  it('a run started from a listing waits for its JD before it starts', async () => {
    const { http, calls } = server();
    const repo = createHttpGenerationsRepo(
      http,
      createMockRepos(createMockStore()).generations,
      () => undefined,
      { everyMs: 1 },
    );
    await repo
      .start({
        kind: 'zero_resume',
        jobId: JOB,
        zero: { fullName: 'A B', yearsBand: 'none', yearsExperience: 0, targetTitle: 'Engineer' },
      })
      .catch(() => undefined);
    const started = calls.indexOf('POST /generations');
    expect(started).toBeGreaterThan(calls.lastIndexOf(`GET /jd/${JD}`));
    expect(calls.filter((c) => c === `GET /jd/${JD}`).length).toBeGreaterThanOrEqual(2);
  });
});
