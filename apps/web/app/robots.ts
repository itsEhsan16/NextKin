import type { MetadataRoute } from 'next';

import { publicOrigin } from '@/lib/publicOrigin';

/**
 * robots.txt (ImBackendImplementationPlan P11-07; V2 §7.14, §8.1). The public pages are crawlable;
 * the API, shared report links (a person's report, shared with people) and the dev pages are not.
 * The sitemap (`app/sitemap.ts`) lists the public pages, on the marketing site when it has a host.
 */
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const { origin } = publicOrigin();
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/r/', '/dev/'] }],
    sitemap: `${origin}/sitemap.xml`,
  };
}
