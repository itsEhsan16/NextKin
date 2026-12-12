import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ApplicationWithJob } from '@nextkin/shared/models';

import { GmailAccountRow } from '@/features/mail/components/GmailAccountRow';
import { GmailUpdates } from '@/features/mail/components/GmailUpdates';
import { scanGmail, useMailStore } from '@/features/mail/mailStore';

jest.mock('@/features/mail/googleToken', () => ({
  ...jest.requireActual('@/features/mail/googleToken'),
  gmailConfigured: () => true,
  currentGmailToken: () => 'test-token',
  prepareGoogleIdentity: () => Promise.resolve({}),
  requestGmailAccess: () => Promise.resolve('test-token'),
  revokeGmailAccess: jest.fn(),
}));

const USER = 'user-1';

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
  Buffer.from(text, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

/** Gmail's answers for one interview invitation, keyed by path. */
function gmail(): jest.Mock {
  return jest.fn(async (url: string) => {
    const { pathname } = new URL(url);
    const body = pathname.endsWith('/messages')
      ? { messages: [{ id: 'msg-1' }] }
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

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(
    'nextkin.gmail.v1',
    JSON.stringify({ [USER]: { mailbox: 'sam@example.test', handled: [] } }),
  );
  useMailStore.setState({
    userId: undefined,
    device: { handled: [] },
    phase: 'idle',
    suggestions: [],
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Gmail updates on Applications', () => {
  it('reads mail only from Gmail and turns an invitation into a card', async () => {
    const fetchMock = gmail();
    global.fetch = fetchMock as unknown as typeof fetch;
    useMailStore.setState({ userId: USER, device: { mailbox: 'sam@example.test', handled: [] } });

    await scanGmail(USER, [row], { interactive: false });

    // Every request went to Gmail's API, with the token and without cookies.
    for (const [url, init] of fetchMock.mock.calls as [string, RequestInit][]) {
      expect(new URL(url).host).toBe('gmail.googleapis.com');
      expect(init.credentials).toBe('omit');
    }
    const query = new URL(fetchMock.mock.calls[0]![0] as string).searchParams.get('q');
    expect(query).toContain('from:acme.com');

    const [card] = useMailStore.getState().suggestions;
    expect(card).toMatchObject({
      applicationId: 'app-acme',
      status: 'interview',
      messageId: 'msg-1',
    });
    // What this browser keeps: the mailbox, when it looked, and no email text.
    const kept = window.localStorage.getItem('nextkin.gmail.v1') ?? '';
    expect(kept).not.toContain('invite');
    expect(kept).not.toContain('Acme');
  });

  it('saves only the status and day the person confirms, and the card goes', async () => {
    global.fetch = gmail() as unknown as typeof fetch;
    const onApply = jest.fn();
    render(<GmailUpdates userId={USER} rows={[row]} onApply={onApply} />);

    const update = await screen.findByRole('button', {
      name: 'Update Acme · Product Designer to Interview',
    });
    expect(screen.getByText(/Invited you to interview/)).toBeInTheDocument();
    expect(screen.getByLabelText('Interview on')).toHaveValue('2026-12-09T14:00');

    await userEvent.click(update);
    expect(onApply).toHaveBeenCalledTimes(1);
    const [appliedRow, status, interviewAt] = onApply.mock.calls[0]!;
    expect(appliedRow).toBe(row);
    expect(status).toBe('interview');
    expect(new Date(interviewAt as string).getDate()).toBe(9);
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Update / })).toBeNull());
    expect(
      JSON.parse(window.localStorage.getItem('nextkin.gmail.v1') ?? '{}')[USER].handled,
    ).toContain('msg-1');
  });

  it('invites connecting when no mailbox is linked', async () => {
    window.localStorage.clear();
    render(<GmailUpdates userId={USER} rows={[row]} onApply={jest.fn()} />);
    expect(await screen.findByRole('link', { name: 'Connect Gmail' })).toHaveAttribute(
      'href',
      '/settings?tab=connected',
    );
  });

  it('connects from Settings, remembers only the address, and disconnects', async () => {
    window.localStorage.clear();
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ emailAddress: 'sam@example.test' }),
    })) as unknown as typeof fetch;
    render(
      <ul>
        <GmailAccountRow userId={USER} />
      </ul>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Connect Gmail' }));
    expect(await screen.findByText(/Reading sam@example.test on this device/)).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem('nextkin.gmail.v1') ?? '{}')[USER]).toEqual({
      mailbox: 'sam@example.test',
      handled: [],
    });

    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByRole('button', { name: 'Connect Gmail' })).toBeInTheDocument();
    expect(window.localStorage.getItem('nextkin.gmail.v1')).toBe('{}');
  });
});
