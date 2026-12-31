import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';

import { useMockModeStore } from '@/data/mock';
import { createQueryClient } from '@/data/queries';
import { mockStore, resetMockRepos } from '@/data/repos';
import { JobDetailScreen } from '@/features/jobs';
import { MARK_APPLIED, VIEW_APPLICATION } from '@/features/jobs/components/MarkAppliedButton';
import { useAppToast } from '@/ui/Toast';

const mockOpenBrowser = jest.fn(async (_url: string) => ({ type: 'dismiss' }));
const clients: QueryClient[] = [];

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), navigate: jest.fn(), back: jest.fn() }),
  Link: ({ children }: PropsWithChildren) => children,
}));
jest.mock('expo-web-browser', () => ({
  openBrowserAsync: (url: string) => mockOpenBrowser(url),
  WebBrowserPresentationStyle: { PAGE_SHEET: 'pageSheet' },
}));

const metrics: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

async function open() {
  const queryClient = createQueryClient();
  clients.push(queryClient);
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <QueryClientProvider client={queryClient}>
        <JobDetailScreen id="job_razorpay" />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await screen.findByText('Senior UX Designer', {}, { timeout: 10000 });
}

/** "Apply now" opens the employer's page. NextKin submits nothing and asks nothing (§317). */
jest.setTimeout(40000);

describe('Apply flow', () => {
  beforeEach(() => {
    resetMockRepos();
    mockStore.state.applications = [];
    mockOpenBrowser.mockClear();
    useAppToast.setState({ message: null });
  });

  afterEach(async () => {
    await Promise.all(clients.map((client) => client.cancelQueries()));
    await cleanup();
    clients.splice(0).forEach((client) => client.clear());
    useMockModeStore.setState({ mode: 'normal' });
  });

  const applied = () => mockStore.state.applications.some((app) => app.jobId === 'job_razorpay');

  it('opens the employer’s page, asks nothing, and records nothing', async () => {
    await open();
    await fireEvent.press(screen.getByLabelText('Apply now'));
    await waitFor(() => expect(mockOpenBrowser).toHaveBeenCalledTimes(1), { timeout: 10000 });
    expect(screen.queryByText('Did you apply?')).toBeNull();
    expect(applied()).toBe(false);
  });

  it('records it when the candidate says so, and becomes the way to the application', async () => {
    await open();
    const mark = await screen.findByLabelText(MARK_APPLIED);
    await waitFor(() => expect(mark).toBeEnabled(), { timeout: 10000 });
    await fireEvent.press(mark);
    expect(
      await screen.findByLabelText(VIEW_APPLICATION, {}, { timeout: 10000 }),
    ).toBeOnTheScreen();
    expect(applied()).toBe(true);
  });
});
