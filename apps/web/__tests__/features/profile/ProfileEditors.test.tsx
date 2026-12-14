import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { DocumentContent } from '@nextkin/shared/models';
import { repos, resetMockRepos } from '@nextkin/shared/repos';

import { ProfileScreen } from '@/features/profile/screens/ProfileScreen';
import { normaliseUrl } from '@/features/profile/components/edit/LinksDialog';
import { renderWithQuery, SETTLE_MS } from '../../../testSupport/render';

/** The editors behind the Profile cards' Edit buttons (toreview §294.7). */

const settle = () =>
  screen.findByRole('heading', { name: 'George Smith' }, { timeout: SETTLE_MS.normal * 2 });

describe('profile editors', () => {
  beforeEach(() => {
    resetMockRepos();
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('removes a skill and saves the whole list', async () => {
    const user = userEvent.setup();
    const update = jest.spyOn(repos.profile, 'updateSkills');
    renderWithQuery(<ProfileScreen />);
    await settle();

    await user.click(screen.getByRole('button', { name: 'Edit skills' }));
    const dialog = await screen.findByRole('dialog', { name: 'Skills' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove Figma' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    const saved = update.mock.calls[0]![0];
    expect(saved).not.toContain('Figma');
    expect(saved).toContain('Design Systems');
  });

  it("offers the base resume's own skills, and writes nothing until Save", async () => {
    const user = userEvent.setup();
    jest
      .spyOn(repos.profile, 'getResumeSync')
      .mockResolvedValue({ state: 'current', resumeId: 'base-1', versionId: 'v1' });
    jest
      .spyOn(repos.resumes, 'getContent')
      .mockResolvedValue({ skills: ['React', 'Node.js', 'react'] } as unknown as DocumentContent);
    const update = jest.spyOn(repos.profile, 'updateSkills');
    renderWithQuery(<ProfileScreen />);
    await settle();

    await user.click(screen.getByRole('button', { name: 'Edit skills' }));
    const dialog = await screen.findByRole('dialog', { name: 'Skills' });
    await user.click(
      await within(dialog).findByRole('button', { name: "Keep only my base resume's skills" }),
    );
    const list = within(dialog).getByRole('list', { name: 'Your skills' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['react', 'Node.js']);
    expect(update).not.toHaveBeenCalled();
  });

  it('asks before deleting a role', async () => {
    const user = userEvent.setup();
    const remove = jest.spyOn(repos.profile, 'removeExperience');
    renderWithQuery(<ProfileScreen />);
    await settle();

    await user.click(screen.getByRole('button', { name: 'Edit experience' }));
    const dialog = await screen.findByRole('dialog', { name: 'Experience' });
    const [first] = within(dialog).getAllByRole('button', { name: /^Delete / });
    await user.click(first!);
    const ask = await screen.findByRole('dialog', { name: 'Delete this role?' });
    expect(remove).not.toHaveBeenCalled();
    await user.click(within(ask).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
  });

  it('reads a typed link as a web address', () => {
    expect(normaliseUrl('linkedin.com/in/you')).toBe('https://linkedin.com/in/you');
    expect(normaliseUrl('https://example.com/')).toBe('https://example.com');
    expect(normaliseUrl('not a link')).toBeNull();
  });
});
