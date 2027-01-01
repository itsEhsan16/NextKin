import type { InterviewSet } from '@nextkin/shared/models';

import { earlierSets, interviewTimes, newSetHref } from '@/features/interview/interviewLibrary';
import { webHrefOf } from '@/features/notifications/webHref';

const set = (id: string, extra: Partial<InterviewSet>, day = 1): InterviewSet => ({
  id,
  title: id,
  source: 'resume',
  questions: [],
  createdAt: `2026-05-0${day}T10:00:00.000Z`,
  ...extra,
});

describe('interviewLibrary', () => {
  it('marks a set as earlier only when a newer one is for the same resume or role', () => {
    const sets = [
      set('new', { resumeId: 'r1' }),
      set('other', { resumeId: 'r2' }),
      set('old', { resumeId: 'r1' }),
      set('role', { source: 'standalone', roleTitle: 'Nurse' }),
      set('role2', { source: 'standalone', roleTitle: 'Chef' }),
    ];
    expect([...earlierSets(sets)]).toEqual(['old']);
  });

  it('shows the soonest interview still to come, and never one that has passed', () => {
    const now = new Date('2026-05-10T12:00:00');
    const row = (interviewAt: string, status = 'interview') => ({
      application: { id: interviewAt, jobId: 'j1', status, appliedAt: '', interviewAt } as never,
    });
    const sets = [set('s1', { jobId: 'j1' })];
    const later = '2026-05-20T09:00:00.000Z';
    const sooner = '2026-05-14T09:00:00.000Z';
    expect(interviewTimes(sets, [row(later), row(sooner)], now).get('s1')).toBe(sooner);
    expect(interviewTimes(sets, [row('2026-05-01T09:00:00.000Z')], now).size).toBe(0);
    expect(interviewTimes(sets, [row(sooner, 'offer')], now).size).toBe(0);
  });

  it('carries where it was opened from, and a notice opens the set', () => {
    expect(newSetHref({ jobId: 'j1', role: 'Data & AI' })).toBe(
      '/interview/new?jobId=j1&role=Data+%26+AI',
    );
    expect(webHrefOf('/interview/abc')).toBe('/interview/abc');
  });
});
