import { describe, expect, it } from 'vitest';
import { LYFT_INTERN } from '../../shared/test/fixtures/lyftIntern';

import { coveredBy, rulesForRole } from '../src/jobs/boards/autoRules';
import { boardsPerRun, prepareBoardJobs } from '../src/jobs/boards/fetchRun';
import { experienceOf, sectionsOf, toNormalizedJob, type StoredBoardJob } from '../src/jobs/boards/listing';
import { countryOf } from '../src/jobs/boards/place';
import { matchCategories, normalizeText } from '../src/jobs/boards/rules';
import { SEED_CATEGORIES } from '../src/jobs/boards/seedCategories';
import { boardOfLink, boardUrl, employmentOf, fromAshby, fromGreenhouse, fromLever, htmlToText, type BoardJob } from '../src/jobs/boards/sources';
import { normalizedJobSchema } from '../src/jobs/types';

/**
 * Job boards (toreview §287, §288): public company boards fetched whole and sorted by rules.
 * No network here; converters read small inline payloads.
 */

const sort = (title: string, description = '') => matchCategories({ title, description }, SEED_CATEGORIES);

describe('sorting a job into the seed categories', () => {
  it('reads Java full stack from the title, and files it as full stack too', () => {
    expect(sort('Java Full Stack Developer')).toEqual(['full-stack', 'java-full-stack', 'software-engineer']);
    expect(sort('Senior Fullstack Engineer (Java + React.js)')).toContain('java-full-stack');
  });

  it('reads Java full stack from a description that lists Java and a frontend framework', () => {
    expect(sort('Senior Software Engineer - Fullstack', 'Experience with Java, Spring Boot, React and TypeScript.')).toContain('java-full-stack');
  });

  it('never reads JavaScript as Java', () => {
    expect(sort('Senior Full-Stack Engineer (TypeScript)', 'JavaScript, TypeScript, React and Node.js.')).not.toContain('java-full-stack');
  });

  it('reads frontend from the title', () => {
    expect(sort('Frontend Engineer')).toEqual(['frontend']);
    expect(sort('Front-End Software Engineer, Consumer')).toEqual(['frontend', 'software-engineer']);
    expect(sort('Senior Web Engineer, Options')).toEqual(['frontend']);
  });

  it('reads frontend from a generic title whose description leads with frontend work', () => {
    expect(sort('Software Engineer', 'Join our front-end team. You know React, TypeScript and CSS.')).toEqual(['frontend', 'software-engineer']);
    expect(sort('Software Engineer', 'Build data pipelines in Go and Kafka.')).toEqual(['software-engineer']);
    expect(sort('Software Engineer, Backend', 'Our front-end team needs you. React, TypeScript.')).toEqual(['software-engineer']);
  });

  it('leaves managers and chip design out of the engineering categories', () => {
    expect(sort('Engineering Manager, Frontend')).toEqual([]);
    expect(sort('Frontend Chip Design Engineer')).toEqual([]);
    expect(sort('Product Designer, Web')).toEqual(['ui-ux-designer']);
  });

  it('files the roles users most want (toreview §291)', () => {
    expect(sort('Senior Machine Learning Engineer, Ads')).toContain('ai-ml-engineer');
    expect(sort('Research Engineer, Post Training')).toContain('ai-ml-engineer');
    expect(sort('Senior Solutions Architect')).toEqual(['cloud-architect']);
    expect(sort('Security Engineer, Detection and Response')).toEqual(['cybersecurity']);
    expect(sort('Senior Data Scientist, Growth')).toEqual(['data-scientist']);
    expect(sort('Staff Data Platform Engineer')).toEqual(['data-engineer']);
    expect(sort('Senior Analytics Engineer')).toEqual(['data-engineer']);
    expect(sort('Senior Site Reliability Engineer')).toEqual(['devops-platform']);
    expect(sort('Staff Product Manager, Payments')).toEqual(['technical-product-manager']);
    expect(sort('Data Analyst, Sales Strategy')).toEqual(['data-analyst']);
    expect(sort('Senior UX Researcher')).toEqual(['ui-ux-designer']);
  });

  it('keeps leaders, support and sellers out of the new categories', () => {
    expect(sort('Director of Product Management')).toEqual([]);
    expect(sort('Head of Security')).toEqual([]);
    expect(sort('Sr. Manager, Solutions Architect')).toEqual([]);
    expect(sort('Data Center Technician')).toEqual([]);
    expect(sort('Recruiting Business Analyst')).toEqual([]);
    expect(sort('Customer Support Engineer')).toEqual([]);
  });

  it('normalizes hyphens and punctuation into whole words', () => {
    expect(normalizeText('Full-Stack (React.js)')).toBe(' full stack react.js ');
  });
});

