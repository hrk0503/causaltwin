/**
 * @file manifest.ts
 * @module app/manifest
 *
 * Web app manifest: lets CausalTwin be installed to a home screen or dock and
 * opened straight into the workspace, in the brand colours.
 */

import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE.name,
    short_name: SITE.name,
    description: SITE.description,
    start_url: '/twin',
    display: 'standalone',
    background_color: '#f5f2eb',
    theme_color: '#f5f2eb',
    icons: [
      { src: '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
      { src: '/apple-icon', type: 'image/png', sizes: '180x180' },
    ],
  };
}
