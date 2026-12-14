import { describe, expect, it } from 'vitest';

import { toNormalizedJob, type StoredBoardJob } from '../src/jobs/boards/listing';
import { SEED_CATEGORIES } from '../src/jobs/boards/seedCategories';
import { capPerCompany, categoriesFor, dedupeBy, fingerprintOf } from '../src/jobs/matching/candidates';
import { contextFromFacts, matchRequirements, scoreFromRequirements, scoreMatch } from '../src/jobs/matchScore';
import type { FactsSnapshot } from '../src/pipeline/facts';

/**
 * Per-user matching (toreview §290): the job half of the score read once, the categories a user is
 * compared in, what forces a full rescore, and the serving helpers. No database here.
 */

const NOW = new Date('2026-12-14T12:00:00Z');

function snapshot(over: { skills?: string[]; roleSkills?: string[]; title?: string } = {}): FactsSnapshot {
  return {
    facts: {
      skills: over.skills ?? ['React', 'TypeScript', 'CSS'],
      roles: [
        {
          id: 'r1',
          company: 'Acme',
          title: over.title ?? 'Frontend Engineer',
          start: { year: 2021, month: 1 },
          end: null,
          responsibilities: ['Built React and TypeScript interfaces used by thousands of customers.'],
          skills: over.roleSkills ?? ['React', 'TypeScript'],
        },
      ],
      education: [],
      certifications: [],
      projects: [],
    },
    contact: { email: true, phone: false, location: true },
  };
}

function job(title: string, description: string, company = 'Stripe'): StoredBoardJob {
  return {
    source_job_id: title,
    apply_url: `https://boards.example/${encodeURIComponent(title)}`,
    apply_url_hash: 'a'.repeat(64),
    title,
    department: null,
    location: 'Remote',
    country: 'US',
    remote: true,
    employment_type: 'full_time',
    description,
    categories: ['frontend'],
    posted_at: NOW,
    first_seen_at: NOW,
    company_name: company,
    source: 'greenhouse',
    token: 'stripe',
  };
}

const FRONTEND = job(
  'Frontend Engineer',
  'Requirements:\n- 3+ years of React\n- TypeScript\n- CSS\nNice to have:\n- GraphQL',
);

describe('reading a job once', () => {
  it('scores the same from stored requirements as from the listing', () => {
    const ctx = contextFromFacts(snapshot(), NOW);
    const listing = toNormalizedJob(FRONTEND, 0);
    const requirements = JSON.parse(JSON.stringify(matchRequirements(listing))) as ReturnType<typeof matchRequirements>;
    expect(scoreFromRequirements(requirements, listing, ctx)).toEqual(scoreMatch(listing, ctx));
    expect(scoreMatch(listing, ctx)?.sortKey).toBeGreaterThan(0);
  });

  it('gives no match to an empty profile', () => {
    const empty: FactsSnapshot = { facts: { skills: [], roles: [], education: [], certifications: [], projects: [] }, contact: { email: false, phone: false, location: false } };
    const listing = toNormalizedJob(FRONTEND, 0);
    expect(scoreFromRequirements(matchRequirements(listing), listing, contextFromFacts(empty, NOW))).toBeNull();
  });
});

describe('a reading too thin to rate (jobmatch-2, toreview §290.6)', () => {
  const ctx = contextFromFacts(snapshot(), NOW);
  const listingOf = (requiredSkills: string[], preferredSkills: string[]) => ({ ...toNormalizedJob(job('Frontend Engineer', 'We build things.'), 0), requiredSkills, preferredSkills });

  it('withholds the number and band of a job where one preferred skill was read, and ranks it lower', () => {
    const match = scoreMatch(listingOf([], ['React']), ctx)!;
    expect(match.matchScore).toBeUndefined();
    expect(match.matchBand).toBeUndefined();
    expect(match.matchBasis).toMatchObject({ requiredTotal: 0, preferredTotal: 1, method: 'jobmatch-3' });
    expect(match.matchReason).toBe('Matches React');
    expect(match.sortKey).toBe(0.2);
  });

  it('asks for five skills when nothing is marked required, three when something is', () => {
    expect(scoreMatch(listingOf([], ['React', 'TypeScript', 'CSS', 'HTML']), ctx)!.matchBand).toBeUndefined();
    expect(scoreMatch(listingOf([], ['React', 'TypeScript', 'CSS', 'HTML', 'JavaScript']), ctx)!.matchBand).toBeDefined();
    expect(scoreMatch(listingOf(['React', 'TypeScript'], []), ctx)!.matchBand).toBeUndefined();
    const rated = scoreMatch(listingOf(['React', 'TypeScript', 'CSS'], []), ctx)!;
    expect(rated.matchScore).toBeGreaterThan(0);
    expect(rated.sortKey).toBe(rated.matchScore);
  });
});