describe('a category from a desired role', () => {
  it('drops seniority and builds title groups with synonyms', () => {
    const auto = rulesForRole('Senior Data Engineer');
    expect(auto).toMatchObject({ slug: 'data-engineer', label: 'Data Engineer' });
    expect(auto?.rules[0]?.titleGroups).toEqual([['engineer', 'developer', 'engineering', 'programmer'], ['data']]);
    const category = { slug: auto!.slug, rules: auto!.rules };
    expect(matchCategories({ title: 'Staff Data Developer', description: '' }, [category])).toEqual(['data-engineer']);
    expect(matchCategories({ title: 'Director, Data Engineering', description: '' }, [category])).toEqual([]);
  });

  it('keeps a role word out of its own exclusions', () => {
    const auto = rulesForRole('Product Manager');
    expect(auto?.rules[0]?.titleNone).not.toContain('manager');
    expect(matchCategories({ title: 'Senior Product Manager, Growth', description: '' }, [{ slug: auto!.slug, rules: auto!.rules }])).toEqual(['product-manager']);
  });

  it('refuses a role that is only a generic noun', () => {
    expect(rulesForRole('Senior Engineer')).toBeNull();
    expect(rulesForRole('Lead')).toBeNull();
  });

  it('knows when a seed category already covers a role', () => {
    expect(coveredBy('Senior Frontend Developer', SEED_CATEGORIES)).toBe(true);
    expect(coveredBy('Full-Stack Engineer', SEED_CATEGORIES)).toBe(true);
    expect(coveredBy('Data Engineer', SEED_CATEGORIES)).toBe(true);
    expect(coveredBy('Embedded Firmware Engineer', SEED_CATEGORIES)).toBe(false);
  });
});

describe('the country a location names', () => {
  it.each([
    ['San Francisco, CA', 'US'],
    ['New York, NY; Remote (US)', 'US'],
    ['Remote (Canada)', 'CA'],
    ['Berlin, Germany', 'DE'],
    ['Bengaluru', 'IN'],
    ['Bangalore, IN', 'IN'],
    ['London, UK', 'GB'],
    ['Remote - Australia', 'AU'],
    ['Singapore', 'SG'],
  ])('%s → %s', (location, country) => {
    expect(countryOf(location)).toBe(country);
  });

  it('says nothing when unsure', () => {
    expect(countryOf('Remote')).toBeNull();
    expect(countryOf('')).toBeNull();
    expect(countryOf('HQ')).toBeNull();
  });
});

