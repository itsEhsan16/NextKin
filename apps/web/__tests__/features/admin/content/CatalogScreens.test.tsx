import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { resetMockRepos } from '@nextkin/shared/repos';

import { RubricScreen } from '@/features/admin/content/screens/RubricScreen';
import { SkillsScreen } from '@/features/admin/content/screens/SkillsScreen';
import { TemplatesScreen } from '@/features/admin/content/screens/TemplatesScreen';
import { renderWithQuery, SETTLE_MS } from '../../../../testSupport/render';

jest.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useRouter: () => ({ push: jest.fn() }),
}));

const wait = { timeout: SETTLE_MS.normal * 4 };

describe('Skills & aliases (Figma 406:1829)', () => {
  beforeEach(() => resetMockRepos());

  it('lists Cloud & DevOps and offers no change, since the list ships with a release', async () => {
    renderWithQuery(<SkillsScreen />);

    const table = await screen.findByRole('table', {}, wait);
    expect(within(table).getByText('Kubernetes')).toBeInTheDocument();
    expect(await screen.findByText('Cloud & DevOps · 412 skills', {}, wait)).toBeInTheDocument();
    expect(screen.getByText('Read-only')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^(Add|Map|Merge|Dismiss|Edit)/ }),
    ).not.toBeInTheDocument();
  });
});

describe('Templates (Figma 407:1841)', () => {
  beforeEach(() => resetMockRepos());

  it('shows each template’s state with no switch that would do nothing', async () => {
    renderWithQuery(<TemplatesScreen />);

    expect(await screen.findByText('In use by 8,214 resumes', {}, wait)).toBeInTheDocument();
    expect(screen.getByText('Read-only')).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Preview|Add|Upload/ })).not.toBeInTheDocument();
  });
});

describe('ATS rubric (Figma 408:3123)', () => {
  beforeEach(() => resetMockRepos());

  it('shows v4’s changes against v3 and holds it until sign-off', async () => {
    const user = userEvent.setup();
    renderWithQuery(<RubricScreen />);

    expect(await screen.findByText('Criteria · v4 draft', {}, wait)).toBeInTheDocument();
    expect(screen.getByText('Weights total 100%')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'v3 → v4' })).toBeInTheDocument();
    expect(screen.getAllByText('unchanged')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Publish v4' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publish rubric v4?' });
    expect(within(dialog).getByText(/admin sign-off is still pending/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Publish v4' })).toBeDisabled();
  });

  it('compares v3 with v4 weight by weight, and names the draft when viewing v1', async () => {
    const user = userEvent.setup();
    renderWithQuery(<RubricScreen />);

    await user.click(await screen.findByRole('button', { name: 'Compare versions' }, wait));
    const dialog = await screen.findByRole('dialog', { name: 'v3 against v4' });
    expect(within(dialog).getByRole('columnheader', { name: 'v3' })).toBeInTheDocument();
    expect(within(dialog).getByRole('columnheader', { name: 'v4' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('radio', { name: /v1/ }));
    expect(await screen.findByText('Rationale & evidence · v4 draft')).toBeInTheDocument();
  });
});
