import { waitFor } from '@testing-library/react';

import { SessionBridgeScreen } from '@/features/auth/screens/SessionBridgeScreen';
import { auth } from '@/lib/dataSource';
import { rememberReturnTo } from '@/lib/returnTo';
import { renderWithQuery } from '../../../testSupport/render';

/** Where sign-in ends: setup the first time, else the page asked for, else Home (audit H13, M7). */
const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
jest.mock('@clerk/nextjs', () => ({
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: true,
    getToken: async () => 'token',
    signOut: jest.fn(),
  }),
}));
jest.mock('@/lib/dataSource', () => ({
  SIGN_IN: '/sign-in',
  auth: { clerkExchange: jest.fn() },
}));

const signIn = (needsSetup?: boolean) => {
  jest.mocked(auth.clerkExchange).mockResolvedValue({
    user: {} as never,
    ...(needsSetup ? { needsSetup } : {}),
  });
  renderWithQuery(<SessionBridgeScreen />);
};

beforeEach(() => {
  replace.mockClear();
  sessionStorage.clear();
});

it('opens Home when nothing was asked for', async () => {
  signIn();
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
});

it('opens the page asked for', async () => {
  rememberReturnTo('?next=%2Fresumes%3Fresume%3D1');
  signIn();
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/resumes?resume=1'));
});

it('opens setup first, and keeps the page for its end', async () => {
  rememberReturnTo('?next=%2Fjobs');
  signIn(true);
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/onboarding'));
  expect(sessionStorage.getItem('nextkin:return-to')).toContain('/jobs');
});
