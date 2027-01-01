import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { mockStore, repos, resetMockRepos } from '@nextkin/shared/repos';

import { ResumeRowMenu } from '@/features/resumes/components/ResumeRowMenu';
import { deliverExport } from '@/lib/deliverExport';
import { renderWithQuery } from '../../../testSupport/render';

/** Word and plain text beside PDF (audit H12), and "Use as base resume" (audit M3). */
const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
jest.mock('@/lib/deliverExport', () => ({ deliverExport: jest.fn() }));

const wait = { timeout: 4000 };
beforeEach(() => {
  resetMockRepos();
  jest.clearAllMocks();
});

async function openMenu(plan: 'free' | 'pro') {
  mockStore.state.subscription = { ...mockStore.state.subscription, plan };
  const list = await repos.resumes.list();
  const resume = list.find((r) => r.docType === 'resume' && !r.isBase && r.status === 'ready')!;
  await repos.resumes.confirmAccuracy(resume.id);
  const user = userEvent.setup();
  renderWithQuery(<ResumeRowMenu resume={resume} />);
  await waitFor(() => undefined);
  await user.click(screen.getByRole('button', { name: /More options/ }));
  return { user, resume };
}

it('downloads plain text on Free', async () => {
  const { user } = await openMenu('free');
  await user.click(await screen.findByRole('menuitem', { name: 'Download plain text' }));
  await waitFor(() => expect(deliverExport).toHaveBeenCalled(), wait);
  expect(jest.mocked(deliverExport).mock.calls[0]?.[0].format).toBe('txt');
});

it('leads Word to the plan on Free, without asking the server', async () => {
  const { user } = await openMenu('free');
  await user.click(await screen.findByRole('menuitem', { name: /Download Word Pro/ }, wait));
  expect(push).toHaveBeenCalledWith(expect.stringMatching(/upgrade|billing/));
  expect(deliverExport).not.toHaveBeenCalled();
});

it('downloads Word on Pro', async () => {
  const { user } = await openMenu('pro');
  await user.click(await screen.findByRole('menuitem', { name: 'Download Word' }, wait));
  await waitFor(() => expect(deliverExport).toHaveBeenCalled(), wait);
  expect(jest.mocked(deliverExport).mock.calls[0]?.[0].format).toBe('docx');
});

it('makes a resume the base', async () => {
  const { user, resume } = await openMenu('free');
  await user.click(await screen.findByRole('menuitem', { name: 'Use as base resume' }));
  await waitFor(
    () => expect(mockStore.state.resumes.find((r) => r.isBase)?.id).toBe(resume.id),
    wait,
  );
});
