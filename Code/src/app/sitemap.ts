/**
 * @file sitemap.ts
 * @module app/sitemap
 *
 * /sitemap.xml: the two public pages. New pages are added here, and their URLs
 * follow NEXT_PUBLIC_SITE_URL automatically.
 */

import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/twin`, changeFrequency: 'weekly', priority: 0.8 },
  ];
}
