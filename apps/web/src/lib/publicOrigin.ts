import { parseHosts } from './landingHost';

/**
 * Where the public pages live: the marketing site when it has its own host (nextkin.ai), otherwise
 * the app. The legal pages answer on both, so search engines are pointed at one of them.
 */
export function publicOrigin(env: Record<string, string | undefined> = process.env): {
  origin: string;
  marketing: boolean;
} {
  const [landing] = parseHosts(env.LANDING_HOST);
  if (landing) return { origin: `https://${landing}`, marketing: true };
  return {
    origin: (env.APP_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, ''),
    marketing: false,
  };
}
