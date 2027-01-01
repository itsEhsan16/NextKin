import robots from '@/../app/robots';
import sitemap from '@/../app/sitemap';
import { isNotFound } from '@/lib/notFound';
import { publicOrigin } from '@/lib/publicOrigin';

describe('what search engines are told (audit M26)', () => {
  const before = process.env;
  afterEach(() => {
    process.env = before;
  });

  it('points at the marketing site when it has its own host', () => {
    process.env = {
      ...before,
      LANDING_HOST: 'site.test,www.site.test',
      APP_ORIGIN: 'https://app.site.test',
    };
    expect(publicOrigin().origin).toBe('https://site.test');
    expect(robots().sitemap).toBe('https://site.test/sitemap.xml');
    expect(sitemap().map((page) => page.url)).toEqual([
      'https://site.test/',
      'https://site.test/legal/terms',
      'https://site.test/legal/privacy',
      'https://site.test/account-deletion',
    ]);
  });

  it('points at the app without one', () => {
    process.env = { ...before, LANDING_HOST: '', APP_ORIGIN: 'https://app.site.test/' };
    expect(robots().sitemap).toBe('https://app.site.test/sitemap.xml');
    expect(sitemap()[0]!.url).toBe('https://app.site.test/landing');
  });
});

describe('isNotFound (audit L4)', () => {
  it('tells a missing thing from a dropped connection', () => {
    expect(isNotFound({ code: 'NOT_FOUND' })).toBe(true);
    expect(isNotFound({ code: 'NETWORK' })).toBe(false);
    expect(isNotFound(new Error('x'))).toBe(false);
    expect(isNotFound(null)).toBe(false);
  });
});
