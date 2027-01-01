/**
 * @jest-environment node
 *
 * The two files that let the website's links open the app (audit M17). They live in the web app;
 * they are checked here, beside the app settings they have to agree with.
 */
type Route = { GET(): Response };
const apple = require('../../../web/app/.well-known/apple-app-site-association/route') as Route;
const android = require('../../../web/app/.well-known/assetlinks.json/route') as Route;

const PRINT = Array.from({ length: 32 }, () => 'AB').join(':');

describe('the app link files', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('answers 404 until the real ids are set, and for anything that isn’t one', () => {
    delete process.env.APPLE_TEAM_ID;
    delete process.env.ANDROID_CERT_SHA256;
    expect(apple.GET().status).toBe(404);
    expect(android.GET().status).toBe(404);
    process.env.APPLE_TEAM_ID = 'todo';
    process.env.ANDROID_CERT_SHA256 = `${PRINT},todo`;
    expect(apple.GET().status).toBe(404);
    expect(android.GET().status).toBe(404);
  });

  it('names the app to Apple, with the same pages Android is given', async () => {
    process.env.APPLE_TEAM_ID = 'ABCDE12345';
    process.env.EXPO_PUBLIC_WEB_URL = 'https://app.nextkin.ai';
    const body = await apple.GET().json();
    const [detail] = body.applinks.details;
    expect(detail.appIDs).toEqual(['ABCDE12345.com.nextkin.app']);

    jest.resetModules();
    const config = require('../../app.config').default as {
      android: { intentFilters: { data: { path?: string; pathPrefix?: string }[] }[] };
    };
    const onAndroid = config.android.intentFilters[0]!.data.map(
      ({ path, pathPrefix }) => path ?? `${pathPrefix}*`,
    );
    expect(detail.components.map((c: Record<string, string>) => c['/'])).toEqual(onAndroid);
  });

  it('names the app to Android with every signing key given', async () => {
    process.env.ANDROID_CERT_SHA256 = `${PRINT.toLowerCase()}, ${PRINT}`;
    const response = android.GET();
    expect(response.headers.get('content-type')).toContain('application/json');
    const [entry] = await response.json();
    expect(entry.target).toEqual({
      namespace: 'android_app',
      package_name: 'com.nextkin.app',
      sha256_cert_fingerprints: [PRINT, PRINT],
    });
  });
});
