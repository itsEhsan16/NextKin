import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { Profile } from '@nextkin/shared/models';
import { repos, resetMockRepos } from '@nextkin/shared/repos';

import { durationLabel } from '@/features/profile/profileLibrary';
import { ProfileScreen } from '@/features/profile/screens/ProfileScreen';
import { renderWithQuery, SETTLE_MS } from '../../../testSupport/render';

const SECTIONS = ['Details', 'About', 'Experience', 'Education', 'Skills', 'Job preferences'];

/** Resolves once the profile has loaded: George's name heads the page. */
const settle = () =>
  screen.findByRole('heading', { name: 'George Smith' }, { timeout: SETTLE_MS.normal * 2 });

const card = (name: string) => screen.getByRole('region', { name });
const rail = () => screen.getByRole('navigation', { name: 'Profile sections' });

/** George's profile with some of it changed, served from the mock. */
async function georgeWith(patch: Partial<Profile>) {
  const george = await repos.profile.getProfile();
  jest.spyOn(repos.profile, 'getProfile').mockResolvedValue({ ...george, ...patch });
}

describe('ProfileScreen', () => {
  beforeEach(() => {
    resetMockRepos();
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('lays the profile out as one page with a section list (toreview §295)', async () => {
    renderWithQuery(<ProfileScreen />);
    expect(screen.getByRole('heading', { level: 1, name: 'Your profile' })).toBeInTheDocument();
    await settle();

    expect(screen.queryByRole('tab')).toBeNull();
    for (const name of ['About', 'Experience', 'Education', 'Skills', 'Job preferences']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    const links = within(rail()).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(SECTIONS);
    expect(within(rail()).getByRole('link', { name: 'Skills' })).toHaveAttribute(
      'href',
      '#profile-skills',
    );
  });

  it('shows the loading state before the mock layer settles', () => {
    renderWithQuery(<ProfileScreen />);
    expect(screen.queryByRole('heading', { name: 'George Smith' })).not.toBeInTheDocument();
  });

  it("puts George's details in one header", async () => {
    renderWithQuery(<ProfileScreen />);
    await settle();

    const header = card('Profile details');
    expect(within(header).getByText('UX Designer')).toBeInTheDocument();
    expect(within(header).getByText('Open to opportunities')).toBeInTheDocument();
    expect(
      within(header).getByText('“Designing human experiences for a better tomorrow.”'),
    ).toBeInTheDocument();
    const facts = within(header).getByRole('list', { name: 'Key facts' });
    for (const fact of ['Bengaluru, India', '3–5 years experience', 'Full-time, Hybrid']) {
      expect(within(facts).getByText(fact)).toBeInTheDocument();
    }
    const contact = within(header).getByRole('list', { name: 'Contact details' });
    for (const line of ['+91 98765 43210', 'george.smith@gmail.com']) {
      expect(within(contact).getByText(line)).toBeInTheDocument();
    }
    expect(
      within(header).getByRole('link', { name: /linkedin\.com\/in\/georgesmith/ }),
    ).toHaveAttribute('href', 'https://linkedin.com/in/georgesmith');
    expect(within(header).getByRole('button', { name: 'Edit profile details' })).toBeEnabled();
    expect(within(header).getByRole('button', { name: 'Edit links' })).toBeEnabled();
  });

  it('shows every section in full, with its edit controls', async () => {
    renderWithQuery(<ProfileScreen />);
    await settle();

    expect(
      within(card('About')).getByText(/^Passionate UX Designer with 4\+ years of experience/),
    ).toBeInTheDocument();

    const experience = card('Experience');
    for (const text of ['Senior Product Designer', 'Google', 'Product Designer', 'Figma']) {
      expect(within(experience).getByText(text)).toBeInTheDocument();
    }
    expect(
      within(experience).getByText(/^Jun 2020 – Dec 2021\s+·\s+1\.5 years$/),
    ).toBeInTheDocument();
    expect(within(experience).getByRole('button', { name: 'Add a role' })).toBeEnabled();

    const education = card('Education');
    expect(within(education).getByText('B.Tech in Design')).toBeInTheDocument();
    expect(within(education).getByText('Anna University')).toBeInTheDocument();

    // All ten, no "+3": the fold starts at 24.
    expect(within(card('Skills')).getAllByRole('listitem')).toHaveLength(10);

    const preferences = card('Job preferences');
    expect(within(preferences).getByText('Product Designer')).toBeInTheDocument();
    expect(within(preferences).getByText('Job type').nextElementSibling).toHaveTextContent(
      'Full-time',
    );
    // Settings' job preferences edit these (toreview §294.7).
    expect(screen.getByRole('link', { name: 'Edit job preferences' })).toHaveAttribute(
      'href',
      '/settings?tab=preferences',
    );
  });

  it("folds a role's bullets until asked", async () => {
    const user = userEvent.setup();
    const george = await repos.profile.getProfile();
    const [first] = george.experiences;
    jest.spyOn(repos.profile, 'getProfile').mockResolvedValue({
      ...george,
      experiences: [{ ...first!, highlights: ['Shipped the design system.', 'Led research.'] }],
    });
    renderWithQuery(<ProfileScreen />);
    await settle();

    const toggle = within(card('Experience')).getByRole('button', { name: /Show details \(2\)/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(card('Experience')).getByText('Led research.')).toBeVisible();
  });

  it('folds a long skills list and says how to trim it', async () => {
    const user = userEvent.setup();
    await georgeWith({ skills: Array.from({ length: 30 }, (_, i) => `Skill ${i + 1}`) });
    renderWithQuery(<ProfileScreen />);
    await settle();

    const skills = card('Skills');
    expect(within(skills).getByText(/A long list blurs your job matches/)).toBeInTheDocument();
    expect(within(skills).getAllByRole('listitem')).toHaveLength(24);
    await user.click(within(skills).getByRole('button', { name: 'Show all 30' }));
    expect(within(skills).getAllByRole('listitem')).toHaveLength(30);
  });

  it('hides the completion card once everything is done', async () => {
    renderWithQuery(<ProfileScreen />);
    await settle();

    expect(screen.queryByRole('region', { name: 'Profile completion' })).toBeNull();
    expect(within(rail()).getByText('Profile complete')).toBeInTheDocument();
    expect(within(rail()).queryByText(/something to add/)).toBeNull();
  });

  it('shows completion and marks the section to fill while something is missing', async () => {
    const user = userEvent.setup();
    const scroll = jest.fn();
    Element.prototype.scrollIntoView = scroll;
    await georgeWith({ bio: undefined });
    renderWithQuery(<ProfileScreen />);
    await settle();

    const completion = await screen.findByRole('region', { name: 'Profile completion' });
    expect(within(rail()).getByRole('link', { name: /^About.*something to add/ })).toBeVisible();
    await user.click(within(completion).getByRole('button', { name: /Complete Profile/ }));
    expect(scroll).toHaveBeenCalled();
    expect(scroll.mock.instances[0]).toBe(document.getElementById('profile-about'));
  });

  it('keeps two AI suggestions under the list', async () => {
    renderWithQuery(<ProfileScreen />);
    await settle();

    const suggestions = card('AI profile suggestions');
    for (const name of [
      'Add 2–3 more skills',
      'Write a stronger summary',
      'View all suggestions',
    ]) {
      expect(within(suggestions).getByRole('link', { name })).toHaveAttribute('href', '/assistant');
    }
    expect(within(suggestions).getAllByRole('link')).toHaveLength(3);
    expect(screen.queryByText('Ready for more opportunities?')).toBeNull();
  });

  it('scrolls to the section it is asked for on arrival', async () => {
    const scroll = jest.fn();
    Element.prototype.scrollIntoView = scroll;
    renderWithQuery(<ProfileScreen initialSection="skills" />);
    await settle();

    await waitFor(() => expect(scroll).toHaveBeenCalled());
    expect(scroll.mock.instances[0]).toBe(document.getElementById('profile-skills'));
  });

  it('shows the page-level error state when the profile fails to load', async () => {
    renderWithQuery(<ProfileScreen />, 'error');

    expect(
      await screen.findByText('Something went wrong', {}, { timeout: SETTLE_MS.error }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('durationLabel', () => {
  it('states a role the way the board does', () => {
    expect(durationLabel(18)).toBe('1.5 years');
    expect(durationLabel(24)).toBe('2 years');
    expect(durationLabel(29)).toBe('2+ years');
    expect(durationLabel(13)).toBe('1+ year');
    expect(durationLabel(8)).toBe('8 months');
  });
});
