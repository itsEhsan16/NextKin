import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { resetMockRepos } from '@nextkin/shared/repos';

import { JobBoardsScreen } from '@/features/admin/business/screens/JobBoardsScreen';
import { Toaster } from '@/ui/Toaster';
import { renderWithQuery, SETTLE_MS } from '../../../../testSupport/render';

function WithToaster({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Toaster />
    </>
  );
}

const wait = { timeout: SETTLE_MS.normal * 3 };
const render = (mode?: 'empty' | 'error') =>
  renderWithQuery(
    <WithToaster>
      <JobBoardsScreen />
    </WithToaster>,
    mode,
  );

describe('JobBoardsScreen (toreview §288)', () => {
  beforeEach(() => {
    resetMockRepos();
  });

  it('lists the boards with their last fetch, and switches one off', async () => {
    const user = userEvent.setup();
    render();
    const boards = await screen.findByRole('region', { name: 'Company boards' }, wait);
    const stripe = (await within(boards).findByText('Stripe', {}, wait)).closest('tr')!;
    expect(within(stripe).getByText('Fetched')).toBeInTheDocument();
    const gone = within(boards).getByText('Acme').closest('tr')!;
    expect(within(gone).getByText('Gone')).toBeInTheDocument();
    expect(within(gone).getByText('The board no longer exists (404).')).toBeInTheDocument();

    await user.click(within(stripe).getByRole('switch', { name: 'Stripe on' }));
    expect(await screen.findByText('Stripe switched off', {}, wait)).toBeInTheDocument();
  });

  it('shows what the AI sort filed, what waits and its cost over 30 days (toreview §289)', async () => {
    render();
    expect(await screen.findByText('AI sorting', {}, wait)).toBeInTheDocument();
    expect(
      await screen.findByText(
        'filed by AI · 46 waiting, 112 fit none · $0.02 in 30 days',
        {},
        wait,
      ),
    ).toBeInTheDocument();
  });

  it('shows how many users have stored matches (toreview §290)', async () => {
    render();
    expect(await screen.findByText('Matching', {}, wait)).toBeInTheDocument();
    expect(
      await screen.findByText('users with matches · 21,440 stored, 3 waiting', {}, wait),
    ).toBeInTheDocument();
  });

  it('adds a board, refusing a name that is not from a URL', async () => {
    const user = userEvent.setup();
    render();
    await screen.findByText('Stripe', {}, wait);
    await user.click(screen.getByRole('button', { name: 'Add board' }));
    await user.type(screen.getByRole('textbox', { name: /Board name/ }), 'not a board');
    expect(screen.getByRole('alert')).toHaveTextContent('letters, numbers, dots and dashes');
    await user.clear(screen.getByRole('textbox', { name: /Board name/ }));
    await user.type(screen.getByRole('textbox', { name: /Board name/ }), 'vercel');
    await user.type(screen.getByRole('textbox', { name: /Company/ }), 'Vercel');
    await user.click(screen.getByRole('button', { name: 'Add board' }));
    expect(
      await screen.findByText('Vercel added. Its first fetch runs within a minute.', {}, wait),
    ).toBeInTheDocument();
  });

  it('makes a category from a role nobody covers', async () => {
    const user = userEvent.setup();
    render();
    await user.click(await screen.findByRole('radio', { name: 'Roles with no category' }, wait));
    const gaps = await screen.findByRole('region', { name: 'Roles with no category' }, wait);
    expect(await within(gaps).findByText('Too general', {}, wait)).toBeInTheDocument();
    await user.click(within(gaps).getAllByRole('button', { name: 'Make a category' })[0]!);
    expect(screen.getByRole('textbox', { name: /Role/ })).toHaveValue('Senior Product Manager');
    await user.click(screen.getByRole('button', { name: 'Add category' }));
    expect(await screen.findByText(/Senior Product Manager added/, {}, wait)).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Categories' }));
    const categories = await screen.findByRole('region', { name: 'Categories' }, wait);
    expect(
      await within(categories).findByText('Senior Product Manager', {}, wait),
    ).toBeInTheDocument();
  });

  it('shows the empty and error states', async () => {
    const empty = render('empty');
    expect(await screen.findByText('No company boards', {}, wait)).toBeInTheDocument();
    empty.unmount();
    render('error');
    expect(
      await screen.findByText('Couldn’t load the company boards', {}, wait),
    ).toBeInTheDocument();
  });
});
