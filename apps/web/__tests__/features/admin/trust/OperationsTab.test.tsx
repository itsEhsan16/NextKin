import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { resetMockRepos } from '@nextkin/shared/repos';

import { AdminSettingsScreen } from '@/features/admin/trust/settings/AdminSettingsScreen';
import { renderWithQuery, SETTLE_MS } from '../../../../testSupport/render';

const wait = { timeout: SETTLE_MS.normal * 4 };

async function open() {
  const user = userEvent.setup();
  renderWithQuery(<AdminSettingsScreen />);
  await user.click(screen.getByRole('tab', { name: 'Operations' }));
  return user;
}

describe('Settings › Operations (audit M30)', () => {
  beforeEach(() => {
    resetMockRepos();
  });

  it('turns AI off only after a second confirmation with a reason', async () => {
    const user = await open();
    const card = await screen.findByRole('region', { name: 'AI features' }, wait);
    await user.click(within(card).getByRole('button', { name: 'Turn AI off' }));
    expect(within(card).getByText('On')).toBeInTheDocument();

    const dialog = await screen.findByRole('dialog', { name: 'Turn AI off for everyone?' });
    const confirm = within(dialog).getByRole('button', { name: 'Turn AI off' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Reason/), 'Provider outage');
    await user.click(confirm);
    expect(
      await within(card).findByRole('button', { name: 'Turn AI back on' }, wait),
    ).toBeInTheDocument();
    expect(within(card).getByText('Off')).toBeInTheDocument();
  });

  it('checks the app versions and asks again before saving them', async () => {
    const user = await open();
    const form = await screen.findByRole('form', { name: 'Android versions' }, wait);
    const minimum = within(form).getByLabelText(/Oldest version allowed/);
    const save = within(form).getByRole('button', { name: 'Save Android versions' });
    expect(save).toBeDisabled();

    await user.clear(minimum);
    await user.type(minimum, '1.10.0');
    expect(within(form).getByText(/can’t be newer/)).toBeInTheDocument();
    expect(save).toBeDisabled();

    await user.clear(minimum);
    await user.type(minimum, '1.3.0');
    await user.click(save);
    const dialog = await screen.findByRole('dialog', { name: 'Change the Android versions?' });
    await user.click(within(dialog).getByRole('button', { name: 'Save versions' }));
    await screen.findByDisplayValue('1.3.0', {}, wait);
  });

  it('lists the published legal versions and says what isn’t recorded', async () => {
    await open();
    const card = await screen.findByRole('region', { name: 'Published text' }, wait);
    expect(within(card).getAllByText('Privacy policy')).toHaveLength(2);
    expect(within(card).getByText(/Who accepted which version isn’t recorded/)).toBeInTheDocument();
  });
});
