import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { resetMockRepos } from '@nextkin/shared/repos';

import { SettingsScreen } from '@/features/settings/screens/SettingsScreen';
import { renderWithQuery, SETTLE_MS } from '../../../testSupport/render';

/** The Account section (254:326) and the section list; Preferences has its own suite. */

const SECTIONS = [
  'Account',
  'Preferences',
  'Notifications',
  'Privacy & data',
  'Connected accounts',
  'Billing & plan',
  'Security',
  'Delete account',
];

/** Resolves once the account has loaded. */
const settle = () =>
  screen.findByRole('region', { name: 'Account information' }, { timeout: SETTLE_MS.normal * 2 });

/** Resolves once Security's devices have loaded: the list is the last to draw. */
const devicesLoaded = () =>
  screen.findByRole('list', { name: 'Signed-in devices' }, { timeout: SETTLE_MS.normal * 2 });

const card = (name: string) => screen.getByRole('region', { name });

/** The open section: the page's title is "Settings", and the list beside it names the section. */
const pageTitle = (name: string) => screen.getByRole('tab', { name, selected: true });

/** The value beside a label in one of the cards' rows (`dt` → `dd`). */
const valueOf = (region: HTMLElement, label: string) =>
  within(region).getByText(label).nextElementSibling;

describe('SettingsScreen', () => {
  beforeEach(() => {
    resetMockRepos();
  });

  it('renders the board copy and its eight sections', () => {
    renderWithQuery(<SettingsScreen />);

    expect(pageTitle('Account')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    for (const name of SECTIONS) expect(screen.getByRole('tab', { name })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Account', selected: true })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Security' })).toHaveAccessibleDescription(
      'Signed-in devices',
    );
  });

  it('shows the loading state before the mock layer settles', () => {
    renderWithQuery(<SettingsScreen />);
    expect(screen.queryByRole('region', { name: 'Account information' })).not.toBeInTheDocument();
  });

  it('fills the Account section with the signed-in account', async () => {
    renderWithQuery(<SettingsScreen />);
    await settle();

    const info = card('Account information');
    expect(valueOf(info, 'Full name')).toHaveTextContent('George Smith');
    expect(valueOf(info, 'Email address')).toHaveTextContent('george.smith@gmail.com');
    expect(within(info).getByText('Verified')).toBeInTheDocument();
    expect(valueOf(info, 'Phone number')).toHaveTextContent('+91 98765 43210');
    expect(valueOf(info, 'Location')).toHaveTextContent('Bengaluru, India');
    expect(within(info).getByRole('link', { name: 'Edit phone and location' })).toHaveAttribute(
      'href',
      '/profile',
    );

    // Devices live in Security only (redesign R7b, ST-03).
    expect(
      within(card('Signed-in devices')).getByRole('button', {
        name: 'Open Security',
      }),
    ).toBeInTheDocument();
  });

  it('goes from Account to Security from the link card', async () => {
    const user = userEvent.setup();
    renderWithQuery(<SettingsScreen />);
    await settle();
    await user.click(screen.getByRole('button', { name: 'Open Security' }));
    expect(screen.getByRole('tab', { name: 'Security', selected: true })).toBeInTheDocument();
  });

  it('lists the signed-in devices, this one first', async () => {
    renderWithQuery(<SettingsScreen initialSection="security" />);
    const devices = await devicesLoaded();

    const rows = within(devices).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    for (const [row, texts] of [
      [rows[0], ['Mac • Chrome', 'Bengaluru, India', 'Current session']],
      [rows[1], ['iPhone • Safari', 'Bengaluru, India', 'Last active 3 days ago']],
      [rows[2], ['Windows • Edge', 'New Delhi, India', 'Last active 1 week ago']],
    ] as const) {
      for (const text of texts) expect(row).toHaveTextContent(text);
    }
    // One device can't be ended on its own, so no row offers it (`toreview.md` §321).
    expect(within(devices).queryByRole('button')).toBeNull();
  });

  it('switches to another section, and goes back', async () => {
    const user = userEvent.setup();
    renderWithQuery(<SettingsScreen />);
    await settle();

    await user.click(screen.getByRole('tab', { name: 'Security' }));
    expect(screen.getByRole('tab', { name: 'Security', selected: true })).toBeInTheDocument();
    expect(pageTitle('Security')).toBeInTheDocument();
    expect(card('Active sessions')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Account information' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Account' }));
    expect(pageTitle('Account')).toBeInTheDocument();
    expect(card('Account information')).toBeInTheDocument();
  });

  it('opens Security (554:4027) on arrival: the devices, and signing the others out', async () => {
    const user = userEvent.setup();
    renderWithQuery(<SettingsScreen initialSection="security" />);
    await devicesLoaded();

    expect(screen.getByRole('tab', { name: 'Security', selected: true })).toBeInTheDocument();
    // Password and two-factor come back once they can be changed here (`toreview.md` §321).
    for (const name of ['Password', 'Two-factor authentication', 'Security checkup']) {
      expect(screen.queryByRole('region', { name })).toBeNull();
    }

    await user.click(screen.getByRole('button', { name: 'Sign out of other devices' }));
    await waitFor(
      () =>
        expect(
          within(screen.getByRole('list', { name: 'Signed-in devices' })).getAllByRole('listitem'),
        ).toHaveLength(1),
      { timeout: SETTLE_MS.normal * 3 },
    );
  });

  it('says so when no device is signed in', async () => {
    renderWithQuery(<SettingsScreen initialSection="security" />, 'empty');

    expect(
      await screen.findByText('No active sessions', {}, { timeout: SETTLE_MS.empty * 3 }),
    ).toBeInTheDocument();
  });

  it('shows the page-level error state when the account fails to load', async () => {
    renderWithQuery(<SettingsScreen />, 'error');

    expect(
      await screen.findByText('Something went wrong', {}, { timeout: SETTLE_MS.error }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
