import { describe, expect, it } from 'vitest';

import { jobsFixture } from '../src/mock/fixtures/jobs';
import { jobSchema } from '../src/schemas/job';

/**
 * toreview §300: the server tagged board jobs `boards` before installed apps knew the word, and the
 * whole job list failed to parse on those phones. An unknown source now reads as `manual`.
 */
describe('job source the build does not know', () => {
  const job = jobsFixture[0]!;

  it('parses a known source as it is', () => {
    expect(jobSchema.parse({ ...job, source: 'boards' }).source).toBe('boards');
  });

  it('reads an unknown source and provider as manual instead of failing', () => {
    const parsed = jobSchema.parse({
      ...job,
      source: 'some-new-board',
      attribution: { provider: 'some-new-board', label: 'A new board' },
    });
    expect(parsed.source).toBe('manual');
    expect(parsed.attribution?.provider).toBe('manual');
    expect(parsed.attribution?.label).toBe('A new board');
  });
});
