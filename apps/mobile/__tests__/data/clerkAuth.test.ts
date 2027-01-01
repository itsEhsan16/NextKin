import { act, renderHook } from '@testing-library/react-native';

import { ApiError } from '@nextkin/shared/repos';

/**
 * Mobile sign-in through Clerk (toreview §173): what a Clerk refusal says on the designed screens,
 * and when the token store's refresh signs the phone out (only a refusal) or keeps it (an outage).
 */

const mockSession = { getToken: jest.fn<Promise<string | null>, [unknown?]>() };
const mockClerk = {
  loaded: true,
  status: 'ready',
  session: mockSession as typeof mockSession | null,
  signOut: jest.fn(() => Promise.resolve()),
  on: jest.fn(),
  off: jest.fn(),
};

const mockSSOFlow = jest.fn();
jest.mock('@clerk/expo', () => ({
  getClerkInstance: () => mockClerk,
  useSignIn: jest.fn(),
  useSignUp: jest.fn(),
  useSSO: () => ({ startSSOFlow: mockSSOFlow }),
}));
const mockExchange = jest.fn();
jest.mock('@/data/dataSource', () => ({
  auth: { clerkExchange: (token: string) => mockExchange(token) },
}));
const mockGetToken = jest.fn();
jest.mock('@clerk/expo/token-cache', () => ({
  tokenCache: { getToken: (key: string) => mockGetToken(key) },
}));
const mockAppleFlow = jest.fn();
jest.mock('@clerk/expo/apple', () => ({
  useSignInWithApple: () => ({ startAppleAuthenticationFlow: mockAppleFlow }),
}));

// eslint-disable-next-line import/first
import { clerkSignedOut, clerkTokens } from '@/data/clerkSession';
// eslint-disable-next-line import/first
import { fromClerk, useClerkAppleSignIn, useClerkGoogleSignIn } from '@/data/queries/useClerkAuth';
// eslint-disable-next-line import/first
import {
  confirmErrorMessage,
  signInErrorMessage,
  signUpErrorMessage,
} from '@/features/auth/authForms';

const apiError = (code: string, message = '') => ({ errors: [{ code, longMessage: message }] });

describe('Clerk refusals on the designed screens', () => {
  it('says a wrong password the way the server did', () => {
    expect(signInErrorMessage(fromClerk(apiError('form_password_incorrect')))).toBe(
      'That email and password don’t match.',
    );
    expect(signInErrorMessage(fromClerk(apiError('form_identifier_not_found')))).toBe(
      'That email and password don’t match.',
    );
  });

  it('asks for a better password, and a fresh code', () => {
    expect(signUpErrorMessage(fromClerk(apiError('form_password_pwned')))).toBe(
      'Choose a longer or less common password.',
    );
    expect(confirmErrorMessage(fromClerk(apiError('form_code_incorrect')))).toBe(
      'That code is wrong or has expired.',
    );
  });

  it('passes on what Clerk says when no designed message fits', () => {
    const said = signUpErrorMessage(fromClerk(apiError('form_identifier_exists')));
    expect(said).toBe('That email already has an account. Sign in instead.');
    expect(signInErrorMessage(fromClerk(apiError('something_new', 'Clerk explains it.')))).toBe(
      'Clerk explains it.',
    );
  });
});

