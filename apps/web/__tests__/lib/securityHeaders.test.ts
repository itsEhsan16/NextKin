import { contentSecurityPolicy, pageSecurityHeaders, storageOrigins } from '@/lib/securityHeaders';

const directive = (csp: string, name: string) =>
  csp.split('; ').find((d) => d.startsWith(`${name} `));

describe('page security headers', () => {
  it('forbids framing both ways', () => {
    const headers = pageSecurityHeaders({ dev: false });
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(directive(headers['Content-Security-Policy']!, 'frame-ancestors')).toBe(
      "frame-ancestors 'none'",
    );
    expect(directive(headers['Content-Security-Policy']!, 'frame-src')).toBe("frame-src 'none'");
  });

  it('allows scripts only from this origin, and eval only in development', () => {
    expect(directive(contentSecurityPolicy({ dev: false }), 'script-src')).toBe(
      "script-src 'self' 'unsafe-inline'",
    );
    expect(directive(contentSecurityPolicy({ dev: true }), 'script-src')).toContain(
      "'unsafe-eval'",
    );
  });

  it('lets the browser read a picked file (blob:) and reach local storage, and keeps plain-http requests unrewritten there', () => {
    const csp = contentSecurityPolicy({ dev: false, s3Endpoint: 'http://127.0.0.1:8333' });
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self' blob: http://127.0.0.1:8333");
    expect(directive(csp, 'img-src')).toContain('http://127.0.0.1:8333');
    expect(csp).not.toContain('upgrade-insecure-requests');
  });

  it('uses S3 in the cloud, upgrades insecure requests, and adds a separate API origin', () => {
    expect(storageOrigins({ awsRegion: 'us-west-2' })).toEqual([
      'https://*.s3.us-west-2.amazonaws.com',
      'https://*.s3.amazonaws.com',
    ]);
    const csp = contentSecurityPolicy({
      dev: false,
      awsRegion: 'us-east-1',
      apiBaseUrl: 'https://api.example.test/api/v1',
    });
    expect(directive(csp, 'connect-src')).toBe(
      "connect-src 'self' blob: https://*.s3.us-east-1.amazonaws.com https://*.s3.amazonaws.com https://api.example.test",
    );
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it('never allows plugins or a foreign <base>, and sends nosniff', () => {
    const headers = pageSecurityHeaders({ dev: false });
    expect(headers['Content-Security-Policy']).toContain("object-src 'none'");
    expect(headers['Content-Security-Policy']).toContain("base-uri 'self'");
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
  });

  it('allows the Clerk Frontend API, avatars and the Turnstile bot check when sign-in uses Clerk', () => {
    const csp = contentSecurityPolicy({
      dev: false,
      clerkPublishableKey: 'pk_test_ZXhhbXBsZS1hcHAuY2xlcmsuYWNjb3VudHMuZGV2JA==',
    });
    const clerk = 'https://example-app.clerk.accounts.dev';
    expect(directive(csp, 'script-src')).toContain(clerk);
    expect(directive(csp, 'script-src')).toContain('https://challenges.cloudflare.com');
    expect(directive(csp, 'connect-src')).toContain(clerk);
    // Clerk Protect: without these, Clerk refuses sign-up "for your security".
    expect(directive(csp, 'script-src')).toContain('https://cdn.protect.clerk.com');
    expect(directive(csp, 'connect-src')).toContain('https://*.protect.clerk.com:*');
    expect(directive(csp, 'img-src')).toContain('https://img.clerk.com');
    expect(directive(csp, 'frame-src')).toBe('frame-src https://challenges.cloudflare.com');
  });

  it('ignores a malformed publishable key', () => {
    expect(
      directive(
        contentSecurityPolicy({ dev: false, clerkPublishableKey: 'pk_test_%%%' }),
        'frame-src',
      ),
    ).toBe("frame-src 'none'");
  });
  it('lets the browser reach Gmail and Google sign-in only when Gmail updates are on', () => {
    const off = pageSecurityHeaders({ dev: false });
    expect(off['Content-Security-Policy']).not.toContain('google');
    expect(off['Cross-Origin-Opener-Policy']).toBe('same-origin');

    const on = pageSecurityHeaders({ dev: false, gmail: true });
    const csp = on['Content-Security-Policy']!;
    expect(directive(csp, 'script-src')).toContain('https://accounts.google.com');
    expect(directive(csp, 'frame-src')).toBe('frame-src https://accounts.google.com');
    expect(directive(csp, 'connect-src')).toContain('https://gmail.googleapis.com');
    expect(directive(csp, 'connect-src')).toContain('https://oauth2.googleapis.com');
    // Google's consent window reports back to the page that opened it.
    expect(on['Cross-Origin-Opener-Policy']).toBe('same-origin-allow-popups');
  });

  it('lets the browser send to Sentry and PostHog only when each is configured (toreview §302)', () => {
    const off = pageSecurityHeaders({ dev: false })['Content-Security-Policy']!;
    expect(off).not.toContain('sentry');
    expect(off).not.toContain('posthog');
    const csp = pageSecurityHeaders({
      dev: false,
      sentryDsn: 'https://abc@o1.ingest.us.sentry.io/2',
      posthogHost: 'https://us.i.posthog.com',
    })['Content-Security-Policy']!;
    expect(directive(csp, 'connect-src')).toContain('https://o1.ingest.us.sentry.io');
    expect(directive(csp, 'connect-src')).toContain('https://us.i.posthog.com');
    expect(directive(csp, 'connect-src')).toContain('https://us-assets.i.posthog.com');
    // Nothing new may run as a script.
    expect(directive(csp, 'script-src')).not.toContain('posthog');
  });
});
