import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DEFAULT_NOTIFICATION_PREFS } from '@nextkin/shared/models';
import { mockStore, resetMockRepos } from '@nextkin/shared/repos';

import { NotificationPreferences } from '@/features/settings/components/NotificationPreferences';
import { SettingsScreen } from '@/features/settings/screens/SettingsScreen';
import { recordValues } from '../../../testSupport/recordValues';
import { renderWithQuery, SETTLE_MS } from '../../../testSupport/render';

/**
 * A test that saves and then reads back makes several round trips through the mock layer's
 * 300–900ms latency, so those tests get more room than Jest's 5s default. Each also waits for its
 * own saves to land, so none is still on its way when the next test resets the store: one that
 * was, once, wrote itself into the next test (`toreview.md` §24.3).
 */
const ROUND_TRIPS_MS = 15_000;

/** Resolves once the notification settings have loaded; returns their card. */
const settle = () =>
  screen.findByRole(
    'region',
    { name: 'Notification preferences' },
    { timeout: SETTLE_MS.normal * 2 },
  );

const toggle = (name: string) => screen.getByRole('switch', { name });

const ROWS = [
  ['Job matches', 'true'],
  ['Saved job closing soon', 'true'],
  ['Application updates', 'true'],
  ['AI results ready', 'true'],
  ['Plan & billing', 'false'],
  ['Quiet hours', 'true'],
  ['Weekly digest', 'true'],
] as const;

describe('SettingsScreen — Notifications (247:1094)', () => {
  beforeEach(() => {
    resetMockRepos();
  });

  it("shows the phone app's five categories and its two delivery switches", async () => {
    renderWithQuery(<SettingsScreen initialSection="notifications" />);

    expect(screen.getByRole('tab', { name: 'Notifications', selected: true })).toBeInTheDocument();
    const card = await settle();

    expect(
      within(card).getByText('Choose what the NextKin app sends to your phone.'),
    ).toBeInTheDocument();
    expect(
      within(card)
        .getAllByRole('switch')
        .map((s) => [
          s.getAttribute('aria-label') ?? s.textContent,
          s.getAttribute('aria-checked'),
        ]),
    ).toEqual(ROWS.map((row) => [...row]));
    expect(
      within(card).getByText(/A failed payment always reaches your phone/),
    ).toBeInTheDocument();
  });

  it(
    'saves a switch the moment it flips',
    async () => {
      const user = userEvent.setup();
      renderWithQuery(<SettingsScreen initialSection="notifications" />);
      await settle();

      await user.click(toggle('Plan & billing'));
      expect(toggle('Plan & billing')).toHaveAttribute('aria-checked', 'true');
      await waitFor(() => expect(mockStore.state.notificationPrefs.categories.billing).toBe(true), {
        timeout: SETTLE_MS.normal * 2,
      });
    },
    ROUND_TRIPS_MS,
  );

  it(
    'keeps two quick flips, and neither flips back while the first one saves',
    async () => {
      const user = userEvent.setup();
      renderWithQuery(<SettingsScreen initialSection="notifications" />);
      await settle();
      const first = toggle('Plan & billing');
      const second = toggle('Quiet hours');
      const shown = recordValues(() => second.getAttribute('aria-checked'));

      await user.click(first);
      await user.click(second);
      await waitFor(
        () => {
          const { categories, quietHours } = mockStore.state.notificationPrefs;
          expect([categories.billing, quietHours]).toEqual([true, false]);
        },
        { timeout: SETTLE_MS.normal * 4 },
      );
      // Long enough for the refetch after the last save to land as well.
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, SETTLE_MS.normal)));

      expect(shown.stop()).toEqual(['true', 'false']);
      expect(first).toHaveAttribute('aria-checked', 'true');
    },
    ROUND_TRIPS_MS,
  );

  it(
    'puts every switch back with Reset to default, even right after a change',
    async () => {
      const user = userEvent.setup();
      renderWithQuery(<SettingsScreen initialSection="notifications" />);
      await settle();
      await user.click(toggle('Job matches'));
      await user.click(toggle('Weekly digest'));
      expect(toggle('Job matches')).toHaveAttribute('aria-checked', 'false');

      // Reset while those are still saving: they go out in turn, so it lands last.
      await user.click(screen.getByRole('button', { name: 'Reset to default' }));
      expect(toggle('Job matches')).toHaveAttribute('aria-checked', 'true');
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, SETTLE_MS.normal * 3)));
      expect(mockStore.state.notificationPrefs).toEqual(DEFAULT_NOTIFICATION_PREFS);
      expect(toggle('Job matches')).toHaveAttribute('aria-checked', 'true');
      expect(toggle('Weekly digest')).toHaveAttribute('aria-checked', 'true');
    },
    ROUND_TRIPS_MS,
  );

  it(
    'shows its own loading and error states',
    async () => {
      const loading = renderWithQuery(<NotificationPreferences />);
      expect(screen.queryByRole('region', { name: 'Notification preferences' })).toBeNull();
      loading.unmount();

      renderWithQuery(<NotificationPreferences />, 'error');
      expect(
        await screen.findByText(
          "Couldn't load your notification settings",
          {},
          { timeout: SETTLE_MS.error },
        ),
      ).toBeInTheDocument();
    },
    ROUND_TRIPS_MS,
  );
});
