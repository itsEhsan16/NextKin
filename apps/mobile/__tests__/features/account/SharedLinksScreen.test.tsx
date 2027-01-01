import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';

import { createQueryClient } from '@/data/queries';
import { repos, resetMockRepos } from '@/data/repos';
import { SharedLinksScreen } from '@/features/account';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), navigate: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  Link: ({ children }: PropsWithChildren) => children,
}));

const metrics: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};
const LINK = {
  id: 'link-1',
  resumeId: null,
  title: 'Product Designer',
  createdAt: '2026-12-01T10:00:00.000Z',
  revokedAt: null,
};
const settle = (ms = 1000) => act(() => jest.advanceTimersByTimeAsync(ms));

describe('SharedLinksScreen (audit M16)', () => {
  let client: QueryClient;
  beforeEach(() => {
    jest.useFakeTimers();
    resetMockRepos();
    client = createQueryClient();
  });
  afterEach(async () => {
    await act(() => jest.runOnlyPendingTimersAsync());
    await cleanup();
    client.clear();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('stops a link only after asking, and then says nothing is shared', async () => {
    let links = [LINK];
    jest.spyOn(repos.resumes, 'listShareLinks').mockImplementation(async () => links);
    const stop = jest.spyOn(repos.resumes, 'revokeShareLink').mockImplementation(async () => {
      links = [];
    });
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <QueryClientProvider client={client}>
          <SharedLinksScreen />
        </QueryClientProvider>
      </SafeAreaProvider>,
    );
    await settle();
    await act(async () => fireEvent.press(screen.getByText('Product Designer')));
    await settle();
    expect(stop).not.toHaveBeenCalled();
    await act(async () => fireEvent.press(screen.getByText('Stop sharing')));
    await settle();
    expect(stop).toHaveBeenCalledWith('link-1');
    expect(screen.getByText('Nothing shared')).toBeTruthy();
  });
});
