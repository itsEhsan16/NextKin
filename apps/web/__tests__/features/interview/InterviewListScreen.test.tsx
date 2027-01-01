import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { repos, resetMockRepos } from '@nextkin/shared/repos';

import { InterviewListScreen } from '@/features/interview/screens/InterviewListScreen';
import { NewInterviewSetScreen } from '@/features/interview/screens/NewInterviewSetScreen';
import { renderWithQuery, SETTLE_MS } from '../../../testSupport/render';

const mockRouter = { push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() };
jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/interview',
}));

const wait = { timeout: SETTLE_MS.normal * 3 };

describe('Interview Prep', () => {
  beforeEach(() => {
    resetMockRepos();
    jest.clearAllMocks();
  });

  it('lists the sets and deletes one only after asking', async () => {
    const user = userEvent.setup();
    const title = (await repos.interview.get('int_stripe')).title;
    renderWithQuery(<InterviewListScreen />);
    expect(await screen.findByRole('link', { name: title }, wait)).toHaveAttribute(
      'href',
      '/interview/int_stripe',
    );
    await user.click(screen.getByRole('button', { name: `Delete ${title}` }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Delete set' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: title })).toBeNull(), wait);
  });

  it('starts a set from a role title, and asks for one that is missing', async () => {
    const user = userEvent.setup();
    const start = jest.spyOn(repos.generations, 'start');
    renderWithQuery(<NewInterviewSetScreen />);
    await user.click(await screen.findByRole('tab', { name: 'By role title' }, wait));
    await user.click(screen.getByRole('button', { name: /Write questions/ }));
    expect(screen.getByText('Add the role title the questions are for.')).toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Role title'), 'Data Engineer');
    await user.click(screen.getByRole('button', { name: /Write questions/ }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalled(), wait);
    expect(start.mock.calls[0]?.[0]).toEqual({ kind: 'interview', title: 'Data Engineer' });
    expect(mockRouter.replace.mock.calls[0]?.[0]).toMatch(/^\/interview\/new\?run=/);
  });

  it('says the cap instead of offering the button for a resume that used it', async () => {
    const used = (await repos.resumes.list()).find((r) => r.docType === 'resume')!.id;
    const set = await repos.interview.get('int_stripe');
    jest.spyOn(repos.interview, 'list').mockResolvedValue([{ ...set, resumeId: used }]);
    renderWithQuery(<NewInterviewSetScreen resumeId={used} />);
    expect(
      await screen.findByText('Free includes one question set per resume.', {}, wait),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Write questions/ })).toBeNull();
  });
});
