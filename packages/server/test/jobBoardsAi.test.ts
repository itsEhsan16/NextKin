import { describe, expect, it } from 'vitest';

import { toParams } from '../src/ai/providers/messages';
import { categoriesFromAnswer, isAiCandidate, SORT_MODEL, sortCost, sortRequest } from '../src/jobs/boards/aiSort';
import { createAnthropicBatchApi, createDirectSort } from '../src/jobs/boards/aiSortSenders';
import { sortBoardJobs } from '../src/jobs/boards/fetchRun';
import { SEED_CATEGORIES } from '../src/jobs/boards/seedCategories';
import type { BoardJob } from '../src/jobs/boards/sources';
import type { LlmProvider } from '../src/ai/types';

/**
 * The AI sort of generic-title board jobs (toreview §289). No model is called here: requests are
 * checked as built, answers come from stand-ins.
 */

const categories = SEED_CATEGORIES.map(({ slug, label }) => ({ slug, label }));
const job = { title: 'Senior Software Engineer', department: 'Payments', description: 'Build ledgers in Go.' };

describe('which titles go to the AI', () => {
  it.each(['Software Engineer', 'Senior Software Engineer, Payments', 'Software Engineer II - Enterprise', 'Staff Engineer', 'Senior Staff Engineer', 'Product Engineer', 'Forward Deployed Engineer', 'Member of Technical Staff', 'Java Developer'])(
    'sends "%s"',
    (title) => expect(isAiCandidate(title)).toBe(true),
  );
  it.each(['Backend Engineer', 'Senior Data Engineer', 'iOS Engineer', 'Engineering Manager', 'Account Engineer', 'Staff Logistics Engineer', 'Site Reliability Engineer', 'Software Engineer, Machine Learning', 'Recruiter', 'Product Designer', 'Software Engineer in Test', 'Senior Mechanical Engineer'])(
    'keeps "%s" away',
    (title) => expect(isAiCandidate(title)).toBe(false),
  );

  it('holds aside generic titles in no category or only the broad one, one per link', () => {
    const board = (id: string, title: string): BoardJob => ({ source: 'greenhouse', company: 'acme', id, title, location: 'Remote', applyUrl: `https://boards.greenhouse.io/acme/jobs/${id}`, description: 'We build things.' });
    const { rows, candidates } = sortBoardJobs([board('1', 'Full Stack Engineer'), board('2', 'Software Engineer'), board('3', 'Data Engineer'), board('2', 'Software Engineer'), board('4', 'Staff Engineer')], SEED_CATEGORIES);
    // A generic title is stored under the broad category now, and the AI may add narrower ones.
    expect(rows.map((r) => [r.sourceJobId, r.categories])).toEqual([['1', ['full-stack', 'software-engineer']], ['2', ['software-engineer']], ['3', ['data-engineer']]]);
    expect(candidates.map((c) => [c.sourceJobId, c.categories])).toEqual([['2', []], ['4', []]]);
  });
});

describe('the request', () => {
  const request = sortRequest(job, categories);

  it('is cheap: Haiku 5.5, effort low, thinking off, a short answer', () => {
    expect(request).toMatchObject({ model: SORT_MODEL, maxTokens: 100, effort: 'low', thinking: 'off' });
    expect(SORT_MODEL).toBe('claude-haiku-5-5');
  });

  it('caches the instructions, which are the same for every job and long enough to cache', () => {
    const other = sortRequest({ title: 'Staff Engineer', department: null, description: 'Something else.' }, [...categories].reverse());
    expect(request.system).toEqual(other.system);
    expect(request.system[0]!.cache).toBe(true);
    // Haiku 5.5 caches a prefix of 512 tokens or more. The live test measured 1,167 cached tokens
    // (the tool and these instructions); the instructions alone are well past 500.
    expect(request.system[0]!.text.length).toBeGreaterThan(2_000);
    expect(request.messages[0]!.content).toContain('<posting>');
    expect(request.system[0]!.text).not.toContain('Build ledgers');
  });

  it('goes out with a forced tool, the cache mark, low effort and thinking disabled', () => {
    const params = toParams(request) as unknown as Record<string, unknown>;
    expect(params.tool_choice).toEqual({ type: 'tool', name: 'file_job' });
    expect(params.output_config).toEqual({ effort: 'low' });
    expect(params.thinking).toEqual({ type: 'disabled' });
    expect((params.system as { cache_control?: unknown }[])[0]!.cache_control).toEqual({ type: 'ephemeral' });
    expect(JSON.stringify(params.tools)).toContain('java-full-stack');
  });

  it('cuts the description to its opening', () => {
    const long = sortRequest({ ...job, description: 'x'.repeat(10_000) }, categories);
    expect(long.messages[0]!.content.length).toBeLessThan(3_200);
  });
});

