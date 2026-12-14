import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { isAiCandidate } from '../../src/jobs/boards/aiSort';
import { matchCategories } from '../../src/jobs/boards/rules';
import { BROAD_CATEGORY, SEED_CATEGORIES } from '../../src/jobs/boards/seedCategories';
import { createBoardFetch, type BoardJob } from '../../src/jobs/boards/sources';
import { canonicalApplyUrl } from '../../src/jobs/ids';
import { COMPANIES, type Company } from './companies';

type JobType = 'full_stack' | 'java_full_stack' | 'frontend';
const SLUG_TYPE: Record<string, JobType> = { 'full-stack': 'full_stack', 'java-full-stack': 'java_full_stack', frontend: 'frontend' };
// The system files a Java full stack job under both; this report counts it once, as the more specific.
const ORDER: readonly JobType[] = ['java_full_stack', 'frontend', 'full_stack'];
function classifyJob(job: BoardJob): { type: JobType | null; reason: string } {
  const types = matchCategories(job, SEED_CATEGORIES).flatMap((slug) => SLUG_TYPE[slug] ?? []);
  const type = ORDER.find((t) => types.includes(t)) ?? null;
  return { type, reason: type ? `matched ${types.join(', ')}` : 'no category' };
}
// The test script runs outside the server, so it uses the global fetch rather than the egress guard.
const fetchBoard = createBoardFetch({ fetchImpl: fetch });

/**
 * `pnpm eval:boards`: the board fetch test (D-12 input). Fetches 50 public company boards
 * (Greenhouse, Lever, Ashby), sorts every job by type and writes a report to `evals/boards/out/`
 * (gitignored: the job texts are the employers').
 */

const TYPES: readonly JobType[] = ['full_stack', 'java_full_stack', 'frontend'];
const FULL_DESCRIPTION_CHARS = 500;
const CONCURRENCY = 4;
const SAMPLE = 15;
const out = join(import.meta.dirname, 'out');

interface BoardResult {
  company: Company;
  jobs: BoardJob[];
  error?: string;
  ms: number;
}

