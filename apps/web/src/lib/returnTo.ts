import type { Route } from 'next';

/**
 * The page a visitor asked for before signing in (audit H13, M7). The proxy and the 401 hook put it
 * on the sign-in address as `?next=`; the landing page's job link arrives as `?job=`. The auth
 * pages keep it for this tab, since Clerk's own steps (a code, Google, "create an account") drop the
 * query, and the session bridge or the end of onboarding goes there. Self-contained: the proxy
 * reads it too.
 */
const KEY = 'nextkin:return-to';
/** A page asked for longer ago than this is no longer what the visitor is after. */
const KEEP_MS = 60 * 60 * 1000;
const MAX_LENGTH = 2048;
const SIGN_IN = '/sign-in';

/** Never a target: signing in again, the staff portal (its own sign-in), or the API. */
const REFUSED = [SIGN_IN, '/sign-up', '/session', '/admin', '/api'];

/** `value` when it is a page of this app, else null: an address from outside never leads off-site. */
export function safeReturnTo(value: string | null | undefined): Route | null {
  if (!value || value.length > MAX_LENGTH || !value.startsWith('/')) return null;
  let url: URL;
  try {
    url = new URL(value, 'https://app.invalid');
  } catch {
    return null;
  }
  // `//evil.test` and `/\evil.test` parse to another host.
  if (url.host !== 'app.invalid' || url.protocol !== 'https:') return null;
  if (url.pathname.startsWith('//')) return null;
  if (REFUSED.some((page) => url.pathname === page || url.pathname.startsWith(`${page}/`)))
    return null;
  return `${url.pathname}${url.search}` as Route;
}

/** The sign-in address that comes back to `from`; plain for Home, where sign-in leads anyway. */
export function signInHref(from: string): string {
  const next = safeReturnTo(from);
  return !next || next === '/' ? SIGN_IN : `${SIGN_IN}?next=${encodeURIComponent(next)}`;
}

/** A job link typed on the landing page opens the job-first flow with the link in its box. */
const jobTarget = (link: string | null): Route | null =>
  link?.trim()
    ? safeReturnTo(`/create/build?link=${encodeURIComponent(link.trim().slice(0, 1000))}`)
    : null;

/** Keeps the page named in an auth page's query, for this tab. No query leaves what was kept. */
export function rememberReturnTo(search: string): void {
  const params = new URLSearchParams(search);
  const target = safeReturnTo(params.get('next')) ?? jobTarget(params.get('job'));
  if (!target) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ target, at: Date.now() }));
  } catch {
    // Storage is off: sign-in leads Home, as it did before.
  }
}

export function peekReturnTo(): Route | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as {
      target?: string;
      at?: number;
    } | null;
    return kept && Date.now() - (kept.at ?? 0) < KEEP_MS ? safeReturnTo(kept.target) : null;
  } catch {
    return null;
  }
}

/** Where to go now, once: the kept page, or null. */
export function takeReturnTo(): Route | null {
  const target = peekReturnTo();
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
  return target;
}
