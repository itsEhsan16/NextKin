/**
 * L14 (AUDIT-2026-12-31): signing out with no connection. This runs Clerk's own client, not a
 * stand-in, against a small copy of its API that, like the real one in single-session mode, turns
 * a sign-in away while the phone's client still holds a session.
 */

const mockKeychain = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: async (key: string) => mockKeychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockKeychain.set(key, value),
  deleteItemAsync: async (key: string) => void mockKeychain.delete(key),
}));

process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY = 'pk_test_Y2xlcmsudGVzdCQ=';
// A phone has none; Node's would keep Jest from finishing.
delete (globalThis as { BroadcastChannel?: unknown }).BroadcastChannel;
// Required, not imported: the key has to be in the environment first.
const { clearLeftoverSession, clerk, clerkTokens } =
  require('@/data/clerkSession') as typeof import('@/data/clerkSession');

const CLIENT_KEY = '__clerk_client_jwt';
const now = Date.now();

const session = {
  object: 'session',
  id: 'sess_1',
  status: 'active',
  expire_at: now + 1e9,
  abandon_at: now + 1e9,
  last_active_at: now,
  created_at: now,
  updated_at: now,
  user: { object: 'user', id: 'user_1', email_addresses: [], created_at: now, updated_at: now },
  public_user_data: { user_id: 'user_1', identifier: 'a@b.test' },
};
const signIn = (status: string, createdSessionId: string | null) => ({
  object: 'sign_in',
  id: 'sia_1',
  status,
  identifier: 'a@b.test',
  supported_first_factors: [],
  created_session_id: createdSessionId,
});
const client = (sessions: unknown[]) => ({
  object: 'client',
  id: 'client_1',
  sessions,
  sign_in: null,
  sign_up: null,
  last_active_session_id: sessions.length ? 'sess_1' : null,
  created_at: now,
  updated_at: now,
});

/** Which client tokens Clerk's side still counts as signed in. */
const signedInClients = new Set<string>();
let online = true;

const api = jest.fn(async (input: unknown, init?: RequestInit) => {
  if (!online) throw new TypeError('Network request failed');
  const url = new URL(String(input));
  const token = new Headers(init?.headers).get('authorization') ?? '';
  const method = url.searchParams.get('_method') ?? init?.method ?? 'GET';
  const answer = (body: unknown, status = 200, jwt?: string) =>
    ({
      ok: status < 400,
      status,
      statusText: '',
      headers: new Headers(jwt ? { authorization: jwt } : {}),
      json: async () => body,
    }) as Response;
  if (url.pathname.endsWith('/environment'))
    return answer({
      auth_config: { object: 'auth_config', id: 'a', single_session_mode: true },
      user_settings: { attributes: {}, social: {}, sign_in: {}, sign_up: {} },
      display_config: { object: 'display_config', id: 'd' },
    });
  const signedIn = signedInClients.has(token);
  if (url.pathname.endsWith('/client/sessions') && method === 'DELETE') {
    signedInClients.delete(token);
    return answer({ response: client([]) });
  }
  if (url.pathname.endsWith('/client'))
    return answer({ response: client(signedIn ? [session] : []) });
  if (url.pathname.endsWith('/client/sign_ins')) {
    if (signedIn)
      return answer(
        { errors: [{ code: 'session_exists', long_message: 'You’re already signed in.' }] },
        400,
      );
    signedInClients.add('client-new');
    return answer(
      { response: signIn('complete', 'sess_1'), client: client([session]) },
      200,
      'client-new',
    );
  }
  throw new Error(`unexpected ${method} ${url.pathname}`);
});

const attempt = () =>
  clerk().client!.signIn.create({ identifier: 'a@b.test', password: 'secret-pass' });

describe('signing out offline, on Clerk', () => {
  beforeAll(async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    globalThis.fetch = api as unknown as typeof fetch;
    mockKeychain.set(CLIENT_KEY, 'client-old');
    signedInClients.add('client-old');
    const c = clerk();
    await c.load({ standardBrowser: false } as never);
    expect(c.status).toBe('ready');
  });

  afterAll(() => jest.restoreAllMocks());

  it('leaves nothing behind that turns the next sign-in away', async () => {
    expect(clerk().session?.id).toBe('sess_1');

    online = false;
    await clerkTokens(jest.fn()).set(null);
    online = true;

    expect(mockKeychain.has(CLIENT_KEY)).toBe(false);
    const next = await attempt();
    expect(next.status).toBe('complete');
    expect(mockKeychain.get(CLIENT_KEY)).toBe('client-new');
  }, 60000);

  it('ends a session an earlier sign-out left in the keychain before signing in', async () => {
    // An older build signed out offline: the phone is signed out, Clerk's client is not.
    expect(clerk().client?.signedInSessions).toHaveLength(1);
    await expect(attempt()).rejects.toThrow('already signed in');

    await clearLeftoverSession();
    expect((await attempt()).status).toBe('complete');
  }, 60000);

  it('keeps the phone’s client token on a sign-out Clerk heard, so it isn’t a new device', async () => {
    await clerkTokens(jest.fn()).set(null);
    expect(clerk().client?.signedInSessions).toHaveLength(0);
    expect(mockKeychain.get(CLIENT_KEY)).toBe('client-new');
  }, 60000);
});
