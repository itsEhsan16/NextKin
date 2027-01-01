import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';

import type { ResumeSyncStatus } from '@/data/models';
import { createQueryClient } from '@/data/queries';
import { repos, resetMockRepos } from '@/data/repos';
import { RESUME_SYNC_TITLE, ResumeSyncHost } from '@/features/profile/ResumeSyncHost';
import { useTabPrompt } from '@/navigation/tabPrompt';
import { useAppToast } from '@/ui/Toast';

/** The profile kept filled from the base resume, as on the web (audit L11). */

let mockPathname = '/';
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), navigate: jest.fn() }),
  usePathname: () => mockPathname,
}));

const metrics: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};
const clients: QueryClient[] = [];
const settle = (ms = 3000) => act(() => jest.advanceTimersByTimeAsync(ms));

const status = (state: ResumeSyncStatus['state']): ResumeSyncStatus => ({
  state,
  resumeId: 'r1',
  versionId: 'v2',
  resumeTitle: 'My resume',
  changes: {
    roles: 2,
    education: 0,
    skills: 5,
    certifications: 0,
    projects: 1,
    links: 1,
    updates: 1,
    fields: ['phone', 'location'],
  },
});

let client: QueryClient;
const tree = (hold: boolean) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <QueryClientProvider client={client}>
      <ResumeSyncHost hold={hold} />
    </QueryClientProvider>
  </SafeAreaProvider>
);
async function renderHost(hold = false) {
  client = createQueryClient();
  clients.push(client);
  const view = await render(tree(hold));
  await settle();
  return view;
}
const title = () => screen.queryByRole('header', { name: RESUME_SYNC_TITLE });
const press = (label: string) =>
  act(async () => fireEvent.press(screen.getByRole('button', { name: label })));

describe('ResumeSyncHost', () => {
  let current: ResumeSyncStatus;
  let decide: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    resetMockRepos();
    mockPathname = '/';
    useAppToast.setState({ message: null });
    useTabPrompt.setState({ showing: null });
    jest.spyOn(repos.profile, 'getResumeSync').mockImplementation(async () => current);
    decide = jest.spyOn(repos.profile, 'decideResumeSync').mockImplementation(async () => {
      current = { state: 'current' };
      return repos.profile.getProfile();
    });
  });

  afterEach(async () => {
    await act(() => jest.runOnlyPendingTimersAsync());
    await cleanup();
    clients.splice(0).forEach((c) => c.clear());
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('fills the profile the first time without asking, and says so', async () => {
    current = status('first');
    await renderHost();
    await settle();
    expect(decide).toHaveBeenCalledWith({ versionId: 'v2', accept: true });
    expect(title()).toBeNull();
    expect(useAppToast.getState().message).toBe('Your profile is filled in from “My resume”.');
  });

  it('asks when the base resume changed, listing what it would add, and Yes fills it', async () => {
    current = status('changed');
    await renderHost();
    expect(title()).toBeOnTheScreen();
    for (const line of [
      '2 new roles',
      'More detail on 1 entry',
      '5 new skills',
      'Phone and location',
    ])
      expect(screen.getByText(new RegExp(line))).toBeOnTheScreen();
    expect(decide).not.toHaveBeenCalled();

    await press('Yes, add them');
    await settle();
    expect(decide).toHaveBeenCalledWith({ versionId: 'v2', accept: true });
    expect(useAppToast.getState().message).toBe('Your profile is up to date with your resume.');
    expect(useTabPrompt.getState().showing).toBeNull();
  });

  it('records a No, and says when the answer didn’t save', async () => {
    current = status('changed');
    await renderHost();
    decide.mockRejectedValueOnce(new Error('offline'));
    await press('No');
    await settle();
    expect(useAppToast.getState()).toMatchObject({ tone: 'error' });
    expect(useTabPrompt.getState().showing).toBe('resume-sync');

    await press('No');
    await settle();
    expect(decide).toHaveBeenLastCalledWith({ versionId: 'v2', accept: false });
    expect(useTabPrompt.getState().showing).toBeNull();
  });

  it('waits on a pushed screen, behind another sheet, and behind an offer', async () => {
    current = status('changed');
    mockPathname = '/resumes/r1';
    const view = await renderHost(true);
    expect(title()).toBeNull();

    mockPathname = '/resumes';
    await view.rerender(tree(true));
    await settle();
    expect(title()).toBeNull();

    await act(async () => void useTabPrompt.getState().claim('offer'));
    await view.rerender(tree(false));
    await settle();
    expect(title()).toBeNull();

    await act(async () => useTabPrompt.getState().release('offer'));
    await settle();
    expect(title()).toBeOnTheScreen();
  });
});
