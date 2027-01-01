import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { resetMockRepos } from '@nextkin/shared/repos';

import { KbReviewScreen } from '@/features/admin/content/screens/KbReviewScreen';
import { TechnologiesScreen } from '@/features/admin/content/screens/TechnologiesScreen';
import { renderWithQuery, SETTLE_MS } from '../../../../testSupport/render';

jest.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useRouter: () => ({ push: jest.fn() }),
}));

const wait = { timeout: SETTLE_MS.normal * 4 };

describe('Technology KB (Figma 409:1872)', () => {
  beforeEach(() => resetMockRepos());

  it('lists the board’s first page with its sources and statuses', async () => {
    renderWithQuery(<TechnologiesScreen />);
    const table = await screen.findByRole('table', {}, wait);
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    expect(screen.getByText('Showing 10 of 1,284')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 129')).toBeInTheDocument();
    expect(within(table).getAllByText('Needs source')).toHaveLength(1);
    expect(within(table).getByText('Reported')).toBeInTheDocument();
  });

  it('offers no add or import, since the data ships with a release', async () => {
    renderWithQuery(<TechnologiesScreen />);
    await screen.findByRole('table', {}, wait);
    expect(screen.getByText('Read-only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add|Import/ })).not.toBeInTheDocument();
  });

  it('counts each tab by what it lists', async () => {
    const user = userEvent.setup();
    renderWithQuery(<TechnologiesScreen />);
    await screen.findByRole('table', {}, wait);
    await user.click(screen.getByRole('tab', { name: /Review queue/ }));
    expect(await screen.findByText('Showing 10 of 14', {}, wait)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Imports/ }));
    expect(await screen.findByText('Showing 3 of 3', {}, wait)).toBeInTheDocument();
  });
});

describe('KB review queue (Figma 410:1771)', () => {
  beforeEach(() => resetMockRepos());

  it('shows the first change in full, with nothing to approve or reject', async () => {
    renderWithQuery(<KbReviewScreen />);
    expect(
      await screen.findByText('Next.js — release date and latest version', {}, wait),
    ).toBeInTheDocument();
    expect(screen.getByText('Disputed: release date')).toBeInTheDocument();
    expect(screen.getByText('Read-only')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^(Approve|Reject|Edit)/ }),
    ).not.toBeInTheDocument();
  });

  it('opens on the technology a KB row sent it to, and keeps the selection in view', async () => {
    window.history.pushState({}, '', '/admin/technologies/review?tech=Kafka');
    const user = userEvent.setup();
    renderWithQuery(<KbReviewScreen />);
    expect(await screen.findByText('Kafka — latest version', {}, wait)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kafka · latest version/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    window.history.pushState({}, '', '/');
    await user.click(screen.getByRole('button', { name: 'Previous change' }));
    expect(screen.getByRole('button', { name: /Redis · category/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });
});
