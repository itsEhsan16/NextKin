import { GMAIL_SCOPE } from '@nextkin/shared/mail';

const mockSecure = new Map<string, string>();
const mockPrompt = jest.fn();
const mockExchange = jest.fn();
const mockRefresh = jest.fn();
const mockRevoke = jest.fn(() => Promise.resolve(true));
const mockRequestConfigs: unknown[] = [];

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    executionEnvironment: 'standalone',
    expoConfig: { android: { package: 'com.nextkin.app' } },
  },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: (key: string) => Promise.resolve(mockSecure.get(key) ?? null),
  setItemAsync: (key: string, value: string) => Promise.resolve(void mockSecure.set(key, value)),
  deleteItemAsync: (key: string) => Promise.resolve(void mockSecure.delete(key)),
}));
jest.mock('expo-auth-session', () => {
  class TokenError extends Error {
    readonly params: { error: string };
    constructor(mockParams: { error: string }) {
      super(mockParams.error);
      this.params = mockParams;
    }
  }
  return {
    ResponseType: { Code: 'code' },
    TokenError,
    AuthRequest: class {
      codeVerifier = 'verifier-1';
      constructor(config: unknown) {
        mockRequestConfigs.push(config);
      }
      promptAsync = mockPrompt;
    },
    exchangeCodeAsync: (...args: unknown[]) => mockExchange(...args),
    refreshAsync: (...args: unknown[]) => mockRefresh(...args),
    revokeAsync: (...args: unknown[]) => mockRevoke(...(args as [])),
  };
});

process.env.EXPO_PUBLIC_GOOGLE_GMAIL_ANDROID_CLIENT_ID =
  'android-client.apps.googleusercontent.com';

// Android's client, whatever platform Jest pretends to be.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- must run before the module loads.
require('react-native').Platform.OS = 'android';
// Required after the env is set: the client id is read when the module loads.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded after the env above.
const auth = require('@/features/mail/googleAuth') as typeof import('@/features/mail/googleAuth');

const KEY = 'nextkin.gmail.user-1';

beforeEach(() => {
  mockSecure.clear();
  mockRequestConfigs.length = 0;
  jest.clearAllMocks();
  auth.forgetGmailToken();
});

describe('Gmail access on the phone', () => {
  it('asks with PKCE for read-only Gmail and keeps the refresh token only in the keychain', async () => {
    mockPrompt.mockResolvedValue({ type: 'success', params: { code: 'code-1' } });
    mockExchange.mockResolvedValue({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresIn: 3600,
      scope: GMAIL_SCOPE,
    });

    await expect(auth.connectGoogle('user-1')).resolves.toBe('access-1');

    expect(mockRequestConfigs[0]).toMatchObject({
      clientId: 'android-client.apps.googleusercontent.com',
      scopes: [GMAIL_SCOPE],
      usePKCE: true,
      redirectUri: 'com.nextkin.app:/oauthredirect',
    });
    expect(mockExchange.mock.calls[0]![0]).toMatchObject({
      code: 'code-1',
      extraParams: { code_verifier: 'verifier-1' },
    });
    expect(mockSecure.get(KEY)).toBe('refresh-1');
    // The token in memory serves the next call without asking Google again.
    await expect(auth.gmailAccessToken('user-1')).resolves.toBe('access-1');
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('withdraws a grant that left Gmail unticked', async () => {
    mockPrompt.mockResolvedValue({ type: 'success', params: { code: 'code-1' } });
    mockExchange.mockResolvedValue({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      scope: 'openid',
    });

    await expect(auth.connectGoogle('user-1')).rejects.toMatchObject({ reason: 'scope_denied' });
    expect(mockRevoke).toHaveBeenCalled();
    expect(mockSecure.has(KEY)).toBe(false);
  });

  it('treats closing Google’s page as a cancel', async () => {
    mockPrompt.mockResolvedValue({ type: 'dismiss' });
    await expect(auth.connectGoogle('user-1')).rejects.toMatchObject({ reason: 'cancelled' });
  });

  it('forgets a grant Google no longer honours', async () => {
    mockSecure.set(KEY, 'refresh-1');
    const { TokenError } = jest.requireMock('expo-auth-session') as {
      TokenError: new (params: { error: string }) => Error;
    };
    mockRefresh.mockRejectedValue(new TokenError({ error: 'invalid_grant' }));

    await expect(auth.gmailAccessToken('user-1')).rejects.toBeInstanceOf(auth.GmailGrantLost);
    expect(mockSecure.has(KEY)).toBe(false);
  });

  it('disconnecting revokes the grant and clears the keychain', async () => {
    mockSecure.set(KEY, 'refresh-1');
    await auth.disconnectGoogle('user-1');
    expect(mockRevoke.mock.calls[0]).toBeDefined();
    expect(mockSecure.has(KEY)).toBe(false);
  });
});
