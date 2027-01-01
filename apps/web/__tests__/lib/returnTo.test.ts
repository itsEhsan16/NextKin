import {
  peekReturnTo,
  rememberReturnTo,
  safeReturnTo,
  signInHref,
  takeReturnTo,
} from '@/lib/returnTo';

/** The page asked for before signing in comes back after it (audit M7), and only ever our own page. */
describe('returnTo', () => {
  beforeEach(() => sessionStorage.clear());

  it('accepts pages of this app only', () => {
    expect(safeReturnTo('/jobs?job=1&q=a%20b')).toBe('/jobs?job=1&q=a%20b');
    for (const bad of [
      'https://evil.test/',
      '//evil.test',
      '/\\evil.test',
      '/\t/evil.test',
      '/.//evil.test',
      'javascript:alert(1)',
      '/sign-in',
      '/sign-up/verify',
      '/session',
      '/admin/people',
      '/api/v1/me',
      '',
      null,
      `/${'a'.repeat(3000)}`,
    ])
      expect(safeReturnTo(bad)).toBeNull();
  });

  it('names the page on the sign-in address, and leaves Home plain', () => {
    expect(signInHref('/')).toBe('/sign-in');
    expect(signInHref('/resumes/abc/edit?x=1')).toBe(
      '/sign-in?next=%2Fresumes%2Fabc%2Fedit%3Fx%3D1',
    );
  });

  it('keeps the page through the sign-in steps and gives it once', () => {
    rememberReturnTo('?next=%2Fjobs%3Fjob%3D7');
    rememberReturnTo('');
    expect(peekReturnTo()).toBe('/jobs?job=7');
    expect(takeReturnTo()).toBe('/jobs?job=7');
    expect(takeReturnTo()).toBeNull();
  });

  it('takes a job link from the landing page to the job-first flow', () => {
    rememberReturnTo(`?job=${encodeURIComponent('https://jobs.example.com/1?a=b&c=d')}`);
    const target = takeReturnTo();
    expect(new URL(target ?? '', 'https://x.test').searchParams.get('link')).toBe(
      'https://jobs.example.com/1?a=b&c=d',
    );
  });

  it('forgets a page asked for over an hour ago', () => {
    rememberReturnTo('?next=%2Fjobs');
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 61 * 60 * 1000);
    expect(takeReturnTo()).toBeNull();
    jest.restoreAllMocks();
  });
});
