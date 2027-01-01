/**
 * Lets links to this site open the iPhone app (audit M17). Apple fetches it from the exact address,
 * as JSON, with no redirect. `APPLE_TEAM_ID` is the ten-character id from the Apple Developer
 * account; without a real one there is nothing true to publish, so it answers 404.
 *
 * The paths are the ones the app registers on Android (`APP_LINK_PATHS`, apps/mobile/app.config.ts):
 * keep the two lists the same. Billing, sign-in and the legal pages stay on the web on purpose:
 * the app opens those here itself.
 */
export const dynamic = 'force-dynamic';

const BUNDLE_ID = 'com.nextkin.app';
const PATHS = [
  '/jobs',
  '/jobs/*',
  '/resumes',
  '/resumes/*',
  '/profile',
  '/interview',
  '/assistant',
];

export function GET(): Response {
  const team = (process.env.APPLE_TEAM_ID ?? '').trim();
  if (!/^[A-Z0-9]{10}$/.test(team)) return new Response(null, { status: 404 });
  return Response.json({
    applinks: {
      details: [
        { appIDs: [`${team}.${BUNDLE_ID}`], components: PATHS.map((path) => ({ '/': path })) },
      ],
    },
  });
}
