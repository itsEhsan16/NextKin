import { GMAIL_SCOPE } from '@nextkin/shared/mail';

/**
 * Gmail access in the browser (owner, 2026-12-02; `toreview.md` §275). Google Identity Services'
 * token model: a short-lived access token straight to this page, no refresh token, nothing sent
 * to NextKin's servers. The token lives in this module's memory only; a reload forgets it.
 *
 * Google only opens its window from a click, so `requestGmailAccess` must be called inside one.
 * `prepareGoogleIdentity` loads the script ahead of time so the click can call straight through.
 */

export const GMAIL_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_GMAIL_CLIENT_ID ?? '';

export const gmailConfigured = (): boolean => GMAIL_CLIENT_ID !== '';

const GIS_SRC = 'https://accounts.google.com/gsi/client';

type TokenResponse = {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
};
type TokenClient = {
  callback: (response: TokenResponse) => void;
  error_callback?: (error: { type?: string }) => void;
  requestAccessToken: (options?: { prompt?: string }) => void;
};
type GoogleOAuth2 = {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: { type?: string }) => void;
  }) => TokenClient;
  revoke: (token: string, done?: () => void) => void;
};
declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth2 } };
  }
}

/** Why access failed, in words the screen can choose between. */
export type GmailAccessError = 'not_configured' | 'cancelled' | 'scope_denied' | 'failed';

export class GmailAccessFailure extends Error {
  constructor(readonly reason: GmailAccessError) {
    super(`Gmail access ${reason}`);
  }
}

let loading: Promise<GoogleOAuth2> | undefined;
let client: TokenClient | undefined;
let current: { token: string; expiresAt: number } | undefined;

/** Loads Google's script once. Resolves with its OAuth API. */
export function prepareGoogleIdentity(): Promise<GoogleOAuth2> {
  const ready = window.google?.accounts?.oauth2;
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<GoogleOAuth2>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => {
      const api = window.google?.accounts?.oauth2;
      if (api) resolve(api);
      else reject(new GmailAccessFailure('failed'));
    };
    script.onerror = () => {
      loading = undefined;
      reject(new GmailAccessFailure('failed'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** A token still good for at least a minute, if this page has one. */
export function currentGmailToken(now = Date.now()): string | undefined {
  return current && current.expiresAt - 60_000 > now ? current.token : undefined;
}

function tokenClient(api: GoogleOAuth2): TokenClient {
  client ??= api.initTokenClient({
    client_id: GMAIL_CLIENT_ID,
    scope: GMAIL_SCOPE,
    callback: () => undefined,
  });
  return client;
}

/**
 * Asks Google for read-only Gmail access. `consent` shows the full consent screen (connecting);
 * otherwise Google reuses the grant and only shows an account picker if it must.
 */
export async function requestGmailAccess({ consent }: { consent: boolean }): Promise<string> {
  if (!gmailConfigured()) throw new GmailAccessFailure('not_configured');
  const api = window.google?.accounts?.oauth2 ?? (await prepareGoogleIdentity());
  const tokens = tokenClient(api);
  return new Promise<string>((resolve, reject) => {
    tokens.callback = (response) => {
      if (response.error || !response.access_token) {
        reject(new GmailAccessFailure(response.error === 'access_denied' ? 'cancelled' : 'failed'));
        return;
      }
      // Google's consent lets a person untick the Gmail box and still say yes.
      if (!response.scope?.split(' ').includes(GMAIL_SCOPE)) {
        api.revoke(response.access_token);
        reject(new GmailAccessFailure('scope_denied'));
        return;
      }
      current = {
        token: response.access_token,
        expiresAt: Date.now() + Number(response.expires_in ?? 3600) * 1000,
      };
      resolve(response.access_token);
    };
    tokens.error_callback = (error) =>
      reject(new GmailAccessFailure(error.type === 'popup_closed' ? 'cancelled' : 'failed'));
    tokens.requestAccessToken({ prompt: consent ? 'consent' : '' });
  });
}

/** Forgets the token and, when there is one, tells Google to withdraw it. */
export function revokeGmailAccess(): void {
  const token = current?.token;
  current = undefined;
  if (token) window.google?.accounts?.oauth2?.revoke(token);
}

/** The page dropped its token (Gmail answered 401). */
export function forgetGmailToken(): void {
  current = undefined;
}
