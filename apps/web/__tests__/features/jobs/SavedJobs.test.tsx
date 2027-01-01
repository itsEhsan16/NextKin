import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { mockStore, repos, resetMockRepos } from '@nextkin/shared/repos';

import { JobsScreen } from '@/features/jobs/screens/JobsScreen';
import { renderWithQuery } from '../../../testSupport/render';

/** Jobs → Saved (audit H14): everything saved, closed listings too, removed by the same bookmark. */
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const wait = { timeout: 4000 };
jest.setTimeout(20_000);
const cards = () => screen.queryAllByRole('button', { name: /, saved/ });

beforeEach(() => resetMockRepos());

it('lists the saved jobs, marks a closed one, and lets it go', async () => {
  const saved = await repos.jobs.listSaved();
  expect(saved.length).toBeGreaterThan(1);
  const applied = new Set(mockStore.state.applications.map((a) => a.jobId));
  const closed = saved.find((job) => !applied.has(job.id))!;
  const row = mockStore.state.jobs.find((job) => job.id === closed.id);
  if (row) row.unavailable = true;

  const user = userEvent.setup();
  renderWithQuery(<JobsScreen />);
  await user.click(await screen.findByRole('tab', { name: 'Saved' }));
  expect(await screen.findByText(`${saved.length} saved jobs`, {}, wait)).toBeInTheDocument();
  expect(cards()).toHaveLength(saved.length);
  expect(screen.queryByRole('searchbox')).toBeNull();

  const card = screen.getByRole('button', {
    name: (name) => name.startsWith(`${closed.title} at ${closed.company}`) && /closed/.test(name),
  });
  const body = within(card.parentElement as HTMLElement);
  expect(body.getByText('Closed')).toBeInTheDocument();
  await user.click(card);
  expect(await screen.findByRole('button', { name: 'Listing closed' }, wait)).toBeDisabled();

  await user.click(body.getByRole('button', { name: /^(save|unsave|remove)/i }));
  await waitFor(() => expect(cards()).toHaveLength(saved.length - 1), wait);
});

it('says how to save when there is nothing saved', async () => {
  const user = userEvent.setup();
  renderWithQuery(<JobsScreen initialView="saved" />, 'empty');
  await user.click(await screen.findByRole('button', { name: 'Browse jobs' }, wait));
  expect(screen.getByRole('tab', { name: 'All jobs' })).toHaveAttribute('aria-selected', 'true');
});
