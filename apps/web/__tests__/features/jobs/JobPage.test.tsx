import { render, screen } from '@testing-library/react';

import type { Job } from '@nextkin/shared/models';

import { postingOf } from '@nextkin/shared/jobs/posting';

import { JobFactPills } from '@/features/jobs/components/JobFactPills';
import { JobPosting } from '@/features/jobs/components/JobPosting';
import { CompanySection } from '@/features/jobs/components/page/JobSections';
import { MatchCard } from '@/features/jobs/components/page/JobSummary';

/** Redesign R5b: the job page's match card says only what the engine can back. */
const job = (patch: Partial<Job>): Job =>
  ({
    id: 'job_x',
    title: 'Product Designer',
    company: 'Acme',
    location: 'Remote',
    remote: 'remote',
    employmentType: 'full_time',
    experienceLevel: 'mid',
    postedAt: '2026-11-01T00:00:00.000Z',
    source: 'fixture',
    description: '',
    responsibilities: [],
    requirements: [],
    tags: [],
    isSaved: false,
    isPick: false,
    isTodaysPick: false,
    relevanceRank: 1,
    companyIndustry: '',
    companySize: '',
    companyWebsite: '',
    ...patch,
  }) as Job;

const basis = (kind: 'full' | 'snippet') => ({
  kind,
  requiredMet: 3,
  requiredPartial: 0,
  requiredTotal: 4,
  preferredMet: 0,
  preferredTotal: 0,
  method: 'jobmatch-2',
});

describe('MatchCard', () => {
  it('shows the number only when the whole listing was read', () => {
    const { rerender } = render(
      <MatchCard
        job={job({ matchScore: 0.72, matchBand: 'good', matchBasis: basis('full') })}
        profile={undefined}
      />,
    );
    expect(screen.getByText('72')).toBeInTheDocument();
    expect(screen.getByText('Good match')).toBeInTheDocument();

    rerender(
      <MatchCard
        job={job({ matchScore: 0.72, matchBand: 'good', matchBasis: basis('snippet') })}
        profile={undefined}
      />,
    );
    expect(screen.queryByText('72')).toBeNull();
    expect(screen.getByText('Good match')).toBeInTheDocument();
  });

  it('marks each row met or not met, not by word alone', () => {
    render(
      <MatchCard
        job={job({ matchScore: 0.72, matchBand: 'good', matchBasis: basis('full') })}
        profile={undefined}
      />,
    );
    // Requirements 3 of 4: not met.
    expect(screen.getByText('Requirements').nextElementSibling).toHaveTextContent(
      '3 of 4, not met',
    );
  });

  it('links the rubric by name', () => {
    render(
      <MatchCard
        job={job({ matchScore: 0.9, matchBand: 'strong', matchBasis: basis('full') })}
        profile={undefined}
      />,
    );
    expect(screen.getByRole('link', { name: 'How NextKin Score works' })).toHaveAttribute(
      'href',
      '/help',
    );
  });

  it('draws nothing for a job that has not been matched', () => {
    const { container } = render(<MatchCard job={job({})} profile={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('a posting in the employer’s own words (toreview §314)', () => {
  const POSTING = [
    'Acme makes maps.',
    'You join a small team.',
    'What you’ll do',
    '- Ship the web app',
    'Experience:',
    '- Knowledge of CSS',
    '- Backend work',
    'Acme is an equal opportunity employer.',
    'The base pay range is CAD $40 - CAD $45 per hour.',
  ].join('\n');
  const listed = job({ description: POSTING, requirements: ['Knowledge of CSS', 'Backend work'] });

  it('shows every line once, under its own headings, with the legal text last', () => {
    render(
      <JobPosting variant="page" sections={postingOf(listed)} skills={<p>Skills against you</p>} />,
    );
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'What you’ll do',
      'Experience',
      'Pay',
    ]);
    for (const line of ['Acme makes maps.', 'You join a small team.', 'Knowledge of CSS'])
      expect(screen.getAllByText(line)).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Experience' })).toHaveTextContent(
      'Skills against you',
    );
    const legal = screen.getByText('Acme is an equal opportunity employer.');
    expect(
      screen.getByText(/base pay range/).compareDocumentPosition(legal) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('states only the facts the posting states', () => {
    const { rerender } = render(
      <JobFactPills
        job={job({ location: 'Toronto', remote: 'onsite', workplaceUnstated: true })}
      />,
    );
    expect(screen.queryByText('On-site')).toBeNull();
    expect(screen.queryByText(/years/)).toBeNull();
    rerender(
      <JobFactPills
        job={job({
          location: 'Toronto',
          remote: 'hybrid',
          payText: 'CAD $40 - CAD $45 per hour',
          requirements: ['5+ years of experience'],
        })}
      />,
    );
    for (const fact of ['Hybrid', '5+ years', 'CAD $40 - CAD $45 per hour'])
      expect(screen.getByText(fact)).toBeInTheDocument();
  });

  it('gives no tick or cross to what it can’t compare, and no "0 of 0"', () => {
    render(
      <MatchCard
        job={job({
          matchScore: 0.55,
          matchBand: 'fair',
          matchBasis: {
            ...basis('full'),
            requiredMet: 0,
            requiredTotal: 0,
            preferredMet: 6,
            preferredTotal: 11,
          },
        })}
        profile={undefined}
      />,
    );
    expect(screen.queryByText('Requirements')).toBeNull();
    expect(screen.getByText('Skills it mentions').nextElementSibling).toHaveTextContent('6 of 11');
    expect(screen.getByText('Experience level').nextElementSibling?.textContent).toBe('Not stated');
  });

  it('leaves the company out when the listing gives only its name', () => {
    const { container } = render(<CompanySection job={job({})} />);
    expect(container).toBeEmptyDOMElement();
  });
});
