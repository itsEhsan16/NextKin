import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ApplicationWithJob } from '@nextkin/shared/models';
import { mockStore, repos, resetMockRepos } from '@nextkin/shared/repos';

import { FollowUp } from '@/features/applications/components/FollowUp';
import { InterviewDay } from '@/features/applications/components/InterviewDay';
import { ResumeSent } from '@/features/applications/components/ResumeSent';
import { Toaster } from '@/ui/Toaster';
import { renderWithQuery, SETTLE_MS } from '../../../testSupport/render';

const WAIT = { timeout: SETTLE_MS.normal };

/** The first sample application, changed as each case needs. */
async function rowWith(
  patch: Partial<ApplicationWithJob['application']> = {},
): Promise<ApplicationWithJob> {
  const [row] = await repos.jobs.listApplications();
  const {
    resumeId: _resume,
    interviewAt: _day,
    checkedAt: _said,
    ...application
  } = row!.application;
  return { job: row!.job, application: { ...application, ...patch } };
}

describe('what only the candidate knows about an application', () => {
  beforeEach(() => resetMockRepos());
  afterEach(() => jest.restoreAllMocks());

  it('saves the interview date as the moment it is, and can take it back (audit M4)', async () => {
    const user = userEvent.setup();
    const save = jest.spyOn(repos.jobs, 'updateApplicationStatus');
    const row = await rowWith({ status: 'interview', interviewAt: '2027-03-04T09:30:00.000Z' });
    renderWithQuery(<InterviewDay application={row.application} />);

    const field = screen.getByLabelText('Interview date and time');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    await user.clear(field);
    await user.type(field, '2027-03-05T14:15');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(save).toHaveBeenLastCalledWith(
      row.application.id,
      'interview',
      new Date('2027-03-05T14:15').toISOString(),
    );
  });

  it('suggests the resume made for the job, and records it only on a yes (audit M6)', async () => {
    const user = userEvent.setup();
    const save = jest.spyOn(repos.jobs, 'setApplicationResume');
    const row = await rowWith();
    const made = mockStore.state.resumes.find((r) => r.docType === 'resume')!;
    made.targetCompany = row.job.company;
    made.targetRole = row.job.title;
    made.updatedAt = '2099-01-01T00:00:00.000Z';
    renderWithQuery(<ResumeSent row={row} />);

    expect(await screen.findByText(`Was it ${made.title}?`, {}, WAIT)).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Yes' }));
    expect(save).toHaveBeenCalledWith(row.application.id, made.id);
  });

  it('takes "No news yet" as an answer once a follow-up is due (audit L1)', async () => {
    const user = userEvent.setup();
    const answer = jest.spyOn(repos.jobs, 'checkInApplication');
    const longAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    const row = await rowWith({ status: 'applied', appliedAt: longAgo });
    renderWithQuery(
      <>
        <FollowUp row={row} />
        <Toaster />
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'No news yet' }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith(row.application.id));
  });

  it('asks for no news the day after applying', async () => {
    const row = await rowWith({
      status: 'applied',
      appliedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    });
    renderWithQuery(<FollowUp row={row} />);
    expect(screen.queryByRole('button', { name: 'No news yet' })).toBeNull();
  });
});
