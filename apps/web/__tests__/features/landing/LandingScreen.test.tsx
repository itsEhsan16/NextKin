import { fireEvent, render, screen, within } from '@testing-library/react';

import { plansFixture } from '@nextkin/shared/mock/fixtures';

import { LandingScreen } from '@/features/landing/LandingScreen';

// Lenis ships ESM only; smooth scrolling is off in this test anyway (matchMedia never matches).
jest.mock('lenis', () => jest.fn());

// jsdom's matchMedia (jest.setup.ts) never matches, so every GSAP animation and Lenis stay off:
// this renders the page exactly as a reduced-motion visitor (or a crawler) gets it.

describe('LandingScreen', () => {
  it('renders the board’s sections in their final state', () => {
    render(<LandingScreen />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Every resume, written honestly for the job you want.',
    );
    for (const id of ['top', 'how', 'proof', 'score', 'pricing', 'faq']) {
      expect(document.getElementById(id)).not.toBeNull();
    }
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('points the nav at in-page sections and the app’s sign-up', () => {
    render(<LandingScreen />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    for (const href of ['#how', '#proof', '#pricing', '#faq']) {
      expect(nav.querySelector(`a[href="${href}"]`)).not.toBeNull();
    }
    expect(nav.querySelector('a[href="/sign-up"]')).not.toBeNull();
  });

  it('switches the Pro price between monthly and annual billing', () => {
    render(<LandingScreen />);
    const pricing = document.getElementById('pricing')!;
    expect(within(pricing).getByText('$19')).toBeInTheDocument();
    expect(
      within(pricing).getAllByText('Pro isn’t on sale yet. Start on Free.')[0],
    ).toBeInTheDocument();

    fireEvent.click(within(pricing).getByRole('radio', { name: /Annually/ }));
    expect(within(pricing).getByRole('radio', { name: /Annually/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(pricing).getByText('$109')).toBeInTheDocument();
    expect(within(pricing).getByText('per year')).toBeInTheDocument();
    // Nothing says it can be bought before it can (`toreview.md` §321).
    expect(within(pricing).queryByRole('link', { name: /Upgrade to Pro/ })).toBeNull();
    expect(within(pricing).queryByText(/waitlist/i)).toBeNull();
    expect(within(pricing).queryByText('$19')).toBeNull();

    fireEvent.click(within(pricing).getByRole('radio', { name: 'Monthly' }));
    expect(within(pricing).getByText('$19')).toBeInTheDocument();
  });

  it('shows the prices the plans have', () => {
    render(<LandingScreen />);
    const pricing = document.getElementById('pricing')!;
    const price = (id: string) => `$${plansFixture.find((plan) => plan.id === id)!.price.amount}`;
    expect(within(pricing).getByText(price('pro_monthly'))).toBeInTheDocument();
    fireEvent.click(within(pricing).getByRole('radio', { name: /Annually/ }));
    expect(within(pricing).getByText(price('pro_annual'))).toBeInTheDocument();
  });

  it('marks itself a public page, so a background 401 never sends a visitor to sign-in', () => {
    // On nextkin.ai the landing page sits at `/`, which the sign-in redirect can't tell from the
    // app's Home by path alone (src/lib/dataSource.ts).
    render(<LandingScreen />);
    expect(document.querySelector('[data-public-page]')).not.toBeNull();
  });

  it('claims only what the product does', () => {
    render(<LandingScreen />);
    expect(document.body).not.toHaveTextContent(/never adds a skill|DOCX export|template library/i);
  });

  it('names the job boards and deals the one resume out to six of them', () => {
    render(<LandingScreen />);
    const boards = document.getElementById('job-boards')!;
    for (const name of ['Greenhouse', 'Lever', 'Workday', 'Wellfound']) {
      expect(within(boards).getAllByText(name).length).toBeGreaterThan(0);
    }
    // These refuse to be read, so they are never shown as sites a link works from.
    for (const name of ['LinkedIn', 'Indeed', 'Naukri', 'Glassdoor']) {
      expect(within(boards).queryByText(name)).toBeNull();
    }
    expect(document.querySelectorAll('[data-deal-job]')).toHaveLength(6);
    expect(document.querySelectorAll('[data-deal-job] img')).toHaveLength(6);
    expect(screen.getByText(/sent ·/).textContent).toMatch(/40\s*sent · 0 replies/);
  });

  it('pins the Basis tag above the Match overview’s current bar', () => {
    render(<LandingScreen />);
    const tag = document.querySelector('[data-score-tag]')!;
    expect(tag).not.toBeNull();
    expect(tag.textContent).toContain('18 of 21 found');
  });

  it('labels the job-link field', () => {
    render(<LandingScreen />);
    expect(screen.getByLabelText('Job link')).toBeInTheDocument();
  });

  // Google Play and Apple check this page when they verify the organization's website (§300).
  it('names the company, gives a real contact and has no dead or placeholder links', () => {
    render(<LandingScreen />);
    const footer = screen.getByRole('contentinfo');
    expect(footer).toHaveTextContent(`© ${new Date().getFullYear()} Nextkinlife LLC`);
    expect(document.body).not.toHaveTextContent(/placeholder/i);
    expect(document.querySelectorAll('a[href="#"]')).toHaveLength(0);
    expect(document.getElementById('contact')).toHaveTextContent('support@nextkin.ai');
    expect(within(footer).getByRole('link', { name: 'Contact' })).toHaveAttribute(
      'href',
      '#contact',
    );
    expect(within(footer).getByRole('link', { name: 'Delete your account' })).toHaveAttribute(
      'href',
      '/account-deletion',
    );
  });
});