describe('reading each board', () => {
  it('unescapes and strips Greenhouse HTML', () => {
    expect(htmlToText('&lt;p&gt;Build &amp;amp; ship&lt;/p&gt;&lt;ul&gt;&lt;li&gt;React&lt;/li&gt;&lt;/ul&gt;')).toBe('Build & ship\n- React');
  });

  it('reads a Greenhouse job', () => {
    const [j] = fromGreenhouse('acme', {
      jobs: [{ id: 7, title: 'Frontend Engineer', absolute_url: 'https://acme.com/jobs/7', location: { name: 'Remote' }, departments: [{ name: 'Eng' }], first_published: '2026-12-01T00:00:00Z', content: '&lt;p&gt;Hi&lt;/p&gt;' }],
    });
    expect(j).toEqual({ source: 'greenhouse', company: 'acme', id: '7', title: 'Frontend Engineer', department: 'Eng', location: 'Remote', employmentType: 'full_time', applyUrl: 'https://acme.com/jobs/7', postedAt: '2026-12-01T00:00:00Z', description: 'Hi' });
  });

  it('reads a Lever posting with its lists and commitment', () => {
    const [j] = fromLever('acme', [
      { id: 'a1', text: 'Full Stack Engineer', hostedUrl: 'https://jobs.lever.co/acme/a1', categories: { team: 'Eng', location: 'NYC', commitment: 'Contract' }, workplaceType: 'remote', createdAt: Date.UTC(2026, 11, 1), descriptionPlain: 'About', lists: [{ text: 'You have', content: '<li>Java</li>' }], additionalPlain: 'Perks' },
    ]);
    expect(j).toMatchObject({ source: 'lever', id: 'a1', department: 'Eng', location: 'NYC', remote: true, employmentType: 'contract', postedAt: '2026-12-01T00:00:00.000Z' });
    expect(j?.description).toBe('About\nYou have\n- Java\nPerks');
  });

  it('reads an Ashby job', () => {
    const [j] = fromAshby('acme', { jobs: [{ id: 'x', title: 'Software Engineer', department: 'Eng', location: 'SF', isRemote: false, employmentType: 'PartTime', jobUrl: 'https://jobs.ashbyhq.com/acme/x', publishedAt: '2026-12-01', descriptionPlain: 'Text' }] });
    expect(j).toMatchObject({ source: 'ashby', id: 'x', employmentType: 'part_time', applyUrl: 'https://jobs.ashbyhq.com/acme/x' });
    // Not remote may still be hybrid: only "OnSite" says on site (toreview §314).
    expect(j).not.toHaveProperty('remote');
    expect(fromAshby('acme', { jobs: [{ id: 'x', title: 'E', isRemote: false, workplaceType: 'OnSite' }] })[0]).toMatchObject({ remote: false });
  });

  it('reads interns and contracts from the title when the board gives no field', () => {
    expect(employmentOf(undefined, 'Software Engineer Intern, Frontend')).toBe('internship');
    expect(employmentOf(undefined, 'Frontend Engineer (Contract)')).toBe('contract');
  });

  it('builds each board URL and finds the board behind a job link', () => {
    expect(boardUrl({ source: 'greenhouse', token: 'acme' })).toBe('https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true');
    expect(boardUrl({ source: 'lever', token: 'acme' })).toBe('https://api.lever.co/v0/postings/acme?mode=json');
    expect(boardUrl({ source: 'ashby', token: 'acme' })).toBe('https://api.ashbyhq.com/posting-api/job-board/acme');
    expect(boardOfLink('https://boards.greenhouse.io/stripe/jobs/123')).toEqual({ source: 'greenhouse', token: 'stripe' });
    expect(boardOfLink('https://job-boards.greenhouse.io/embed/job_app?for=figma&token=1')).toEqual({ source: 'greenhouse', token: 'figma' });
    expect(boardOfLink('https://jobs.lever.co/palantir/abc-def')).toEqual({ source: 'lever', token: 'palantir' });
    expect(boardOfLink('https://jobs.ashbyhq.com/ramp/123')).toEqual({ source: 'ashby', token: 'ramp' });
    expect(boardOfLink('https://www.linkedin.com/jobs/view/1')).toBeNull();
  });
});

const boardJob = (over: Partial<BoardJob>): BoardJob => ({ source: 'greenhouse', company: 'acme', id: '1', title: 'Frontend Engineer', location: 'Berlin, Germany', applyUrl: 'https://acme.com/jobs/1', description: 'Build UIs.', ...over });

describe('what a fetch keeps', () => {
  it('keeps only jobs in a category, once per apply link, with their country', () => {
    const rows = prepareBoardJobs(
      [
        boardJob({}),
        boardJob({ id: '2', applyUrl: 'https://acme.com/jobs/1?utm_source=x' }),
        boardJob({ id: '3', title: 'Account Executive', applyUrl: 'https://acme.com/jobs/3' }),
        boardJob({ id: '4', applyUrl: 'not a url' }),
      ],
      SEED_CATEGORIES,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sourceJobId: '1', country: 'DE', categories: ['frontend'] });
  });

  it('spreads the boards over the cycle', () => {
    expect(boardsPerRun(50, 12)).toBe(3);
    expect(boardsPerRun(3000, 12)).toBe(7);
  });
});

