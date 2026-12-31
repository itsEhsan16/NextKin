import { screen, within } from '@testing-library/react';

import { mockStore, resetMockRepos } from '@nextkin/shared/repos';

import { ConnectedAccountsSection } from '@/features/settings/components/ConnectedAccountsSection';
import { SettingsScreen } from '@/features/settings/screens/SettingsScreen';
import { renderWithQuery, SETTLE_MS } from '../../../testSupport/render';

/** Linking and unlinking each run through the mock layer's 300–900ms latency and a refetch. */
const ROUND_TRIPS_MS = 15_000;

/** Resolves once the accounts have loaded; returns their card. */
const settle = () =>
  screen.findByRole('region', { name: 'Connected accounts' }, { timeout: SETTLE_MS.normal * 2 });

describe('SettingsScreen — Connected accounts (from the mockup, Google only)', () => {
  beforeEach(() => {
    resetMockRepos();
  });

  it('says when Google is linked', async () => {
    mockStore.state.connectedAccounts = mockStore.state.connectedAccounts.map((account) => ({
      ...account,
      connected: true,
    }));
    renderWithQuery(<SettingsScreen initialSection="connected" />);
    const section = await settle();
    expect(within(section).getByText('Connected')).toBeInTheDocument();
    expect(within(section).getByText('You can sign in with Google.')).toBeInTheDocument();
  });

  it("renders the header, Google's row and the note", async () => {
    renderWithQuery(<SettingsScreen initialSection="connected" />);

    expect(
      screen.getByRole('tab', { name: 'Connected accounts', selected: true }),
    ).toBeInTheDocument();
    const section = await settle();

    expect(within(section).getByText('The accounts you sign in with.')).toBeInTheDocument();
    // One row: `getByRole` fails on a second.
    const row = within(within(section).getByRole('list', { name: 'Sign-in accounts' })).getByRole(
      'listitem',
    );
    expect(within(row).getByText('Google')).toBeInTheDocument();
    expect(within(row).getByText('Not connected')).toBeInTheDocument();
    // Status only: linking happens by signing in with Google (`toreview.md` §321).
    expect(within(row).queryByRole('button')).toBeNull();
    // By the user's call the page follows V2 §7.1, not the mockup's other five providers.
    for (const name of ['LinkedIn', 'GitHub', 'Microsoft', 'X (Twitter)', 'Slack']) {
      expect(within(section).queryByText(name)).not.toBeInTheDocument();
    }

    // The sign-in status under the provider (554:3547).
    expect(within(row).getByText('Sign in with Google')).toBeInTheDocument();
    expect(
      within(row).getByText('Sign in with Google once, using the same email, and it links here.'),
    ).toBeInTheDocument();

    // The note became its own card, "How connecting works" (577:2408).
    const how = screen.getByRole('region', { name: 'How connecting works' });
    expect(within(how).getByText('We only access the information you permit.')).toBeInTheDocument();
    expect(within(how).getByText('One account, two ways in')).toBeInTheDocument();
    expect(
      within(how).getByRole('link', { name: 'Learn more about how we use your data.' }),
    ).toHaveAttribute('href', '/legal/privacy');
    expect(within(how).getByRole('link', { name: 'View privacy policy' })).toHaveAttribute(
      'href',
      '/legal/privacy',
    );
  });

  it(
    'shows its own loading, empty and error states',
    async () => {
      const loading = renderWithQuery(<ConnectedAccountsSection />);
      expect(screen.queryByRole('region', { name: 'Connected accounts' })).toBeNull();
      expect(screen.queryByText('No accounts to connect')).toBeNull();
      expect(screen.queryByText("Couldn't load your connected accounts")).toBeNull();
      loading.unmount();

      const empty = renderWithQuery(<ConnectedAccountsSection />, 'empty');
      expect(
        await screen.findByText('No accounts to connect', {}, { timeout: SETTLE_MS.empty * 3 }),
      ).toBeInTheDocument();
      empty.unmount();

      renderWithQuery(<ConnectedAccountsSection />, 'error');
      expect(
        await screen.findByText(
          "Couldn't load your connected accounts",
          {},
          { timeout: SETTLE_MS.error },
        ),
      ).toBeInTheDocument();
    },
    ROUND_TRIPS_MS,
  );
});
