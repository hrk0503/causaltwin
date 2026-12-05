/**
 * @file layout.tsx
 * @module app/layout
 *
 * Root layout: fonts, global CSS, and the site-wide metadata every page inherits
 * (title template, description, Open Graph, Twitter card, canonical base, robots).
 * Page-level metadata only overrides what differs.
 */

import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Figtree, JetBrains_Mono, Poppins } from 'next/font/google';
import { SITE, SITE_URL } from '@/lib/site';
import { SiteCopilot } from '@/components/copilot/SiteCopilot';
import './globals.css';

// Fonts are self-hosted by next/font at build time: no runtime request to Google,
// no layout shift (size-adjusted fallbacks), and nothing for the CSP to allow.
// Display: Bricolage Grotesque, a heavy grotesque with optical sizing (headlines).
const display = Bricolage_Grotesque({ variable: '--font-bricolage', subsets: ['latin'], display: 'swap' });
// Text and UI: Figtree, a clean geometric sans that stays readable at 12-14 px.
const sans = Figtree({ variable: '--font-figtree', subsets: ['latin'], display: 'swap' });
// Numbers and code: JetBrains Mono, with tabular figures for data columns.
const mono = JetBrains_Mono({ variable: '--font-jetbrains-mono', subsets: ['latin'], display: 'swap' });
// Dashboard headings: Poppins, the geometric sans that professional product dashboards
// (for example monday.com) pair with Figtree. Used only inside the `.dash` scope (/twin);
// the landing page keeps Bricolage. Poppins is not a variable font, so weights are listed.
const heading = Poppins({ variable: '--font-poppins', subsets: ['latin'], weight: ['500', '600', '700'], display: 'swap' });

/**
 * Runs before first paint. It marks the page as "motion-capable" so scroll-reveal
 * elements can start hidden without a flash; with reduced motion it does nothing,
 * so content is simply visible. A 2.5 s failsafe un-hides everything if the
 * animation code never arrives (slow network, blocked script).
 */
const MOTION_BOOTSTRAP = `(function(){try{if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;var d=document.documentElement;d.classList.add('js-motion');setTimeout(function(){if(!window.__ctMotionReady)d.classList.remove('js-motion')},2500)}catch(e){}})();`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE.title, template: `${SITE.name} | %s` },
  description: SITE.description,
  keywords: [...SITE.keywords],
  applicationName: SITE.name,
  authors: [{ name: 'Harshit Kumar' }],
  creator: 'Harshit Kumar',
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: SITE.name,
    title: SITE.title,
    description: SITE.description,
    locale: 'en_US',
  },
  twitter: { card: 'summary_large_image', title: SITE.title, description: SITE.description },
  robots: { index: true, follow: true },
  category: 'technology',
};

export const viewport: Viewport = {
  themeColor: '#f4f5f9',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable} ${heading.variable} h-full`} suppressHydrationWarning>
      <head>
        {/* Static string, no user input: safe to inline (CSP allows inline scripts; see next.config.ts). */}
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOTSTRAP }} />
      </head>
      <body className="min-h-full flex flex-col">
        {/* Keyboard users can jump straight past the navigation. */}
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
          Skip to content
        </a>
        {children}
        {/* Floating "Ask the twin" chat, bottom-left (the workspace mounts its own). */}
        <SiteCopilot />
      </body>
    </html>
  );
}
