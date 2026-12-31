import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { mockStore, resetMockRepos } from '@nextkin/shared/repos';

import { SettingsScreen } from '@/features/settings/screens/SettingsScreen';

import { renderWithQuery } from '../../../testSupport/render';

const mockSync = jest.fn(async () => ({}));
jest.mock('@/lib/clerk', () => ({ ...jest.requireActual('@/lib/clerk'), CLERK_ENABLED: true }));
jest.mock('@/lib/dataSource', () => ({
  ...jest.requireActual('@/lib/dataSource'),
  auth: { clerkSync: () => mockSync() },
}));

type Listener = (state: { user: { updatedAt: Date } }) => void;

/** Settings → Security and Account with sign-in through Clerk (toreview §322). */
describe('Settings, where Clerk owns the sign-in', () => {
  const openUserProfile = jest.fn();
  let changed: Listener = () => {};
  beforeEach(() => {
    resetMockRepos();
    mockStore.state.security.hasPassword = true;
    mockStore.state.security.twoFactorEnabled = false;
    mockSync.mockClear();
    openUserProfile.mockClear();
    Object.assign(window, {
      Clerk: {
        user: { updatedAt: new Date(1) },
        openUserProfile,
        addListener: (listener: Listener) => {
          changed = listener;
          return () => {};
        },
      },
    });
  });
  afterEach(() => {
    delete (window as { Clerk?: unknown }).Clerk;
    delete mockStore.state.security.hasPassword;
  });

  it('opens Clerk’s window for the password and two-factor, and reads a change back', async () => {
    const user = userEvent.setup();
    renderWithQuery(<SettingsScreen initialSection="security" />);
    const password = await screen.findByRole('region', { name: 'Password' }, { timeout: 4000 });
    expect(within(password).getByText('Set')).toBeInTheDocument();
    expect(screen.getByText('1 to review')).toBeInTheDocument();
    await user.click(within(password).getByRole('button', { name: 'Change password' }));
    expect(openUserProfile).toHaveBeenCalledTimes(1);

    changed({ user: { updatedAt: new Date(1) } });
    expect(mockSync).not.toHaveBeenCalled();
    changed({ user: { updatedAt: new Date(2) } });
    await waitFor(() => expect(mockSync).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole('button', { name: 'Enable two-factor authentication' }));
    expect(openUserProfile).toHaveBeenCalledTimes(2);
  }, 20_000);

  it('changes the email there, and the name here', async () => {
    const user = userEvent.setup();
    renderWithQuery(<SettingsScreen />);
    const info = await screen.findByRole(
      'region',
      { name: 'Account information' },
      { timeout: 4000 },
    );
    await user.click(within(info).getByRole('button', { name: 'Change email' }));
    expect(openUserProfile).toHaveBeenCalled();

    await user.click(within(info).getByRole('button', { name: 'Edit name' }));
    const first = within(info).getByRole('textbox', { name: 'First name' });
    await user.clear(first);
    expect(within(info).getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.type(first, 'Georgia');
    await user.click(within(info).getByRole('button', { name: 'Save' }));
    expect(await within(info).findByText('Georgia Smith', {}, { timeout: 4000 })).toBeVisible();
  }, 20_000);
});
