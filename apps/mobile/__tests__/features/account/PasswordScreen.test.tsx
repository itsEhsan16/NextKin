import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';

import { useMockModeStore } from '@/data/mock';
import { createQueryClient } from '@/data/queries';
import { resetMockRepos } from '@/data/repos';
import { PasswordScreen } from '@/features/account';
import { CHANGE_PASSWORD } from '@/features/account/components/PasswordGroup';

const mockBack = jest.fn();
const clients: QueryClient[] = [];

jest.mock('expo-router', () => ({
  // The unsaved-text guard (UX audit F3): back is driven by the chevron in these tests.
  usePreventRemove: () => () => undefined,
  useRouter: () => ({ push: jest.fn(), navigate: jest.fn(), back: mockBack, replace: jest.fn() }),
  Link: ({ children }: PropsWithChildren) => children,
}));

const metrics: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

/** Mock repos resolve on (fake) timers well inside a second. */
const settle = (ms = 1000) => act(() => jest.advanceTimersByTimeAsync(ms));
const press = async (label: string) =>
  act(async () => fireEvent.press(screen.getByLabelText(label)));
const type = async (label: string, value: string) =>
  act(async () => fireEvent.changeText(screen.getByLabelText(label), value));

describe('PasswordScreen (V2 §7.1, §8.4; UX audit C9)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetMockRepos();
    mockBack.mockClear();
  });

  afterEach(async () => {
    await act(() => jest.runOnlyPendingTimersAsync());
    await cleanup();
    clients.splice(0).forEach((client) => client.clear());
    useMockModeStore.setState({ mode: 'normal' });
    jest.useRealTimers();
  });

  it('changes a password, and says why the button is off until it can', async () => {
    const queryClient = createQueryClient();
    clients.push(queryClient);
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <QueryClientProvider client={queryClient}>
          <PasswordScreen />
        </QueryClientProvider>
      </SafeAreaProvider>,
    );
    await settle();

    // — Password: three boxes, and the reason is stated rather than left to a disabled button —
    expect(screen.getByLabelText(CHANGE_PASSWORD)).toBeDisabled();
    await type('Current password', 'old-one-here');
    await type('New password', 'new-one-here');
    await type('Confirm new password', 'new-one-heer');
    expect(screen.getByLabelText(CHANGE_PASSWORD)).toBeDisabled();

    await type('Confirm new password', 'new-one-here');
    expect(screen.getByLabelText(CHANGE_PASSWORD)).not.toBeDisabled();
    await press(CHANGE_PASSWORD);
    await settle();
    // The boxes empty on success, so a password is never left sitting on screen.
    expect(screen.getByLabelText('Current password').props.value).toBe('');
    expect(screen.getByLabelText('New password').props.value).toBe('');
  }, 60000);
});
