import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import type { ApplicationWithJob } from '@nextkin/shared/models';
import type { PropsWithChildren } from 'react';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';

import { GmailScreen, GmailUpdates } from '@/features/mail';
import { scanGmail, useMailStore } from '@/features/mail/mailStore';
import { storage } from '@/lib/storage';

const mockPush = jest.fn();
const mockDisconnect = jest.fn(() => Promise.resolve());

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), navigate: jest.fn(), replace: jest.fn() }),
  Link: ({ children }: PropsWithChildren) => children,
}));

jest.mock('@/features/mail/googleAuth', () => ({
  ...jest.requireActual('@/features/mail/googleAuth'),
  gmailConfigured: () => true,
  gmailNeedsBuild: () => false,
  gmailAccessToken: () => Promise.resolve('test-token'),
  connectGoogle: () => Promise.resolve('test-token'),
  disconnectGoogle: () => mockDisconnect(),
}));

jest.mock('@/data/queries', () => ({
  ...jest.requireActual('@/data/queries'),
  useCurrentUser: () => ({ data: { id: 'user-1' } }),
}));

const USER = 'user-1';
const KEY = `nextkin.gmail.v1.${USER}`;

const metrics: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};
const wrap = (children: React.ReactNode) => (
  <SafeAreaProvider initialMetrics={metrics}>{children}</SafeAreaProvider>
);

const row = {
  application: {
    id: 'app-acme',
    jobId: 'job-acme',
    status: 'applied',
    appliedAt: '2026-11-20T10:00:00.000Z',
  },
  job: {
    id: 'job-acme',
    title: 'Product Designer',
    company: 'Acme',
    companyWebsite: 'https://www.acme.com',
    location: 'Remote',
  },
} as unknown as ApplicationWithJob;

const b64 = (text: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

/** Gmail's answers for one interview invitation, keyed by path. */
function gmail(): jest.Mock {
  return jest.fn(async (url: string) => {
    const { pathname } = new URL(url);
    const body = pathname.endsWith('/messages')
      ? { messages: [{ id: 'msg-1' }] }
      : pathname.endsWith('/profile')
        ? { emailAddress: 'sam@example.test' }
        : {
            id: 'msg-1',
            threadId: 'thread-1',
            internalDate: String(Date.parse('2026-12-01T09:00:00Z')),
            payload: {
              mimeType: 'text/plain',
              headers: [
                { name: 'From', value: 'Acme Talent <talent@acme.com>' },
                { name: 'Subject', value: 'Interview invitation – Product Designer' },
              ],
              body: {
                data: b64('We would like to invite you to an interview on December 9 at 2:00 pm.'),
              },
            },
          };
    return { ok: true, status: 200, json: async () => body } as Response;
  });
}

const connectedDevice = () => storage.set(KEY, { mailbox: 'sam@example.test', handled: [] });

beforeEach(() => {
  storage.remove(KEY);
  mockPush.mockClear();
  mockDisconnect.mockClear();
  useMailStore.setState({
    userId: undefined,
    device: { handled: [] },
    phase: 'idle',
    error: undefined,
    suggestions: [],
  });
});

afterEach(() => {
  cleanup();
});

describe('Gmail updates on the Applied list', () => {
  it('reads mail only from Gmail and keeps no email text on the phone', async () => {
    const fetchMock = gmail();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    connectedDevice();
    useMailStore.setState({ userId: USER, device: { mailbox: 'sam@example.test', handled: [] } });

    await scanGmail(USER, [row]);

    for (const [url, init] of fetchMock.mock.calls as [string, RequestInit][]) {
      expect(new URL(url).host).toBe('gmail.googleapis.com');
      expect(init.credentials).toBe('omit');
    }
    const query = new URL(fetchMock.mock.calls[0]![0] as string).searchParams.get('q');
    expect(query).toContain('from:acme.com');

    expect(useMailStore.getState().suggestions[0]).toMatchObject({
      applicationId: 'app-acme',
      status: 'interview',
      messageId: 'msg-1',
    });
    const kept = JSON.stringify(storage.get(KEY));
    expect(kept).not.toContain('invite');
    expect(kept).not.toContain('Acme');
  });

  it('saves only the status and day the person confirms, and the card goes', async () => {
    globalThis.fetch = gmail() as unknown as typeof fetch;
    connectedDevice();
    const onApply = jest.fn();
    await render(wrap(<GmailUpdates userId={USER} rows={[row]} onApply={onApply} />));

    const update = await screen.findByText('Update');
    expect(screen.getByText(/Invited you to interview/)).toBeTruthy();
    expect(screen.getByText(/Move to Interview/)).toBeTruthy();

    await act(async () => fireEvent.press(update));
    expect(onApply).toHaveBeenCalledTimes(1);
    const [appliedRow, status, interviewAt] = onApply.mock.calls[0]!;
    expect(appliedRow).toBe(row);
    expect(status).toBe('interview');
    const day = new Date(interviewAt as string);
    expect([day.getDate(), day.getHours()]).toEqual([9, 14]);
    expect(screen.queryByText('Update')).toBeNull();
    expect(storage.get<{ handled: string[] }>(KEY)?.handled).toContain('msg-1');
  });

  it('dismisses a wrong card without changing the application', async () => {
    globalThis.fetch = gmail() as unknown as typeof fetch;
    connectedDevice();
    const onApply = jest.fn();
    await render(wrap(<GmailUpdates userId={USER} rows={[row]} onApply={onApply} />));

    await act(async () => fireEvent.press(await screen.findByText('Not right')));
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.queryByText('Update')).toBeNull();
    expect(storage.get<{ handled: string[] }>(KEY)?.handled).toContain('msg-1');
  });

  it('invites connecting when no mailbox is linked', async () => {
    await render(wrap(<GmailUpdates userId={USER} rows={[row]} onApply={jest.fn()} />));
    await act(async () => fireEvent.press(await screen.findByText('Connect Gmail')));
    expect(mockPush).toHaveBeenCalledWith('/account/gmail');
  });
});

describe('Gmail settings', () => {
  it('connects, remembers only the address, and disconnects', async () => {
    globalThis.fetch = gmail() as unknown as typeof fetch;
    await render(wrap(<GmailScreen />));

    await act(async () => fireEvent.press(await screen.findByText('Connect Gmail')));
    expect(await screen.findByText(/Reading sam@example.test on this phone/)).toBeTruthy();
    expect(storage.get(KEY)).toEqual({ mailbox: 'sam@example.test', handled: [] });

    await act(async () => fireEvent.press(screen.getByText('Disconnect')));
    const confirm = screen.getAllByText('Disconnect', { includeHiddenElements: true }).at(-1)!;
    await act(async () => fireEvent.press(confirm));
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
    expect(storage.get(KEY)).toBeNull();
    expect(await screen.findByText('Connect Gmail')).toBeTruthy();
  });
});
