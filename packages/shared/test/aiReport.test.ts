import { describe, expect, it } from 'vitest';

import { AI_REPORT_EXCERPT_MAX, aiReportMessage } from '../src/models/support';

/** Play's AI-generated content policy (toreview §306): what a report ticket says. */
describe('aiReportMessage', () => {
  it('names the reason and the place, then the reported text', () => {
    expect(aiReportMessage({ surface: 'cover_letter', reason: 'offensive', ref: 'doc_9', excerpt: '  Dear team,  ' })).toBe(
      'Reason: Offensive or hateful\nWhere: Cover letter (doc_9)\n\nDear team,',
    );
  });

  it('cuts a long text to fit the ticket, and says when there was none', () => {
    const long = aiReportMessage({ surface: 'resume', reason: 'other', ref: 'r', excerpt: 'x'.repeat(AI_REPORT_EXCERPT_MAX + 50) });
    expect(long.length).toBeLessThanOrEqual(5000);
    expect(long.endsWith('…')).toBe(true);
    expect(aiReportMessage({ surface: 'assistant', reason: 'false', ref: 'm', excerpt: ' ' })).toContain('(no text)');
  });
});