describe('the answer', () => {
  it('keeps only enabled categories, once each', () => {
    expect(categoriesFromAnswer({ categories: ['full-stack', 'full-stack', 'backend', 'frontend'] }, categories)).toEqual(['full-stack', 'frontend']);
  });
  it('treats an empty or malformed answer as no category', () => {
    expect(categoriesFromAnswer({ categories: [] }, categories)).toEqual([]);
    expect(categoriesFromAnswer({ categories: 'full-stack' }, categories)).toEqual([]);
    expect(categoriesFromAnswer(undefined, categories)).toEqual([]);
  });
  it('prices tokens at Haiku 5.5 rates, half for a batch', () => {
    const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 0 };
    expect(sortCost(usage, false)).toBeCloseTo(0.61);
    expect(sortCost(usage, true)).toBeCloseTo(0.305);
  });
});

describe('the senders', () => {
  it('direct: one call, and a failure becomes an outcome rather than a throw', async () => {
    const usage = { inputTokens: 10, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 };
    const ok: LlmProvider = { name: 'fake', messages: async () => ({ text: '', data: { categories: ['frontend'] }, stopReason: 'tool_use', usage, model: SORT_MODEL, endpoint: 'x' }) };
    const down: LlmProvider = { name: 'fake', messages: async () => Promise.reject(new Error('boom')) };
    const item = { id: 'c1', request: sortRequest(job, categories) };
    expect(await createDirectSort(ok).sort(item)).toEqual({ id: 'c1', ok: true, data: { categories: ['frontend'] }, usage });
    expect(await createDirectSort(down).sort(item)).toMatchObject({ id: 'c1', ok: false });
  });

  it('batch: submits one request per job, keyed by its id, and reads every result type', async () => {
    let sent: { custom_id: string; params: { model: string } }[] = [];
    const message = (slugs: string[]) => ({
      id: 'm', type: 'message', role: 'assistant', model: SORT_MODEL, stop_reason: 'tool_use', stop_sequence: null,
      content: [{ type: 'tool_use', id: 't', name: 'file_job', input: { categories: slugs } }],
      usage: { input_tokens: 40, output_tokens: 5, cache_read_input_tokens: 900, cache_creation_input_tokens: 0 },
    });
    const client = {
      messages: {
        batches: {
          create: async (body: { requests: typeof sent }) => ((sent = body.requests), { id: 'msgbatch_1' }),
          retrieve: async () => ({ processing_status: 'ended' }),
          results: async () =>
            (async function* () {
              yield { custom_id: 'a', result: { type: 'succeeded', message: message(['full-stack']) } };
              yield { custom_id: 'b', result: { type: 'errored', error: {} } };
              yield { custom_id: 'c', result: { type: 'expired' } };
            })(),
        },
      },
    };
    const api = createAnthropicBatchApi('sk-test-key', client as never);
    const request = sortRequest(job, categories);
    expect(await api.submit([{ id: 'a', request }, { id: 'b', request }])).toBe('msgbatch_1');
    expect(sent.map((r) => [r.custom_id, r.params.model])).toEqual([['a', SORT_MODEL], ['b', SORT_MODEL]]);
    expect(await api.status('msgbatch_1')).toBe('ended');
    const results = await api.results('msgbatch_1', new Map([['a', request], ['b', request], ['c', request]]));
    expect(results).toEqual([
      { id: 'a', ok: true, data: { categories: ['full-stack'] }, usage: { inputTokens: 40, outputTokens: 5, cacheReadTokens: 900, cacheWriteTokens: 0 } },
      { id: 'b', ok: false, error: 'errored' },
      { id: 'c', ok: false, error: 'expired' },
    ]);
  });
});
