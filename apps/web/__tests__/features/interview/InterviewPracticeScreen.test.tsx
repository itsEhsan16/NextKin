import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { resetMockRepos } from '@nextkin/shared/repos';

import { InterviewPracticeScreen } from '@/features/interview/screens/InterviewPracticeScreen';
import { renderWithQuery, SETTLE_MS } from '../../../testSupport/render';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));

const wait = { timeout: SETTLE_MS.normal * 3 };

describe('InterviewPracticeScreen', () => {
  beforeEach(() => {
    resetMockRepos();
  });

  it('narrows to the questions that need work, and opens one from the list', async () => {
    const user = userEvent.setup();
    renderWithQuery(<InterviewPracticeScreen id="int_stripe" />);
    await screen.findByText('Question 1 of 10', {}, wait);
    await user.click(screen.getByRole('tab', { name: 'Needs work' }));
    const list = within(screen.getByRole('list', { name: 'Questions' }));
    expect(list.getAllByRole('button')).toHaveLength(1);
    await user.click(screen.getByRole('tab', { name: 'All' }));
    await user.click(list.getAllByRole('button')[4]!);
    expect(screen.getByText('Question 5 of 10')).toBeInTheDocument();
  });

  it('sends a missing set back to the library', async () => {
    renderWithQuery(<InterviewPracticeScreen id="int_gone" />);
    expect(
      await screen.findByText('This practice set isn’t available', {}, wait),
    ).toBeInTheDocument();
  });

  it('keeps the answer hidden until asked, moves on, and saves a mark', async () => {
    const user = userEvent.setup();
    renderWithQuery(<InterviewPracticeScreen id="int_stripe" />);
    expect(await screen.findByText('Question 1 of 10', {}, wait)).toBeInTheDocument();
    expect(screen.queryByText('Talking points')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show model answer' }));
    expect(screen.getByText('Talking points')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next question' }));
    expect(screen.getByText('Question 2 of 10')).toBeInTheDocument();
    expect(screen.queryByText('Talking points')).toBeNull();
    expect(screen.getByText('3 of 10 marked')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Needs work' }));
    expect(await screen.findByText('4 of 10 marked')).toBeInTheDocument();
  });
});
