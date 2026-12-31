import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import { createElement, type PropsWithChildren } from 'react';

/**
 * Changing the email and the password through Clerk (toreview §322): the code to the new address,
 * the check that it's still them, and our server reading the result.
 */
const reverify = { errors: [{ code: 'session_reverification_required' }] };
const mockOld = { id: 'old', emailAddress: 'old@example.com', destroy: jest.fn(async () => {}) };
const mockNew = {
  id: 'new',
  emailAddress: 'new@example.com',
  prepareVerification: jest.fn(async () => {}),
  attemptVerification: jest.fn(async (): Promise<{ id: string; emailAddress: string }> => ({
    id: 'new',
    emailAddress: 'new@example.com',
  })),
};
const mockUser = {
  twoFactorEnabled: false,
  passwordEnabled: true,
  primaryEmailAddress: mockOld,
  emailAddresses: [mockOld] as unknown[],
  createEmailAddress: jest.fn(async (_: unknown) => mockNew),
  update: jest.fn(async (_: unknown) => {}),
  updatePassword: jest.fn(async (_: unknown) => {}),
};
const mockSession = {
  startVerification: jest.fn(async (_: unknown) => ({
    supportedFirstFactors: [
      { strategy: 'email_code', emailAddressId: 'old', safeIdentifier: 'o**@example.com' },
    ],
  })),
  prepareFirstFactorVerification: jest.fn(async (_: unknown) => ({})),
  attemptFirstFactorVerification: jest.fn(async (_: unknown) => ({ status: 'complete' })),
};
const mockSync = jest.fn(async () => ({}));
jest.mock('@clerk/expo', () => ({
  getClerkInstance: () => ({ user: mockUser, session: mockSession }),
}));
jest.mock('@clerk/expo/token-cache', () => ({ tokenCache: {} }));
jest.mock('@clerk/expo/apple', () => ({ useSignInWithApple: jest.fn() }));
jest.mock('@/data/dataSource', () => ({
  USES_CLERK: true,
  auth: { clerkSync: () => mockSync() },
}));

// eslint-disable-next-line import/first
import { useChangeSignInEmail } from '@/data/queries/useChangeEmail';
// eslint-disable-next-line import/first
import { useChangeSignInPassword } from '@/data/queries/useChangePassword';

const client = new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } });
const wrapper = ({ children }: PropsWithChildren) =>
  createElement(QueryClientProvider, { client }, children);

type Change = ReturnType<typeof useChangeSignInEmail>['start'];
const run = async (action: Change, input: string) => {
  let result: unknown;
  await act(async () => {
    result = await new Promise((resolve) =>
      action.mutate(input, { onSuccess: resolve, onError: (error) => resolve({ error }) }),
    );
  });
  return result;
};

describe('the account on Clerk', () => {
  afterAll(() => client.clear());
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser.twoFactorEnabled = false;
  });

  it('sends a code to the new address, then makes it the sign-in address', async () => {
    const { result } = await renderHook(() => useChangeSignInEmail(), { wrapper });
    await expect(run(result.current.start, 'new@example.com')).resolves.toEqual({
      done: false,
      codeSentTo: 'new@example.com',
      check: 'address',
    });
    await expect(run(result.current.confirm, '123456')).resolves.toEqual({
      done: true,
      email: 'new@example.com',
    });
    expect(mockUser.update).toHaveBeenCalledWith({ primaryEmailAddressId: 'new' });
    expect(mockOld.destroy).toHaveBeenCalled();
    expect(mockSync).toHaveBeenCalled();
  });

  it('checks the current address first when Clerk asks', async () => {
    mockUser.createEmailAddress.mockRejectedValueOnce(reverify);
    const { result } = await renderHook(() => useChangeSignInEmail(), { wrapper });
    await expect(run(result.current.start, 'new@example.com')).resolves.toMatchObject({
      codeSentTo: 'old@example.com',
      check: 'identity',
    });
    await expect(run(result.current.confirm, '111111')).resolves.toMatchObject({
      codeSentTo: 'new@example.com',
      check: 'address',
    });
    expect(mockUser.update).not.toHaveBeenCalled();
    await expect(run(result.current.confirm, '222222')).resolves.toMatchObject({ done: true });
  });

  it('sends an account with two-factor to the website, and keeps a wrong code where it was', async () => {
    mockUser.twoFactorEnabled = true;
    mockUser.createEmailAddress.mockRejectedValueOnce(reverify);
    const { result } = await renderHook(() => useChangeSignInEmail(), { wrapper });
    await expect(run(result.current.start, 'new@example.com')).resolves.toMatchObject({
      error: { code: 'CLERK', message: expect.stringContaining('website') },
    });
    await run(result.current.start, 'new@example.com');
    mockNew.attemptVerification.mockRejectedValueOnce({
      errors: [{ code: 'form_code_incorrect' }],
    });
    await expect(run(result.current.confirm, '000000')).resolves.toMatchObject({
      error: { code: 'VALIDATION_FAILED' },
    });
    expect(mockUser.update).not.toHaveBeenCalled();
  });

  it('answers the password check with the password just typed', async () => {
    mockUser.updatePassword.mockRejectedValueOnce(reverify);
    const { result } = await renderHook(() => useChangeSignInPassword(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ current: 'old one', next: 'new one' });
    });
    expect(mockSession.attemptFirstFactorVerification).toHaveBeenCalledWith({
      strategy: 'password',
      password: 'old one',
    });
    expect(mockUser.updatePassword).toHaveBeenCalledTimes(2);
  });
});