async function fetchAll(): Promise<BoardResult[]> {
  const results: BoardResult[] = [];
  let next = 0;
  async function worker() {
    while (next < COMPANIES.length) {
      const company = COMPANIES[next++]!;
      const started = Date.now();
      try {
        const jobs = await fetchBoard(company);
        results.push({ company, jobs, ms: Date.now() - started });
        console.log(`  ${company.source}:${company.token} ${jobs.length}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({
          company,
          jobs: [],
          error: message,
          ms: Date.now() - started,
        });
        console.log(`  ${company.source}:${company.token} FAILED ${message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return results;
}

async function main() {
  console.log(`Fetching ${COMPANIES.length} boards…`);
  const started = Date.now();
  const boards = await fetchAll();

  const seen = new Set<string>();
  const sorted: (BoardJob & { type: JobType | null; reason: string })[] = [];
  let duplicates = 0;
  for (const board of boards) {
    for (const job of board.jobs) {
      const key = job.applyUrl ? canonicalApplyUrl(job.applyUrl) : `${job.source}:${job.company}:${job.id}`;
      if (seen.has(key)) {
        duplicates += 1;
        continue;
      }
      seen.add(key);
      const verdict = classifyJob(job);
      sorted.push({ ...job, type: verdict.type, reason: verdict.reason });
    }
  }

  const count = (pred: (j: (typeof sorted)[number]) => boolean) => sorted.filter(pred).length;
  const byType = Object.fromEntries(TYPES.map((t) => [t, count((j) => j.type === t)])) as Record<JobType, number>;
  // Generic engineering titles no rule could sort: what the AI sort would read (toreview §289).
  // The AI sort's input, as the fetch run picks it: a generic title in no category, or only the broad one.
  const slugsOf = new Map(sorted.map((j) => [j, matchCategories(j, SEED_CATEGORIES)]));
  const toAi = (j: (typeof sorted)[number]) => isAiCandidate(j.title) && slugsOf.get(j)!.every((s) => s === BROAD_CATEGORY);
  const unsorted = sorted.filter(toAi);
  const otherEngineering = count((j) => j.type === null && /\b(engineer|developer)\b/i.test(j.title));
  const notEngineering = count((j) => j.type === null) - otherEngineering;
  const fullDescriptions = count((j) => j.description.length >= FULL_DESCRIPTION_CHARS);

  const perCompany = boards
    .map((b) => {
      const mine = sorted.filter((j) => j.source === b.company.source && j.company === b.company.token);
      return {
        board: `${b.company.source}:${b.company.token}`,
        jobs: b.jobs.length,
        ...Object.fromEntries(TYPES.map((t) => [t, mine.filter((j) => j.type === t).length])),
        generic: mine.filter(toAi).length,
        ...(b.error ? { error: b.error } : {}),
        ms: b.ms,
      } as { board: string; jobs: number; generic: number; error?: string; ms: number } & Record<JobType, number>;
    })
    .sort((a, b) => TYPES.reduce((s, t) => s + b[t], 0) - TYPES.reduce((s, t) => s + a[t], 0));

  const perSource = Object.fromEntries(
    (['greenhouse', 'lever', 'ashby'] as const).map((s) => [
      s,
      {
        boards: boards.filter((b) => b.company.source === s).length,
        jobs: sorted.filter((j) => j.source === s).length,
        ...Object.fromEntries(TYPES.map((t) => [t, sorted.filter((j) => j.source === s && j.type === t).length])),
      },
    ]),
  );

  const samples = Object.fromEntries(
    TYPES.map((t) => [
      t,
      sorted
        .filter((j) => j.type === t)
        .slice(0, SAMPLE)
        .map((j) => ({ title: j.title, company: j.company, reason: j.reason })),
    ]),
  );

  const report = {
    ranAt: new Date().toISOString(),
    seconds: Math.round((Date.now() - started) / 100) / 10,
    boards: boards.length,
    failedBoards: boards
      .filter((b) => b.error)
      .map((b) => ({
        board: `${b.company.source}:${b.company.token}`,
        error: b.error,
      })),
    emptyBoards: boards.filter((b) => !b.error && b.jobs.length === 0).map((b) => `${b.company.source}:${b.company.token}`),
    totalJobs: sorted.length,
    duplicates,
    fullDescriptionShare: sorted.length ? Math.round((fullDescriptions / sorted.length) * 1000) / 10 : 0,
    byType,
    genericUnsorted: unsorted.length,
    otherEngineering,
    notEngineering,
    perSource,
    perCompany,
    samples,
  };

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(
    join(out, 'jobs.jsonl'),
    sorted
      .filter((j) => j.type)
      .map((j) => JSON.stringify(j))
      .join('\n') + '\n',
  );
  writeFileSync(
    join(out, 'unsorted.jsonl'),
    unsorted
      .map((j) => JSON.stringify({ company: j.company, source: j.source, title: j.title, department: j.department ?? null, applyUrl: j.applyUrl, description: j.description.slice(0, 3_000) }))
      .join('\n') + '\n',
  );
  writeFileSync(join(out, 'report.md'), markdown(report));

  // Every seed category: how many jobs it takes (a job can be in several) and titles to check by eye.
  const byCategory = SEED_CATEGORIES.map((c) => {
    const mine = sorted.filter((j) => slugsOf.get(j)!.includes(c.slug));
    const step = Math.max(1, Math.floor(mine.length / 12));
    return { ...c, count: mine.length, companies: new Set(mine.map((j) => j.company)).size, samples: mine.filter((_, i) => i % step === 0).slice(0, 12).map((j) => `${j.title} — ${j.company}`) };
  });
  const inAny = sorted.filter((j) => slugsOf.get(j)!.length > 0).length;
  writeFileSync(
    join(out, 'categories.md'),
    [`# Seed categories over ${sorted.length} jobs (${inAny} in at least one)`, '', ...byCategory.flatMap((c) => [`## ${c.label} (\`${c.slug}\`): ${c.count} jobs, ${c.companies} companies`, '', ...c.samples.map((t) => `- ${t}`), ''])].join('\n'),
  );

  console.log(`\n${report.totalJobs} jobs from ${boards.length} boards in ${report.seconds}s (${report.failedBoards.length} failed)`);
  console.log(`full stack ${byType.full_stack} · java full stack ${byType.java_full_stack} · frontend ${byType.frontend}`);
  for (const c of byCategory) console.log(`  ${c.label.padEnd(32)} ${String(c.count).padStart(5)} jobs · ${c.companies} companies`);
  console.log(`in at least one category: ${inAny} · samples: ${join(out, 'categories.md')}`);
  console.log(`generic titles for the AI sort (no category, or only the broad one): ${unsorted.length} · ${join(out, 'unsorted.jsonl')}`);
  console.log(`full descriptions: ${report.fullDescriptionShare}% · report: ${join(out, 'report.md')}`);
}

function markdown(r: {
  ranAt: string;
  seconds: number;
  boards: number;
  totalJobs: number;
  duplicates: number;
  fullDescriptionShare: number;
  byType: Record<JobType, number>;
  genericUnsorted: number;
  otherEngineering: number;
  notEngineering: number;
  failedBoards: { board: string; error?: string }[];
  emptyBoards: string[];
  perSource: Record<string, Record<string, number>>;
  perCompany: ({ board: string; jobs: number; generic: number; error?: string } & Record<JobType, number>)[];
  samples: Record<string, { title: string; company: string; reason: string }[]>;
}): string {
  const lines = [
    '# Board fetch test',
    '',
    `Ran ${r.ranAt} in ${r.seconds}s. ${r.boards} boards, ${r.totalJobs} jobs after ${r.duplicates} duplicates, ${r.fullDescriptionShare}% with a full description (≥ ${FULL_DESCRIPTION_CHARS} chars).`,
    '',
    '| Type | Jobs |',
    '|---|---|',
    `| Full stack | ${r.byType.full_stack} |`,
    `| Java full stack | ${r.byType.java_full_stack} |`,
    `| Frontend | ${r.byType.frontend} |`,
    `| Other engineering | ${r.otherEngineering} |`,
    `| …of which a generic title (AI sort input) | ${r.genericUnsorted} |`,
    `| Not engineering | ${r.notEngineering} |`,
    '',
    `Failed boards: ${r.failedBoards.length ? r.failedBoards.map((f) => `${f.board} (${f.error})`).join(', ') : 'none'}.`,
    `Empty boards: ${r.emptyBoards.length ? r.emptyBoards.join(', ') : 'none'}.`,
    '',
    '## By source',
    '',
    '| Source | Boards | Jobs | Full stack | Java FS | Frontend |',
    '|---|---|---|---|---|---|',
    ...Object.entries(r.perSource).map(([s, v]) => `| ${s} | ${v.boards} | ${v.jobs} | ${v.full_stack} | ${v.java_full_stack} | ${v.frontend} |`),
    '',
    '## By company (most matches first)',
    '',
    '| Board | Jobs | Full stack | Java FS | Frontend | Generic |',
    '|---|---|---|---|---|---|',
    ...r.perCompany.map((c) => `| ${c.board}${c.error ? ' (failed)' : ''} | ${c.jobs} | ${c.full_stack} | ${c.java_full_stack} | ${c.frontend} | ${c.generic} |`),
    '',
    '## Sample titles (check the sorting by eye)',
  ];
  for (const [type, list] of Object.entries(r.samples)) {
    lines.push('', `### ${type}`, '');
    if (!list.length) lines.push('- none');
    for (const s of list) lines.push(`- ${s.title} — ${s.company} (${s.reason})`);
  }
  return `${lines.join('\n')}\n`;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
