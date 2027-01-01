import { OFFER_STORAGE_KEY } from '@nextkin/shared/billing/offerPopups';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';

import { createQueryClient } from '@/data/queries';
import { mockStore, resetMockRepos } from '@/data/repos';
import { OFFER_KEPT, OfferPopupHost } from '@/features/billing/OfferPopupHost';
import { storage } from '@/lib';
import { useTabPrompt } from '@/navigation';
import { useAppToast } from '@/ui/Toast';

/**
 * The offer popups (toreview §301): one at most a session, only over a tab's own page. The mock
 * account is Free with 2 of 3 generations used, so the yearly saving is the one that opens.
 */

const mockPush = jest.fn();
let mockPathname = '/';
const clients: QueryClient[] = [];

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), navigate: jest.fn() }),
  usePathname: () => mockPathname,
  Link: ({ children }: PropsWithChildren) => children,
}));

const metrics: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const settle = (ms = 4000) => act(() => jest.advanceTimersByTimeAsync(ms));

async function renderHost() {
  const queryClient = createQueryClient();
  clients.push(queryClient);
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <QueryClientProvider client={queryClient}>
        <OfferPopupHost />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('OfferPopupHost', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetMockRepos();
    mockPush.mockClear();
    mockPathname = '/';
    storage.remove(OFFER_STORAGE_KEY);
  });

  afterEach(async () => {
    await act(() => jest.runOnlyPendingTimersAsync());
    await cleanup();
    clients.splice(0).forEach((client) => client.clear());
    jest.useRealTimers();
  });

  it('opens the yearly saving over a tab and sends “Get Pro yearly” to the plan', async () => {
    await renderHost();
    await settle();
    expect(screen.getByText(/^Save \d+% with Pro yearly$/)).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Get Pro yearly' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/upgrade' });
    expect(storage.get<{ keys: string[] }>(OFFER_STORAGE_KEY)?.keys).toEqual(['yearly']);
  });

  it('waits for another pop-up to close before taking its turn (audit L11)', async () => {
    useTabPrompt.getState().claim('resume-sync');
    await renderHost();
    await settle();
    expect(screen.queryByText(/with Pro yearly$/)).toBeNull();
    await act(async () => useTabPrompt.getState().release('resume-sync'));
    await settle();
    expect(screen.getByText(/^Save \d+% with Pro yearly$/)).toBeOnTheScreen();
  });

  it('sends the limit popup to the plan with its reason', async () => {
    mockStore.state.subscription.usage.generationsUsed = 3;
    await renderHost();
    await settle();
    expect(screen.getByText('You’ve used this month’s resume generations')).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'See Pro' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/upgrade',
      params: { reason: 'generations' },
    });
  });

  it('keeps a cancelled Pro plan from its last days with “Keep Pro”', async () => {
    mockStore.state.subscription = {
      ...mockStore.state.subscription,
      plan: 'pro',
      planId: 'pro_monthly',
      cancelAtPeriodEnd: true,
      renewsAt: new Date(Date.now() + 2.5 * 24 * 60 * 60 * 1000).toISOString(),
    };
    await renderHost();
    await settle();
    expect(screen.getByText('Your Pro plan ends in 3 days')).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Keep Pro' }));
    await settle();
    expect(mockStore.state.subscription.cancelAtPeriodEnd).toBe(false);
    // The dialog slides away and the app-wide toast confirms it.
    expect(useAppToast.getState().message).toBe(OFFER_KEPT);
  });

  it('stays quiet over a pushed screen, and never opens the same popup twice', async () => {
    mockPathname = '/resumes/r1';
    await renderHost();
    await settle();
    expect(screen.queryByText(/with Pro yearly/)).toBeNull();

    storage.set(OFFER_STORAGE_KEY, { keys: ['yearly'], lastAt: null });
    mockPathname = '/';
    await cleanup();
    await renderHost();
    await settle();
    expect(screen.queryByText(/with Pro yearly/)).toBeNull();
  });
});
