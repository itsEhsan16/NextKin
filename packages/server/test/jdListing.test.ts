import { describe, expect, it } from 'vitest';

import type { NormalizedJob } from '../src/jobs/types';
import { verify, type JdExtraction } from '../src/pipeline/stages/extractJd';
import { listingDraftReusable, listingFallback, listingText } from '../src/services/jd';

/**
 * A job-board listing is read as a pasted description is (toreview §320). Before, code alone read
 * it against the skill taxonomy, so the same posting asked for far fewer keywords from the job board
 * than it did pasted.
 */

const DESCRIPTION = [
  'About the role',
  'You will own incident management for our support platform and keep the data flow between Salesforce and our analytical database healthy.',
  'You are self-driven and bring strong technical support experience with distributed systems.',
  'Requirements: TypeScript and Node.js in production.',
].join('\n');

const listing = {
  provider: 'boards',
  providerJobId: 'acme-1',
  applyUrl: 'https://boards.example.com/acme/1',
  applyUrlHash: 'a'.repeat(64),
  title: 'Full Stack Software Engineer, Support Operations',
  company: 'Acme',
  location: 'Remote',
  country: 'US',
  remote: 'remote',
  employmentType: 'full_time',
  experienceLevel: 'mid',
  postedAt: '2026-12-01T00:00:00.000Z',
  descriptionKind: 'full',
  description: DESCRIPTION,
  responsibilities: ['You will own incident management for our support platform and keep the data flow between Salesforce and our analytical database healthy.'],
  requirements: ['Requirements: TypeScript and Node.js in production.'],
  tags: [],
  requiredSkills: ['TypeScript', 'Node.js'],
  preferredSkills: [],
  rank: 0,
} as unknown as NormalizedJob;

const said = (text: string) => ({ text, quote: text });
const skill = (name: string, quote: string, importance: 'required' | 'preferred' = 'required') => ({ name, quote, category: 'other' as const, importance });
const LINE_1 = 'You will own incident management for our support platform and keep the data flow between Salesforce and our analytical database healthy.';
const LINE_2 = 'You are self-driven and bring strong technical support experience with distributed systems.';

/** What the model returns for this posting: the phrases in its own words, which no taxonomy lists. */
const reading: JdExtraction = {
  language: 'en',
  title: said('Full Stack Software Engineer, Support Operations'),
  company: null, department: null, industry: null, employmentType: null, seniority: null, openings: null, referenceId: null, summary: null,
  locations: [], workModes: [], schedule: [], pay: [], negotiable: null, experience: [],
  responsibilities: [{ text: LINE_1, quote: LINE_1, group: null }],
  skills: [
    skill('incident management', LINE_1),
    skill('data flow', LINE_1),
    skill('Salesforce', LINE_1),
    skill('technical support', LINE_2),
    skill('distributed systems', LINE_2),
    skill('TypeScript', 'Requirements: TypeScript and Node.js in production.'),
    skill('Node.js', 'Requirements: TypeScript and Node.js in production.'),
  ],
  education: [], languages: [], benefits: [], eligibility: [], companyAbout: [], website: null, application: [], extras: [], issues: [],
};

const namesOf = (jd: { requiredSkills: string[]; preferredSkills: string[]; tools: string[]; softSkills?: string[] }) =>
  [...jd.requiredSkills, ...jd.preferredSkills, ...jd.tools, ...(jd.softSkills ?? [])].map((name) => name.toLowerCase()).sort();

describe('what the model is given of a listing', () => {
  it('is the posting as the board gave it, without the made-up skill lines or the repeated lines', () => {
    const text = listingText(listing);
    expect(text).toContain('Full Stack Software Engineer, Support Operations at Acme');
    expect(text).toContain(DESCRIPTION);
    expect(text).not.toMatch(/^Skills:/m);
    expect(text.split(LINE_1)).toHaveLength(2); // once, not once more as a responsibility line
  });

  it('gives the same keywords as the same description pasted', () => {
    const fromBoard = verify(listingText(listing), reading);
    const pasted = verify(DESCRIPTION, reading);
    expect(namesOf(fromBoard)).toEqual(namesOf(pasted));
    expect(namesOf(fromBoard)).toEqual(expect.arrayContaining(['incident management', 'technical support', 'distributed systems', 'data flow']));
  });
});

describe('the code reading, kept as the fallback', () => {
  it('holds only the listing’s own skill lists, and says it was read by code', () => {
    const { rawText, extracted } = listingFallback(listing);
    expect(extracted.listingReading).toBe('code');
    expect(extracted).toMatchObject({ title: listing.title, company: 'Acme', requiredSkills: ['TypeScript', 'Node.js'] });
    expect(rawText).toContain('Skills: TypeScript, Node.js');
    expect(namesOf(extracted)).not.toContain('incident management');
  });
});

describe('which stored draft of a listing is handed back', () => {
  const now = Date.parse('2026-12-31T12:00:00.000Z');
  const row = (over: { status?: string; source?: string; how?: 'ai' | 'code'; minutesOld?: number }) => ({
    status: over.status ?? 'ready',
    source: over.source ?? 'job',
    extracted: over.how ? { listingReading: over.how } : {},
    created_at: new Date(now - (over.minutesOld ?? 1) * 60_000),
  });

  it('a draft the model read is reused, however old', () => {
    expect(listingDraftReusable(row({ how: 'ai', minutesOld: 60 * 24 * 30 }), now)).toBe(true);
  });

  it('a draft read by code before this change carries no mark, and is read again', () => {
    expect(listingDraftReusable(row({ minutesOld: 5 }), now)).toBe(false);
  });

  it('a fallback is kept for an hour, so an outage is not asked again on every open', () => {
    expect(listingDraftReusable(row({ how: 'code', minutesOld: 10 }), now)).toBe(true);
    expect(listingDraftReusable(row({ how: 'code', minutesOld: 61 }), now)).toBe(false);
  });

  it('a reading in flight is waited on rather than started twice; a lost one is not', () => {
    expect(listingDraftReusable(row({ status: 'extracting', minutesOld: 1 }), now)).toBe(true);
    expect(listingDraftReusable(row({ status: 'extracting', minutesOld: 3 }), now)).toBe(false);
  });

  it('a link that resolved to the listing was read by the model already', () => {
    expect(listingDraftReusable(row({ source: 'link', minutesOld: 600 }), now)).toBe(true);
    expect(listingDraftReusable(row({ source: 'link', status: 'extracting' }), now)).toBe(false);
    expect(listingDraftReusable(row({ status: 'failed' }), now)).toBe(false);
  });
});
