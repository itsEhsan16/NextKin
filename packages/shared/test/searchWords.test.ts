import { describe, expect, it } from 'vitest';

import { matchesFilters, searchWords } from '../src/jobs/filters';
import { EMPTY_JOB_FILTERS, type Job } from '../src/models/job';

const job = { title: 'Senior Product Designer', company: 'Google', location: 'Austin, TX', tags: ['Figma', 'C++'], postedAt: new Date().toISOString() } as unknown as Job;
const found = (query: string) => matchesFilters(job, { ...EMPTY_JOB_FILTERS, query });

describe('search words (audit H11)', () => {
  it('keeps the words that name something', () => {
    expect(searchWords('Designer jobs in Austin')).toEqual(['designer', 'austin']);
    expect(searchWords('C++, C# and Node.js.')).toEqual(['c++', 'c#', 'node.js']);
    expect(searchWords('jobs')).toEqual(['jobs']);
    expect(searchWords('??? --')).toEqual([]);
    expect(searchWords('ingénieur münchen')).toEqual(['ingénieur', 'münchen']);
  });

  it('match in any order across title, company, place and skills', () => {
    for (const query of ['google designer', 'designer figma austin', 'design jobs at Google', 'c++']) expect(found(query)).toBe(true);
    for (const query of ['google nurse', '???']) expect(found(query)).toBe(false);
  });
});
