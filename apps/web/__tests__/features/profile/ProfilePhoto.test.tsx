import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { repos, resetMockRepos } from '@nextkin/shared/repos';

import { ProfilePhoto } from '@/features/profile/components/ProfilePhoto';
import { squarePhoto } from '@/lib/squarePhoto';
import { Toaster } from '@/ui/Toaster';
import { renderWithQuery } from '../../../testSupport/render';

jest.mock('@/lib/squarePhoto', () => ({ squarePhoto: jest.fn() }));

const picked = new File(['x'], 'me.png', { type: 'image/png' });
const show = () =>
  renderWithQuery(
    <>
      <ProfilePhoto name="George Smith" />
      <Toaster />
    </>,
  );

describe('ProfilePhoto (audit M12)', () => {
  beforeEach(() => {
    resetMockRepos();
    URL.createObjectURL = jest.fn(() => 'blob:photo');
    URL.revokeObjectURL = jest.fn();
  });
  afterEach(() => jest.restoreAllMocks());

  it('sends the chosen picture and lets go of it afterwards', async () => {
    jest.mocked(squarePhoto).mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }));
    const save = jest.spyOn(repos.user, 'updateAvatar');
    show();
    await userEvent.upload(screen.getByLabelText('Profile photo'), picked);
    await waitFor(() => expect(save).toHaveBeenCalledWith('blob:photo'));
    expect(await screen.findByText('Photo updated', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo');
  });

  it('says when the file is not a picture, and sends nothing', async () => {
    jest.mocked(squarePhoto).mockRejectedValue(new Error('not an image'));
    const save = jest.spyOn(repos.user, 'updateAvatar');
    show();
    await userEvent.upload(screen.getByLabelText('Profile photo'), picked);
    expect(await screen.findByText(/couldn’t read that picture/)).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });
});
