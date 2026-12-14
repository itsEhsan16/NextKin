import { jobsTailorHref, jobsWithoutDrawer } from '@/features/jobs/jobTailorHref';

describe('the Jobs tailor drawer address', () => {
  it('opens on a job and keeps the search under it', () => {
    expect(jobsTailorHref(new URLSearchParams('q=designer'), 'job_google')).toBe(
      '/jobs?q=designer&tailor=job_google',
    );
  });

  it('carries the flow’s own place', () => {
    expect(
      jobsTailorHref(new URLSearchParams('tailor=job_old&step=resume'), 'job_google', {
        step: 'enhance',
        resumeId: 'res_1',
      }),
    ).toBe('/jobs?tailor=job_google&resumeId=res_1&step=enhance');
  });

  it('closes back to the same list', () => {
    expect(
      jobsWithoutDrawer(new URLSearchParams('q=designer&tailor=job_google&run=gen_1&resumeId=r')),
    ).toBe('/jobs?q=designer');
    expect(jobsWithoutDrawer(new URLSearchParams('tailor=job_google'))).toBe('/jobs');
  });
});