describe('the token store on Clerk', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockClerk.session = mockSession;
    mockClerk.status = 'ready';
  });

  it('hands out Clerk’s token as the bearer, and nothing without a session', async () => {
    mockSession.getToken.mockResolvedValue('clerk-jwt');
    const store = clerkTokens(jest.fn());
    await expect(store.get()).resolves.toMatchObject({ accessToken: 'clerk-jwt' });
    mockClerk.session = null;
    await expect(store.get()).resolves.toBeNull();
  });

  it('reopens the server session on refresh', async () => {
    mockSession.getToken.mockResolvedValue('fresh');
    const exchange = jest.fn(() => Promise.resolve());
    await expect(clerkTokens(exchange).refresh!()).resolves.toBe('refreshed');
    expect(exchange).toHaveBeenCalledWith('fresh');
    expect(mockSession.getToken).toHaveBeenCalledWith({ skipCache: true });
  });

  it('signs out only when refused, never for an outage', async () => {
    mockSession.getToken.mockResolvedValue('fresh');
    const refused = clerkTokens(() => Promise.reject(new ApiError('UNAUTHENTICATED', 'no', 401)));
    await expect(refused.refresh!()).resolves.toBe('refused');
    const down = clerkTokens(() => Promise.reject(new ApiError('NETWORK', 'down', 0)));
    await expect(down.refresh!()).resolves.toBe('unreachable');
    mockSession.getToken.mockRejectedValue(new Error('offline'));
    await expect(clerkTokens(jest.fn()).refresh!()).resolves.toBe('unreachable');
    mockClerk.session = null;
    await expect(clerkTokens(jest.fn()).refresh!()).resolves.toBe('refused');
  });

  it('ends the Clerk session when the phone signs out', async () => {
    await clerkTokens(jest.fn()).set(null);
    expect(mockClerk.signOut).toHaveBeenCalled();
  });

  it('counts a launch as signed out only when Clerk loaded and has no session', async () => {
    mockClerk.session = null;
    await expect(clerkSignedOut()).resolves.toBe(true);
    mockClerk.status = 'degraded';
    await expect(clerkSignedOut()).resolves.toBe(false);
  });
});

describe('Google on Clerk', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockClerk.session = mockSession;
    mockClerk.status = 'ready';
    mockSession.getToken.mockResolvedValue('clerk-jwt');
    mockSSOFlow.mockResolvedValue({ createdSessionId: 'sess_1', setActive: jest.fn() });
  });

  it('signs in once our server accepts Clerk’s token', async () => {
    mockExchange.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useClerkGoogleSignIn());
    const onSuccess = jest.fn();
    await act(async () => result.current.mutate(undefined, { onSuccess }));
    expect(mockExchange).toHaveBeenCalledWith('clerk-jwt');
    expect(onSuccess).toHaveBeenCalledWith({ signedIn: true, newAccount: false });
  });

  it('ends a session an offline sign-out left behind before signing in (audit L14)', async () => {
    mockExchange.mockResolvedValue(undefined);
    const withClient = mockClerk as typeof mockClerk & { client?: unknown };
    withClient.client = { signedInSessions: [{ id: 'sess_old' }] };
    mockGetToken.mockResolvedValue('client-old');
    const { result } = await renderHook(() => useClerkGoogleSignIn());
    await act(async () => result.current.mutate(undefined));
    delete withClient.client;
    expect(mockClerk.signOut).toHaveBeenCalledTimes(1);
    expect(mockClerk.signOut.mock.invocationCallOrder[0]).toBeLessThan(
      mockSSOFlow.mock.invocationCallOrder[0]!,
    );
  });

  it('never blames the password when our server refuses the token (§313)', async () => {
    mockExchange.mockRejectedValue(new ApiError('UNAUTHENTICATED', 'Sign in to continue.', 401));
    const { result } = await renderHook(() => useClerkGoogleSignIn());
    const onError = jest.fn();
    await act(async () => result.current.mutate(undefined, { onError }));
    expect(signInErrorMessage(onError.mock.calls[0][0])).toBe(
      'NextKin couldn’t finish signing you in. Update the app, then try again.',
    );
    expect(mockClerk.signOut).toHaveBeenCalled();
  });
});

describe('Sign in with Apple on Clerk', () => {
  it('treats a closed Apple sheet as nothing happening, not an error', async () => {
    mockAppleFlow.mockResolvedValue({ createdSessionId: null });
    const { result } = await renderHook(() => useClerkAppleSignIn());
    const onSuccess = jest.fn();
    const onError = jest.fn();
    await act(async () => result.current.mutate(undefined, { onSuccess, onError }));
    expect(onSuccess).toHaveBeenCalledWith({ signedIn: false, newAccount: false });
    expect(onError).not.toHaveBeenCalled();
  });

  it('says what Clerk said when Apple is refused', async () => {
    mockAppleFlow.mockRejectedValue(apiError('something_new', 'Apple is not set up.'));
    const { result } = await renderHook(() => useClerkAppleSignIn());
    const onError = jest.fn();
    await act(async () => result.current.mutate(undefined, { onError }));
    expect(signInErrorMessage(onError.mock.calls[0][0])).toBe('Apple is not set up.');
  });
});
