import { GMAIL_SCOPE } from '@nextkin/shared/mail';
import * as AuthSession from 'expo-auth-session';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Gmail access on the phone (owner, 2026-12-02; `toreview.md` §275). Google's own consent page in
 * the system browser, the authorization-code flow with PKCE and an installed-app client (no client
 * secret). The refresh token goes to this phone's keychain and nowhere else; the access token lives
 * in memory for its hour. Nothing here talks to NextKin's servers.
 *
 * Needs a development or release build (the owner's 2026-10-31 exception): Google sends the person
 * back to the app's own scheme, which Expo Go cannot register.
 */

const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_GMAIL_IOS_CLIENT_ID ?? '';
const ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_GMAIL_ANDROID_CLIENT_ID ?? '';

export const GMAIL_CLIENT_ID =
  Platform.OS === 'ios' ? IOS_CLIENT_ID : Platform.OS === 'android' ? ANDROID_CLIENT_ID : '';

/** Google issued a client for this platform: the Gmail row and cards may show. */
export const gmailConfigured = (): boolean => GMAIL_CLIENT_ID !== '';

/** Expo Go can't receive Google's redirect, so connecting waits for a build. */
export const gmailNeedsBuild = (): boolean =>
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

const DISCOVERY: AuthSession.DiscoveryDocument = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
};

/**
 * Where Google sends the person back. An iOS client answers on its reversed id; an Android client
 * on the package name (its "custom URI scheme" setting must be on). `app.config.ts` registers both.
 */
function redirectUri(): string {
  if (Platform.OS === 'ios') {
    const id = GMAIL_CLIENT_ID.replace(/\.apps\.googleusercontent\.com$/, '');
    return `com.googleusercontent.apps.${id}:/oauthredirect`;
  }
  return `${Constants.expoConfig?.android?.package ?? 'com.nextkin.app'}:/oauthredirect`;
}

export type GmailAccessError =
  'not_configured' | 'needs_build' | 'cancelled' | 'scope_denied' | 'failed';

export class GmailAccessFailure extends Error {
  constructor(readonly reason: GmailAccessError) {
    super(`Gmail access ${reason}`);
  }
}

/** Google no longer honours the saved grant: the person must connect again. */
export class GmailGrantLost extends Error {
  constructor() {
    super('Gmail grant lost');
  }
}

/** One keychain entry per NextKin account. SecureStore keys allow letters, digits, `.-_`. */
const keyFor = (userId: string) => `nextkin.gmail.${userId.replace(/[^\w.-]/g, '_')}`;

let current: { userId: string; token: string; expiresAt: number } | undefined;

const remember = (userId: string, response: AuthSession.TokenResponse) => {
  current = {
    userId,
    token: response.accessToken,
    expiresAt: Date.now() + (response.expiresIn ?? 3600) * 1000,
  };
};

/**
 * Opens Google's consent page and keeps what comes back: the refresh token in the keychain, the
 * access token in memory. Resolves with the access token.
 */
export async function connectGoogle(userId: string): Promise<string> {
  if (!gmailConfigured()) throw new GmailAccessFailure('not_configured');
  if (gmailNeedsBuild()) throw new GmailAccessFailure('needs_build');
  const redirect = redirectUri();
  const request = new AuthSession.AuthRequest({
    clientId: GMAIL_CLIENT_ID,
    redirectUri: redirect,
    scopes: [GMAIL_SCOPE],
    responseType: AuthSession.ResponseType.Code,
    usePKCE: true,
    // A refresh token, every time: a reconnect after a disconnect needs a fresh one.
    extraParams: { access_type: 'offline', prompt: 'consent' },
  });
  const result = await request.promptAsync(DISCOVERY);
  if (result.type === 'cancel' || result.type === 'dismiss') {
    throw new GmailAccessFailure('cancelled');
  }
  if (result.type !== 'success' || !result.params.code) {
    const denied = result.type === 'error' && result.params.error === 'access_denied';
    throw new GmailAccessFailure(denied ? 'cancelled' : 'failed');
  }
  let tokens: AuthSession.TokenResponse;
  try {
    tokens = await AuthSession.exchangeCodeAsync(
      {
        clientId: GMAIL_CLIENT_ID,
        code: result.params.code,
        redirectUri: redirect,
        extraParams: { code_verifier: request.codeVerifier ?? '' },
      },
      DISCOVERY,
    );
  } catch {
    throw new GmailAccessFailure('failed');
  }
  // Google's consent lets a person untick the Gmail box and still say yes.
  if (!tokens.scope?.split(' ').includes(GMAIL_SCOPE)) {
    void withdraw(tokens.refreshToken ?? tokens.accessToken);
    throw new GmailAccessFailure('scope_denied');
  }
  if (tokens.refreshToken) {
    await SecureStore.setItemAsync(keyFor(userId), tokens.refreshToken).catch(() => undefined);
  }
  remember(userId, tokens);
  return tokens.accessToken;
}

/**
 * A good access token without asking the person: the one in memory, or a new one from the saved
 * refresh token. Throws `GmailGrantLost` when Google has withdrawn the grant (or none was saved).
 */
export async function gmailAccessToken(userId: string): Promise<string> {
  if (current?.userId === userId && current.expiresAt - 60_000 > Date.now()) return current.token;
  const refreshToken = await SecureStore.getItemAsync(keyFor(userId)).catch(() => null);
  if (!refreshToken) throw new GmailGrantLost();
  try {
    const tokens = await AuthSession.refreshAsync(
      { clientId: GMAIL_CLIENT_ID, refreshToken },
      DISCOVERY,
    );
    remember(userId, tokens);
    return tokens.accessToken;
  } catch (error) {
    // `invalid_grant`: revoked in the Google Account, or a Testing-mode grant past its 7 days.
    if (error instanceof AuthSession.TokenError && error.params.error === 'invalid_grant') {
      await SecureStore.deleteItemAsync(keyFor(userId)).catch(() => undefined);
      current = undefined;
      throw new GmailGrantLost();
    }
    throw error;
  }
}

/** The access token Gmail just refused (401): drop it so the next call refreshes. */
export function forgetGmailToken(): void {
  current = undefined;
}

const withdraw = (token: string) =>
  AuthSession.revokeAsync({ token, clientId: GMAIL_CLIENT_ID }, DISCOVERY).catch(() => false);

/** Tells Google to withdraw the grant and forgets every token this phone held for the account. */
export async function disconnectGoogle(userId: string): Promise<void> {
  const refreshToken = await SecureStore.getItemAsync(keyFor(userId)).catch(() => null);
  const token = refreshToken ?? (current?.userId === userId ? current.token : undefined);
  current = undefined;
  await SecureStore.deleteItemAsync(keyFor(userId)).catch(() => undefined);
  if (token) await withdraw(token);
}
