import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createOpenRouter } from '../../src/ai/providers/openrouter';
import type { LlmUsage } from '../../src/ai/types';
import { loadConfig } from '../../src/config';
import { addUsage, categoriesFromAnswer, sortCost, sortRequest, ZERO_USAGE, type SortOutcome } from '../../src/jobs/boards/aiSort';
import { createDirectSort } from '../../src/jobs/boards/aiSortSenders';
import { egressHostsFor, setEgressAllowlist } from '../../src/net/egress';
import { SEED_CATEGORIES } from '../../src/jobs/boards/seedCategories';

/**
 * `pnpm eval:boards:ai` (toreview §289): the AI sort, live, on a sample of the generic-title jobs
 * `pnpm eval:boards` wrote to `out/unsorted.jsonl`. It runs through OpenRouter, one job at a time,
 * with the real prompt and settings (Haiku 5.5, effort low, thinking off, cached instructions), and
 * writes `out/ai-sort.md`: every title and the answer, to check by eye, and what it cost.
 */

const SAMPLE = Number(process.env.SAMPLE ?? 150);
const CONCURRENCY = 4;
const out = join(import.meta.dirname, 'out');

interface Unsorted {
  company: string;
  title: string;
  department: string | null;
  applyUrl: string;
  description: string;
}

/** Round robin over companies, so one big board doesn't fill the sample. */
function spread(jobs: Unsorted[], n: number): Unsorted[] {
  const byCompany = new Map<string, Unsorted[]>();
  for (const job of jobs) byCompany.set(job.company, [...(byCompany.get(job.company) ?? []), job]);
  const queues = [...byCompany.values()];
  const picked: Unsorted[] = [];
  for (let round = 0; picked.length < n && queues.some((q) => q.length > round); round += 1) {
    for (const q of queues) if (q[round] && picked.length < n) picked.push(q[round]!);
  }
  return picked;
}

async function main() {
  const config = loadConfig();
  if (!config.OPENROUTER_API_KEY) throw new Error('OPENROUTER_API_KEY is not set in .env.');
  setEgressAllowlist(egressHostsFor({ ...config, LLM_ROUTE: 'openrouter' }));
  const jobs = readFileSync(join(out, 'unsorted.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Unsorted);
  const sample = spread(jobs, SAMPLE);
  const categories = SEED_CATEGORIES.map(({ slug, label }) => ({ slug, label }));
  const sorter = createDirectSort(createOpenRouter(config.OPENROUTER_API_KEY));
  console.log(`Sorting ${sample.length} of ${jobs.length} generic-title jobs with Haiku 5.5 through OpenRouter…`);

  const results: { job: Unsorted; outcome: SortOutcome }[] = [];
  const sortOne = async (job: Unsorted, i: number) => {
    const outcome = await sorter.sort({ id: String(i), request: sortRequest(job, categories) });
    results.push({ job, outcome });
    if (!outcome.ok && /credentials|refused/i.test(outcome.error)) throw new Error(`OpenRouter refused the request: ${outcome.error}`);
  };
  const started = Date.now();
  // One first, so the cached instructions exist before the rest read them.
  await sortOne(sample[0]!, 0);
  let next = 1;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < sample.length) {
        const i = next++;
        await sortOne(sample[i]!, i);
      }
    }),
  );

  let usage: LlmUsage = ZERO_USAGE;
  const counts: Record<string, number> = { none: 0, failed: 0 };
  const rows = results.map(({ job, outcome }) => {
    if (!outcome.ok) {
      counts.failed! += 1;
      return { job, answer: `FAILED (${outcome.error})` };
    }
    usage = addUsage(usage, outcome.usage);
    const slugs = categoriesFromAnswer(outcome.data, categories);
    if (!slugs.length) counts.none! += 1;
    for (const s of slugs) counts[s] = (counts[s] ?? 0) + 1;
    return { job, answer: slugs.join(', ') || '—' };
  });
  const answered = results.filter((r) => r.outcome.ok).length;
  const cost = sortCost(usage, false);
  const per10k = answered ? (sortCost(usage, true) / answered) * 10_000 : 0;
  const cachedShare = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens ? usage.cacheReadTokens / (usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens) : 0;

  const lines = [
    '# AI sort test',
    '',
    `Ran ${new Date().toISOString()} in ${Math.round((Date.now() - started) / 1000)} s. ${results.length} of ${jobs.length} generic-title jobs, Haiku 5.5 through OpenRouter, effort low, thinking off.`,
    '',
    '| Answer | Jobs |',
    '|---|---|',
    ...Object.entries(counts).map(([k, v]) => `| ${k} | ${v} |`),
    '',
    '## Tokens and cost',
    '',
    `- Input ${usage.inputTokens}, output ${usage.outputTokens}, cache reads ${usage.cacheReadTokens}, cache writes ${usage.cacheWriteTokens} (${Math.round(cachedShare * 100)}% of input read from the cache).`,
    `- This run at list prices: $${cost.toFixed(4)} (${answered ? `$${(cost / answered).toFixed(6)} a job` : 'no answers'}).`,
    `- The same jobs as one batch (half price): $${(cost / 2).toFixed(4)}; 10,000 jobs: about $${per10k.toFixed(2)}.`,
    '- OpenRouter prices may differ from Anthropic list prices; these figures use the list prices.',
    '',
    '## Every answer (check by eye)',
    '',
    '| Company | Title | Answer |',
    '|---|---|---|',
    ...rows.map(({ job, answer }) => `| ${job.company} | ${job.title.replace(/\|/g, '/')} | ${answer} |`),
  ];
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'ai-sort.md'), `${lines.join('\n')}\n`);
  console.log(Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(' · '));
  console.log(`tokens: in ${usage.inputTokens}, out ${usage.outputTokens}, cache read ${usage.cacheReadTokens}, cache write ${usage.cacheWriteTokens}`);
  console.log(`cost $${cost.toFixed(4)} · as a batch per 10,000 jobs ≈ $${per10k.toFixed(2)} · report: ${join(out, 'ai-sort.md')}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
