import { describe, expect, it } from 'vitest';

import { payIn, postingLines, postingOf, readPosting, workplaceIn, yearsAskedIn } from '../src/jobs/posting';
import { LYFT_INTERN } from './fixtures/lyftIntern';

/** A posting shown as its employer wrote it (toreview §314). */

const shape = (text: string) => readPosting(text).map((s) => [s.kind, s.heading ?? null, s.lines.length]);

describe('reading a posting', () => {
  it('keeps every line once, in order, under the employer’s headings', () => {
    expect(shape(LYFT_INTERN)).toEqual([
      ['overview', null, 2],
      ['responsibilities', 'Responsibilities', 6],
      ['requirements', 'Experience', 22],
      ['benefits', 'Benefits', 3],
      ['legal', null, 1],
      ['location', null, 1],
      ['compensation', null, 1],
      ['legal', null, 2],
    ]);
    const words = (t: string) => t.replace(/[\s:-]/g, '');
    const shown = readPosting(LYFT_INTERN).map((s) => (s.heading ?? '') + s.lines.map((l) => l.text).join('')).join('');
    expect(words(shown)).toBe(words(LYFT_INTERN));
  });

  it('reads headings by what they say, in either apostrophe', () => {
    const text = 'What you’ll do\n- Ship\nMust-have pantry staples (Minimum Qualifications)\n- React\nWe\'d love to hear from you if you have:\n- Go\nBonus points\n- Rust\nWhat we offer\n- Lunch';
    expect(readPosting(text).map((s) => s.kind)).toEqual(['responsibilities', 'requirements', 'requirements', 'preferred', 'benefits']);
  });

  it('takes an unknown heading over a list as a part of the section it is in', () => {
    const [, part] = readPosting('Requirements\n- A degree\nBackend\n- Go');
    expect(part).toMatchObject({ kind: 'requirements', heading: 'Backend', part: true });
  });

  it('joins a bullet mark left alone on its line to its text', () => {
    expect(postingLines(readPosting('Requirements\n-\nReact\n-\nGo'), 'requirements')).toEqual(['React', 'Go']);
  });

  it('leaves a posting without headings as its paragraphs', () => {
    expect(shape('We need a developer.\nYou will build things.')).toEqual([['overview', null, 2]]);
  });
});

describe('what a posting states', () => {
  it('reads pay only from text about pay, and only when there is one answer', () => {
    expect(payIn(LYFT_INTERN)).toBe('CAD $40 - CAD $45 per hour');
    expect(payIn('We raised $40,000,000 in funding.')).toBeUndefined();
    expect(payIn('Base salary in New York: $100,000 - $120,000\nBase salary in Austin: $90,000 - $100,000')).toBeUndefined();
  });

  it('reads hybrid of the job, not of the technology', () => {
    expect(workplaceIn(LYFT_INTERN)).toBe('hybrid');
    expect(workplaceIn('You will run hybrid cloud systems.')).toBeUndefined();
    expect(workplaceIn('This role is not eligible for remote work.')).toBeUndefined();
    expect(workplaceIn('This is a fully remote team.')).toBe('remote');
  });

  it('reads the years asked for, not a limit', () => {
    expect(yearsAskedIn(['5+ years of React', '2+ years leading a team'])).toBe('5+ years');
    expect(yearsAskedIn(['3-5 years of experience'])).toBe('3–5 years');
    expect(yearsAskedIn(['less than 2 years of experience'])).toBeUndefined();
    expect(yearsAskedIn(['Strong CSS'])).toBeUndefined();
  });
});

describe('the sections a job shows', () => {
  it('does not repeat lists the description already holds', () => {
    const job = { description: 'Intro.\nRequirements\n- React', responsibilities: [], requirements: ['React'] };
    expect(postingOf(job).map((s) => s.kind)).toEqual(['overview', 'requirements']);
  });

  it('uses the full lists where the description was cut short', () => {
    const job = { description: 'Intro.\nResponsibilities\n- Build\n- Tes', responsibilities: ['Build', 'Test'], requirements: ['React'] };
    expect(postingOf(job).map((s) => [s.kind, s.lines.map((l) => l.text)])).toEqual([
      ['overview', ['Intro.']],
      ['responsibilities', ['Build', 'Test']],
      ['requirements', ['React']],
    ]);
  });
});
