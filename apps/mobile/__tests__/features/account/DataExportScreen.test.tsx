import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';

import { useMockModeStore } from '@/data/mock';
import { createQueryClient } from '@/data/queries';
import { DATA_EXPORT_MS, repos, resetMockRepos } from '@/data/repos';
import { DataExportScreen } from '@/features/account';
import {
  DATA_EXPORT_SHARE_UNAVAILABLE,
  DATA_EXPORT_TITLE,
  DATA_EXPORT_DOWNLOAD_FAILED,
} from '@/features/account/dataExportCopy';

/**
 * Only the two native side effects are stubbed; formatters, a11y helpers and reduced motion all
 * stay real, so this exercises the screen's own logic rather than a hollowed-out module.
 */
jest.mock('@/lib', () => ({
  ...jest.requireActual('@/lib'),
  downloadFile: jest.fn(),
  saveToDevice: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const lib = require('@/lib') as {
  downloadFile: jest.Mock;
  saveToDevice: jest.Mock;
};

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), navigate: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  Link: ({ children }: PropsWithChildren) => children,
}));

const metrics: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const clients: QueryClient[] = [];
const settle = (ms = 1000) => act(() => jest.advanceTimersByTimeAsync(ms));
const press = async (label: string) =>
  act(async () => fireEvent.press(screen.getByLabelText(label)));

/** One mount per file — see the test-infra note in the plan's Phase 3 status. */
describe('DataExportScreen (V2 §8.5 — ACCOUNT 02/03)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetMockRepos();
    lib.downloadFile.mockReset();
    lib.saveToDevice.mockReset();
    lib.downloadFile.mockResolvedValue({ uri: 'file:///cache/nextkin-export.zip', name: 'x' });
    lib.saveToDevice.mockResolvedValue({ kind: 'saved', folder: 'Download' });
  });

  afterEach(async () => {
    await act(() => jest.runOnlyPendingTimersAsync());
    await cleanup();
    clients.splice(0).forEach((client) => client.clear());
    useMockModeStore.setState({ mode: 'normal' });
    jest.useRealTimers();
  });

  it('walks idle → preparing → ready, then writes the file and hands it to the share sheet', async () => {
    const queryClient = createQueryClient();
    clients.push(queryClient);
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <QueryClientProvider client={queryClient}>
          <DataExportScreen />
        </QueryClientProvider>
      </SafeAreaProvider>,
    );
    await settle();

    // — Idle: the hero names the file, and the rows below name what is in it —
    expect(screen.getByRole('header', { name: DATA_EXPORT_TITLE })).toBeOnTheScreen();
    expect(screen.getByText(/A zip of what NextKin holds about you/)).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'What the file holds' })).toBeOnTheScreen();
    expect(screen.getByText('Your activity history')).toBeOnTheScreen();
    expect(lib.downloadFile).not.toHaveBeenCalled();

    await press('Request export');
    await settle();

    // — Preparing: the spec's own time claim, and no invented percentage —
    expect(screen.getByText(/Usually under a minute/)).toBeOnTheScreen();

    // — Ready: the query polls itself every second, so step the clock rather than jumping it —
    await settle(DATA_EXPORT_MS);
    await settle(2000);
    expect(screen.getByText(/nextkin/)).toBeOnTheScreen();
    // ACCOUNT 03 drops the contents list once there is a file to take.
    expect(screen.queryByText('Your activity history')).toBeNull();

    // The link is asked for on the press; the mock holds no file, so it is given one here.
    const ready = await act(async () => {
      const read = repos.user.getDataExport();
      await jest.advanceTimersByTimeAsync(1000);
      return read;
    });
    const link = 'https://files.example/fresh';
    jest.spyOn(repos.user, 'getDataExport').mockResolvedValue({ ...ready, url: link });
    await press('Download export');
    await settle();
    expect(lib.downloadFile).toHaveBeenCalledTimes(1);
    // The server's own archive, by the fresh link.
    expect(lib.downloadFile).toHaveBeenCalledWith(link, 'nextkin-export.zip');
    expect(lib.saveToDevice).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Saved to Download')).toBeOnTheScreen();

    // — A share the device cannot do says so on the page; there is no toast host above a push —
    lib.saveToDevice.mockResolvedValue({ kind: 'unavailable' });
    await press('Download export');
    await settle();
    expect(screen.getByText(DATA_EXPORT_SHARE_UNAVAILABLE)).toBeOnTheScreen();

    // — And a file that could not be written is a different sentence again —
    lib.downloadFile.mockResolvedValue(null);
    await press('Download export');
    await settle();
    expect(screen.getByText(DATA_EXPORT_DOWNLOAD_FAILED)).toBeOnTheScreen();
  }, 60000);
});
