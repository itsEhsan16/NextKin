import type { MetadataRoute } from 'next';

import { publicOrigin } from '@/lib/publicOrigin';

/** The pages anyone can open without signing in (audit M26): only ones that exist. */
export const dynamic = 'force-dynamic';

export default function sitemap(): MetadataRoute.Sitemap {
  const { origin, marketing } = publicOrigin();
  const paths = [
    marketing ? '/' : '/landing',
    '/legal/terms',
    '/legal/privacy',
    '/account-deletion',
  ];
  return paths.map((path) => ({ url: `${origin}${path}` }));
}
