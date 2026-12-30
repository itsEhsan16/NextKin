import { guardedFetch } from '../../net/egress';

/**
 * One company's whole public job board, converted to a small common shape (toreview §287, §288).
 * Greenhouse, Lever and Ashby publish these for careers pages; none can search, so the fetch run
 * takes every job and sorts them itself (rules.ts). Every request goes through the egress allowlist.
 */

export const BOARD_SOURCES = ['greenhouse', 'lever', 'ashby'] as const;
export type BoardSource = (typeof BOARD_SOURCES)[number];
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'internship' | 'freelance';

export interface BoardRef {
  source: BoardSource;
  /** The company's board name in the source's public API. */
  token: string;
}

export interface BoardJob {
  source: BoardSource;
  company: string;
  id: string;
  title: string;
  department?: string;
  location: string;
  remote?: boolean;
  employmentType?: EmploymentType;
  applyUrl: string;
  postedAt?: string;
  /** Plain text, tags stripped. */
  description: string;
}

/** The board is gone (404): the company left the source, or the name is wrong. */
export class BoardGoneError extends Error {
  constructor(readonly board: BoardRef) {
    super(`${board.source}:${board.token} not found`);
    this.name = 'BoardGoneError';
  }
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', bull: '•', middot: '·', trade: '™', reg: '®', copy: '©', euro: '€', pound: '£', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', auml: 'ä', ouml: 'ö', uuml: 'ü', szlig: 'ß',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** HTML (possibly entity-escaped, as Greenhouse sends it) to plain text. */
export function htmlToText(html: string): string {
  const text = decodeEntities(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    // A list item keeps a bullet, so listing.ts can tell an item from a heading.
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/(p|div|li|h[1-6]|br|ul|ol)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(text)
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

type Json = Record<string, unknown>;
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const arr = (v: unknown): Json[] => (Array.isArray(v) ? (v as Json[]) : []);
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {});

/** The kind of work from a source's own field, else from the title. */
export function employmentOf(field: string | undefined, title: string): EmploymentType {
  const text = `${field ?? ''} ${title}`.toLowerCase();
  if (/\bintern(ship)?\b|\bco-?op\b/.test(text)) return 'internship';
  if (/\b(contract|contractor|temporary|temp)\b/.test(text)) return 'contract';
  if (/\bfreelance\b/.test(text)) return 'freelance';
  if (/\bpart[\s_-]?time\b/.test(text)) return 'part_time';
  return 'full_time';
}

export function fromGreenhouse(token: string, body: unknown): BoardJob[] {
  return arr(obj(body).jobs).map((j) => {
    const title = str(j.title) ?? '';
    return {
      source: 'greenhouse',
      company: token,
      id: String(j.id),
      title,
      department: str(obj(arr(j.departments)[0]).name),
      location: str(obj(j.location).name) ?? '',
      employmentType: employmentOf(undefined, title),
      applyUrl: str(j.absolute_url) ?? '',
      postedAt: str(j.first_published) ?? str(j.updated_at),
      description: htmlToText(str(j.content) ?? ''),
    };
  });
}

export function fromLever(token: string, body: unknown): BoardJob[] {
  return arr(body).map((j) => {
    const categories = obj(j.categories);
    const title = str(j.text) ?? '';
    const lists = arr(j.lists).map((l) => `${str(l.text) ?? ''}\n${htmlToText(str(l.content) ?? '')}`);
    const workplace = str(j.workplaceType);
    return {
      source: 'lever',
      company: token,
      id: String(j.id),
      title,
      department: str(categories.team) ?? str(categories.department),
      location: str(categories.location) ?? '',
      ...(workplace && workplace !== 'unspecified' && workplace !== 'hybrid' ? { remote: workplace === 'remote' } : {}),
      employmentType: employmentOf(str(categories.commitment), title),
      applyUrl: str(j.hostedUrl) ?? '',
      ...(typeof j.createdAt === 'number' ? { postedAt: new Date(j.createdAt).toISOString() } : {}),
      description: [str(j.descriptionPlain), ...lists, str(j.additionalPlain)].filter(Boolean).join('\n').trim(),
    };
  });
}

export function fromAshby(token: string, body: unknown): BoardJob[] {
  return arr(obj(body).jobs).map((j) => {
    const title = str(j.title) ?? '';
    // `isRemote: false` also covers hybrid; only "OnSite" says on site.
    const remote = j.isRemote === true ? true : str(j.workplaceType) === 'OnSite' ? false : undefined;
    return {
      source: 'ashby',
      company: token,
      id: String(j.id),
      title,
      department: str(j.department) ?? str(j.team),
      location: str(j.location) ?? '',
      ...(remote === undefined ? {} : { remote }),
      employmentType: employmentOf(str(j.employmentType)?.replace(/([a-z])([A-Z])/g, '$1 $2'), title),
      applyUrl: str(j.jobUrl) ?? str(j.applyUrl) ?? '',
      postedAt: str(j.publishedAt),
      description: str(j.descriptionPlain) ?? htmlToText(str(j.descriptionHtml) ?? ''),
    };
  });
}

export function boardUrl({ source, token }: BoardRef): string {
  const t = encodeURIComponent(token);
  if (source === 'greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${t}/jobs?content=true`;
  if (source === 'lever') return `https://api.lever.co/v0/postings/${t}?mode=json`;
  return `https://api.ashbyhq.com/posting-api/job-board/${t}`;
}

/**
 * The board a job link belongs to, when it is a Greenhouse, Lever or Ashby posting
 * (boards.greenhouse.io/acme/jobs/1, job-boards.greenhouse.io/acme/…, jobs.lever.co/acme/…,
 * jobs.ashbyhq.com/acme/…). Phase D offers that company to the fetch list.
 */
export function boardOfLink(raw: string): BoardRef | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const first = url.pathname.split('/').filter(Boolean)[0];
  if (!first || !/^[A-Za-z0-9._-]{1,120}$/.test(first)) return null;
  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io') {
    // An embedded board carries its name in ?for=acme instead.
    const embedded = url.searchParams.get('for');
    if (first === 'embed' && embedded && /^[A-Za-z0-9._-]{1,120}$/.test(embedded)) return { source: 'greenhouse', token: embedded };
    return first === 'embed' ? null : { source: 'greenhouse', token: first };
  }
  if (host === 'jobs.lever.co') return { source: 'lever', token: first };
  if (host === 'jobs.ashbyhq.com') return { source: 'ashby', token: first };
  return null;
}

const CONVERT = { greenhouse: fromGreenhouse, lever: fromLever, ashby: fromAshby } as const;

export type BoardFetch = (board: BoardRef) => Promise<BoardJob[]>;

/** One board, with a timeout and one retry. A 404 throws BoardGoneError at once. */
export function createBoardFetch(options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {}): BoardFetch {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const doFetch = options.fetchImpl ?? guardedFetch;
  return async (board) => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await doFetch(boardUrl(board), {
          headers: { 'User-Agent': 'NextKin-job-boards', Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.status === 404) throw new BoardGoneError(board);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return CONVERT[board.source](board.token, await res.json());
      } catch (error) {
        if (error instanceof BoardGoneError) throw error;
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  };
}