const stored = (over: Partial<StoredBoardJob> = {}): StoredBoardJob => ({
  source_job_id: '1',
  apply_url: 'https://acme.com/jobs/1',
  apply_url_hash: 'a'.repeat(64),
  title: 'Senior Frontend Engineer',
  department: 'Engineering',
  location: 'Remote',
  country: null,
  remote: null,
  employment_type: 'full_time',
  description: 'About us\nWe build.\nWhat you will do\n- Build React apps for millions\nRequirements\n- 5+ years of React and TypeScript\nBenefits\n- Health',
  categories: ['frontend'],
  posted_at: null,
  first_seen_at: new Date('2026-12-10T00:00:00Z'),
  company_name: 'Acme',
  source: 'greenhouse',
  token: 'acme',
  ...over,
});

describe('a stored board job as a listing', () => {
  it('is a valid normalized job with its sections, skills and attribution', () => {
    const job = toNormalizedJob(stored(), 0);
    expect(normalizedJobSchema.safeParse(job).success).toBe(true);
    expect(job).toMatchObject({ provider: 'boards', country: 'ZZ', workplaceUnstated: true, experienceLevel: 'senior', descriptionKind: 'full', attribution: { label: 'Acme' } });
    expect(job.requirements).toEqual(['5+ years of React and TypeScript']);
    expect(job.responsibilities).toEqual(['Build React apps for millions']);
    expect(job.requiredSkills).toEqual(expect.arrayContaining(['React', 'TypeScript']));
  });

  it('reads seniority from the title', () => {
    expect(experienceOf('Software Engineer Intern')).toBe('entry');
    expect(experienceOf('Principal Engineer')).toBe('lead');
    expect(experienceOf('Staff Frontend Engineer')).toBe('senior');
    expect(experienceOf('Frontend Engineer')).toBe('mid');
  });

  it('finds no sections in a description without headings', () => {
    expect(sectionsOf('Just a paragraph about the job.')).toMatchObject({ requirements: [], preferred: [], responsibilities: [], benefits: [] });
  });

  it('says what the posting says: pay, hybrid, its skills and benefits, and nothing it does not (toreview §314)', () => {
    const job = toNormalizedJob(stored({ title: 'Software Engineer Intern, Fullstack', department: 'Early Talent', location: 'Toronto, Canada', country: 'CA', description: LYFT_INTERN, apply_url: 'https://app.careerpuck.com/job-board/lyft/job/1' }), 0);
    expect(normalizedJobSchema.safeParse(job).success).toBe(true);
    expect(job).toMatchObject({ remote: 'hybrid', payText: 'CAD $40 - CAD $45 per hour', companyProfile: { website: '' } });
    expect(job.workplaceUnstated).toBeUndefined();
    // Canadian dollars are not a currency the pay filter knows: shown as written, never as US dollars.
    expect(job.salary).toBeUndefined();
    expect(job.requirements).toHaveLength(22);
    expect(job.responsibilities).toHaveLength(6);
    expect(job.benefits).toHaveLength(3);
    expect(job.tags).toEqual(expect.arrayContaining(['Python', 'JavaScript', 'React', 'TypeScript']));
    expect(job.tags).not.toContain('Early Talent');
  });

  it('keeps a skill said to be a plus out of the required ones', () => {
    const job = toNormalizedJob(stored({ description: 'Requirements\n- Experience with React\n- Experience with Go is a plus\nBonus points\n- GraphQL' }), 0);
    expect(job.requiredSkills).toEqual(['React']);
    expect(job.preferredSkills).toEqual(expect.arrayContaining(['Go', 'GraphQL']));
    expect(job.requirements).toEqual(['Experience with React', 'Experience with Go is a plus']);
  });
});
