import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { resetMockRepos } from '@nextkin/shared/repos';

import { chartCeiling, comparedLine } from '@/features/insights/insightsLibrary';
import { InsightsScreen } from '@/features/insights/screens/InsightsScreen';
import { renderWithQuery, SETTLE_MS } from '../../../testSupport/render';

const wait = { timeout: SETTLE_MS.normal * 3 };
const card = (name: string) => within(screen.getByRole('region', { name }));

describe('InsightsScreen (461:14)', () => {
  beforeEach(() => {
    resetMockRepos();
  });

  it('counts what the account did, and claims nothing else', async () => {
    renderWithQuery(<InsightsScreen />);
    await screen.findByRole('region', { name: 'Jobs analyzed' }, wait);

    expect(card('Jobs analyzed').getByText('24')).toBeInTheDocument();
    expect(card('Jobs analyzed').getByText('4 more than the 30 days before')).toBeInTheDocument();
    expect(card('Average ATS score').getByText('Across 10 resumes scored')).toBeInTheDocument();
    expect(card('Where they stand').getByLabelText('Offer: 1 of 12')).toBeInTheDocument();
    expect(card('Skills your jobs ask for').getByText('22 of 24')).toBeInTheDocument();
    expect(card('Roles you applied for').getByText('Product Researcher')).toBeInTheDocument();
    // The old page's invented claims (audit C2).
    expect(screen.queryByText(/%|more likely|average!|match your profile best/)).toBeNull();
  });

  it('switches the window', async () => {
    const user = userEvent.setup();
    renderWithQuery(<InsightsScreen />);
    await screen.findByRole('region', { name: 'Jobs analyzed' }, wait);

    await user.click(screen.getByRole('button', { name: 'Insights window: Last 30 days' }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Last 90 days' }));
    expect(await card('Jobs analyzed').findByText('58', {}, wait)).toBeInTheDocument();
  });

  it('compares in plain counts and draws whole-number gridlines', () => {
    expect(comparedLine({ value: 2, previous: 5 }, '7d')).toBe('3 fewer than the 7 days before');
    expect(comparedLine({ value: 5, previous: 5 }, '90d')).toBe('Same as the 90 days before');
    expect([0, 1, 12, 31, 5000].map(chartCeiling)).toEqual([3, 3, 12, 45, 6000]);
  });
});
