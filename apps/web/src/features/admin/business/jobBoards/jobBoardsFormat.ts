import type {
  AdminBoardAiSort,
  AdminBoardCompany,
  AdminBoardMatching,
  BoardFetchStatus,
} from '@nextkin/shared/models';

import type { AdminBadgeTone } from '../../ui/AdminBadge';

/** A board's last fetch as a badge: the tone and the word. */
export const FETCH_STATUS: Record<
  BoardFetchStatus | 'waiting',
  { tone: AdminBadgeTone; label: string }
> = {
  ok: { tone: 'success', label: 'Fetched' },
  empty: { tone: 'neutral', label: 'No jobs' },
  failed: { tone: 'warning', label: 'Failing' },
  gone: { tone: 'danger', label: 'Gone' },
  waiting: { tone: 'info', label: 'Waiting' },
};

export const statusOf = (company: AdminBoardCompany) =>
  FETCH_STATUS[company.lastStatus ?? 'waiting'];

export const ORIGIN_LABEL: Record<AdminBoardCompany['origin'] | 'auto', string> = {
  seed: 'Starter list',
  staff: 'Added by staff',
  link: 'From a job link',
  auto: 'From users’ roles',
};

/** "3 h ago", "in 40 min", "just now": a fetch time against now. */
export function relativeTime(iso: string, now = Date.now()): string {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60_000);
  const size = Math.abs(minutes);
  if (size < 1) return 'just now';
  const text =
    size < 60
      ? `${size} min`
      : size < 48 * 60
        ? `${Math.round(size / 60)} h`
        : `${Math.round(size / 1440)} d`;
  return minutes < 0 ? `${text} ago` : `in ${text}`;
}

/** The board's own page, so staff can check what the fetch read. */
export function boardPageUrl(company: Pick<AdminBoardCompany, 'source' | 'token'>): string {
  const token = encodeURIComponent(company.token);
  if (company.source === 'greenhouse') return `https://job-boards.greenhouse.io/${token}`;
  if (company.source === 'lever') return `https://jobs.lever.co/${token}`;
  return `https://jobs.ashbyhq.com/${token}`;
}

/** Dollars to the cent, or "under $0.01", for the AI sort's month. */
export function formatUsd(amount: number): string {
  if (amount > 0 && amount < 0.01) return 'under $0.01';
  return `$${amount.toFixed(2)}`;
}

/** The AI sort card's line: what waits, what fit nothing, and the month's cost or that it never ran. */
export function aiSortCaption(ai: AdminBoardAiSort): string {
  const waiting = `${ai.waiting.toLocaleString('en-US')} waiting`;
  if (!ai.lastRun) return `filed by AI · ${waiting} · no run yet`;
  return `filed by AI · ${waiting}, ${ai.none.toLocaleString('en-US')} fit none · ${formatUsd(ai.month.costUsd)} in 30 days`;
}

/** The matching card's line: how many matches are stored, who waits, or that it never ran. */
export function matchingCaption(m: AdminBoardMatching): string {
  if (!m.lastMatchedAt) return 'users with matches · no run yet';
  const due = m.usersDue > 0 ? `, ${m.usersDue.toLocaleString('en-US')} waiting` : '';
  return `users with matches · ${m.matches.toLocaleString('en-US')} stored${due}`;
}
