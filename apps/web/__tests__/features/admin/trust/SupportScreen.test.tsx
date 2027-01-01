import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ADMIN_ROLE_PERMISSIONS } from '@nextkin/shared/models';
import { resetMockRepos } from '@nextkin/shared/repos';

import { navFor } from '@/features/admin/shell/adminNav';
import { SupportScreen } from '@/features/admin/trust/support/SupportScreen';
import { renderWithQuery, SETTLE_MS } from '../../../../testSupport/render';

const wait = { timeout: SETTLE_MS.normal * 4 };

describe('SupportScreen (audit A4)', () => {
  beforeEach(() => {
    resetMockRepos();
  });

  it('lists the open tickets, and the closed ones on their tab', async () => {
    const user = userEvent.setup();
    renderWithQuery(<SupportScreen />);
    expect(await screen.findByText(/downloads as a blank page/, {}, wait)).toBeInTheDocument();
    expect(screen.queryByText(/sort saved jobs/)).not.toBeInTheDocument();
    // The list never shows an address; opening a ticket does.
    expect(screen.queryByText(/priya@/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /Closed/ }));
    expect(await screen.findByText(/sort saved jobs/, {}, wait)).toBeInTheDocument();
  });

  it('replies to a ticket, then closes and reopens it', async () => {
    const user = userEvent.setup();
    renderWithQuery(<SupportScreen />);
    await user.click(
      await screen.findByRole('button', { name: /downloads as a blank page/ }, wait),
    );
    const send = await screen.findByRole('button', { name: 'Send reply' }, wait);
    expect(screen.getByText('priya@example.test')).toBeInTheDocument();
    expect(send).toBeDisabled();

    await user.type(screen.getByLabelText(/Reply/), 'Fixed today.');
    await user.click(send);
    const replies = await screen.findByRole('list', { name: 'Replies' }, wait);
    expect(within(replies).getByText('Fixed today.')).toBeInTheDocument();
    expect(within(replies).getByText(/Email on its way/)).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Close ticket' }, wait));
    // A closed ticket takes no reply until it is reopened.
    await user.click(await screen.findByRole('button', { name: 'Reopen ticket' }, wait));
    expect(await screen.findByRole('button', { name: 'Close ticket' }, wait)).toBeInTheDocument();
  }, 20_000);

  it('says when nobody is waiting', async () => {
    renderWithQuery(<SupportScreen />, 'empty');
    await waitFor(() => expect(screen.getByText('No open tickets')).toBeInTheDocument(), wait);
  });

  it('is in the sidebar for support and admins, not for a curator', () => {
    const has = (role: keyof typeof ADMIN_ROLE_PERMISSIONS) =>
      navFor(ADMIN_ROLE_PERMISSIONS[role])
        .flatMap((group) => group.items)
        .some((item) => item.key === 'support');
    expect([has('support'), has('admin'), has('super_admin'), has('curator')]).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });
});
