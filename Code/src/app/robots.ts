/**
 * @file robots.ts
 * @module app/robots
 *
 * /robots.txt: every page may be crawled; the API route may not (it only answers
 * POSTs from the app and has nothing to index). Points crawlers at the sitemap.
 */

import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: '/api/' }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