describe('a job asking for far more years than the profile shows (jobmatch-3, toreview §294)', () => {
  // The profile shows about six years (January 2021 to now), with every skill the listing asks for.
  const ctx = contextFromFacts(snapshot(), NOW);
  const listingOf = (min: number) => ({ ...toNormalizedJob(job('Frontend Engineer', 'We build things.'), 0), requiredSkills: ['React', 'TypeScript', 'CSS'], preferredSkills: [], experienceYears: { min, max: min + 3 } });

  it('stops below good when the profile shows under 60% of the years asked', () => {
    const match = scoreMatch(listingOf(12), ctx)!;
    expect(match.matchScore).toBeLessThan(0.6);
    expect(match.matchBand).toBe('fair');
  });

  it('leaves a job within reach as it was', () => {
    expect(['good', 'strong']).toContain(scoreMatch(listingOf(5), ctx)!.matchBand);
    expect(['good', 'strong']).toContain(scoreMatch(listingOf(8), ctx)!.matchBand);
  });
});

describe('the categories a user is compared in', () => {
  it('reads them from the roles the user wants, seniority removed', () => {
    expect(categoriesFor(['Senior Frontend Engineer'], snapshot().facts, SEED_CATEGORIES)).toEqual(['frontend']);
    expect(categoriesFor(['Java Full Stack Developer'], snapshot().facts, SEED_CATEGORIES)).toEqual(['full-stack', 'java-full-stack']);
  });

  it("falls back to the latest role's title when no role is wanted", () => {
    expect(categoriesFor([], snapshot({ title: 'Full Stack Developer' }).facts, SEED_CATEGORIES)).toEqual(['full-stack']);
  });

  it('is empty for a role no category takes', () => {
    expect(categoriesFor(['Embedded Firmware Engineer'], snapshot().facts, SEED_CATEGORIES)).toEqual([]);
  });

  it('takes the broad software category only when nothing narrower fits', () => {
    expect(categoriesFor(['Senior Software Engineer'], snapshot().facts, SEED_CATEGORIES)).toEqual(['software-engineer']);
    expect(categoriesFor(['Data Scientist', 'Machine Learning Engineer'], snapshot().facts, SEED_CATEGORIES)).toEqual(['ai-ml-engineer', 'data-scientist']);
  });
});

describe('what forces a full rescore', () => {
  const base = fingerprintOf(contextFromFacts(snapshot(), NOW), ['frontend']);

  it('is stable for the same profile and categories, in any order', () => {
    expect(fingerprintOf(contextFromFacts(snapshot(), NOW), ['frontend'])).toBe(base);
    const two = fingerprintOf(contextFromFacts(snapshot(), NOW), ['full-stack', 'frontend']);
    expect(fingerprintOf(contextFromFacts(snapshot(), NOW), ['frontend', 'full-stack'])).toBe(two);
  });

  it('changes with a new skill or a new category', () => {
    expect(fingerprintOf(contextFromFacts(snapshot({ skills: ['React', 'TypeScript', 'CSS', 'GraphQL'] }), NOW), ['frontend'])).not.toBe(base);
    expect(fingerprintOf(contextFromFacts(snapshot(), NOW), ['frontend', 'full-stack'])).not.toBe(base);
  });
});

describe('serving helpers', () => {
  it('keeps at most two jobs per company, best first, ignoring case', () => {
    const ranked = ['Stripe', 'stripe', 'STRIPE', 'Figma', 'Stripe'].map((company, i) => ({ company, i }));
    expect(capPerCompany(ranked, (r) => r.company).map((r) => r.i)).toEqual([0, 1, 3]);
  });

  it('merges lists keeping the first copy of each job', () => {
    const merged = dedupeBy(
      [
        [{ id: 'a', from: 'stored' }, { id: 'b', from: 'stored' }],
        [{ id: 'b', from: 'live' }, { id: 'c', from: 'live' }],
      ],
      (x) => x.id,
    );
    expect(merged).toEqual([{ id: 'a', from: 'stored' }, { id: 'b', from: 'stored' }, { id: 'c', from: 'live' }]);
  });
});
