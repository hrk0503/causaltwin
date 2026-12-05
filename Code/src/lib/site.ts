/**
 * @file site.ts
 * @module lib/site
 *
 * Single source of truth for site-wide constants used by metadata, the sitemap,
 * robots.txt, structured data and the UI. Change the public URL in ONE place
 * (the NEXT_PUBLIC_SITE_URL environment variable) and every canonical link,
 * Open Graph URL and sitemap entry follows.
 */

/** Public origin of the deployed site, without a trailing slash. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://causaltwin-hrk0503.vercel.app').replace(/\/+$/, '');

export const SITE = {
  name: 'CausalTwin',
  /** Used in <title> and social cards. Kept under 60 characters for search results. */
  title: 'CausalTwin | Find out why a system is failing',
  /** Kept under 160 characters so search engines show it in full. */
  description: 'CausalTwin learns the causal graph of a machine or service, runs experiments on its digital twin, and recommends the smallest change that prevents the failure.',
  keywords: [
    'causal AI',
    'causal discovery',
    'digital twin',
    'root cause analysis',
    'what-if simulation',
    'predictive maintenance',
    'PC algorithm',
    'interventions',
    'explainable AI',
  ],
  challenge: 'SNH-AI-01',
} as const;
