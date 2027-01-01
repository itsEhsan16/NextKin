import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { repos } from '@nextkin/shared/repos';

import { SharedLinksCard } from '@/features/settings/components/SharedLinksCard';
import { renderWithQuery, SETTLE_MS } from '../../../testSupport/render';

const link = {
  id: 'link-1',
  resumeId: null,
  title: 'Product Designer',
  createdAt: '2026-12-01T10:00:00.000Z',
  revokedAt: null as string | null,
};

describe('SharedLinksCard (audit M16)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('lists the links that still open and stops one', async () => {
    const user = userEvent.setup();
    let links = [link, { ...link, id: 'old', title: 'Stopped', revokedAt: link.createdAt }];
    jest.spyOn(repos.resumes, 'listShareLinks').mockImplementation(async () => links);
    const stop = jest.spyOn(repos.resumes, 'revokeShareLink').mockImplementation(async () => {
      links = [];
    });
    renderWithQuery(<SharedLinksCard />);

    const button = await screen.findByRole('button', { name: 'Stop sharing Product Designer' });
    expect(screen.queryByText('Stopped')).toBeNull();
    await user.click(button);
    expect(stop).toHaveBeenCalledWith('link-1');
    await waitFor(() => expect(screen.queryByText('Shared links')).toBeNull(), {
      timeout: SETTLE_MS.normal,
    });
  });
});
