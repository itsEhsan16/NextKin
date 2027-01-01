/**
 * Lets links to this site open the Android app (audit M17). `ANDROID_CERT_SHA256` is the signing
 * certificate's SHA-256 fingerprint as Play Console shows it (Setup, App signing), or several with
 * commas: Play's own key, and the upload key for builds installed outside the store. Unset, or not
 * a fingerprint, it answers 404 rather than publish something untrue.
 */
export const dynamic = 'force-dynamic';

const PACKAGE = 'com.nextkin.app';
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function GET(): Response {
  const prints = (process.env.ANDROID_CERT_SHA256 ?? '')
    .split(',')
    .map((print) => print.trim().toUpperCase())
    .filter(Boolean);
  if (prints.length === 0 || !prints.every((print) => FINGERPRINT.test(print)))
    return new Response(null, { status: 404 });
  return Response.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: PACKAGE,
        sha256_cert_fingerprints: prints,
      },
    },
  ]);
}
