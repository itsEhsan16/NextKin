import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';

import { useMockModeStore } from '@/data/mock';
import { createQueryClient } from '@/data/queries';
import { resetMockRepos } from '@/data/repos';
import { useProfileStore } from '@/features/profile';
import { SettingsGroups } from '@/features/profile/components/SettingsGroups';
import { appVersionLine } from '@/lib';

const mockPush = jest.fn();
const clients: QueryClient[] = [];

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, navigate: jest.fn(), back: jest.fn() }),
  Link: ({ children }: PropsWithChildren) => children,
}));

const metrics: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const INITIAL = useProfileStore.getState();

/** Settings, Support and Account, on Profile's own page again (owner, 2026-12-17). One mount. */
describe('SettingsGroups', () => {
  beforeEach(() => {
    resetMockRepos();
    mockPush.mockClear();
    useProfileStore.setState(INITIAL, true);
  });

  afterEach(async () => {
    await Promise.all(clients.map((client) => client.cancelQueries()));
    await cleanup();
    clients.splice(0).forEach((client) => client.clear());
    useMockModeStore.setState({ mode: 'normal' });
  });

  it('holds the preferences, support and account rows, their sheets and sign out', async () => {
    const queryClient = createQueryClient();
    clients.push(queryClient);
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <QueryClientProvider client={queryClient}>
          <SettingsGroups />
        </QueryClientProvider>
      </SafeAreaProvider>,
    );

    for (const title of ['Preferences', 'Support', 'Account']) {
      expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
    }

    // — Plan: the first Account row, usage read out (UX audit P1) —
    expect(await screen.findByText('NextKin Free', {}, { timeout: 5000 })).toBeOnTheScreen();
    expect(
      screen.getByLabelText('NextKin Free, 2 of 2 resumes · 5 AI credits left'),
    ).toBeOnTheScreen();

    for (const label of [
      'Notification preferences',
      'Help & FAQ',
      'Contact support',
      'Rate NextKin',
      'Terms of service',
      'Privacy policy',
      'Email & password',
      'Export my data',
      'Delete account',
      'Sign out',
    ]) {
      expect(screen.getByLabelText(label)).toBeOnTheScreen();
    }
    // The real build, never the artboard's number (audit L12).
    expect(screen.queryByText(/build 128/)).toBeNull();
    expect(screen.getByText(appVersionLine())).toBeOnTheScreen();

    // — Pickers and confirms are sheets, not routes —
    // Light-only and English-only for now, so neither row is offered (owner, 2026-12-13).
    expect(screen.queryByLabelText('Appearance')).toBeNull();
    expect(screen.queryByLabelText('Language')).toBeNull();
    fireEvent.press(screen.getByLabelText('Sign out'));
    expect(useProfileStore.getState().sheet).toBe('sign-out');
    fireEvent.press(screen.getByLabelText('Delete account'));
    expect(useProfileStore.getState().sheet).toBe('delete-account');
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.press(screen.getByLabelText('Notification preferences'));
    expect(mockPush).toHaveBeenCalledWith('/notifications/preferences');
    fireEvent.press(screen.getByLabelText('Contact support'));
    expect(mockPush).toHaveBeenCalledWith('/support/contact');

    // — The plan row opens the plans page with no reason (§85) —
    mockPush.mockClear();
    fireEvent.press(screen.getByLabelText(/^NextKin Free, /), { nativeEvent: {} });
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/upgrade');
  }, 60000);
});
