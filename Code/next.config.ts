/**
 * @file next.config.ts
 *
 * Build and runtime configuration, including the HTTP security headers sent with
 * every response.
 *
 * Content-Security-Policy, and why it looks the way it does:
 * - Every page is prerendered to static HTML (fast, cacheable on the CDN). A
 *   nonce-based CSP would force every page to render per request, so this policy
 *   is static. Next.js streams page data in small inline <script> tags, which is
 *   why script-src keeps 'unsafe-inline'. Everything else is locked down: no
 *   eval in production, no plugins, no foreign scripts, styles, fonts or frames.
 * - connect-src allows exactly two destinations for fetch/XHR/WebSocket: this
 *   site, and api.anthropic.com for visitors who use their own key.
 * - Honest limit: because script-src needs 'unsafe-inline', this CSP is not what
 *   stops cross-site scripting, and it cannot stop a script that did run from
 *   leaving the page by navigation. The real XSS defence is below.
 * - The analysis engine runs in a same-origin module Web Worker (worker-src 'self').
 *
 * XSS defence does not rest on the CSP alone: React escapes all rendered text,
 * model replies are rendered as plain text, and the only raw HTML on the site is
 * two fixed blocks that never contain user, upload or model text: the JSON-LD
 * block (its `<` characters escaped) and the small MOTION_BOOTSTRAP script in
 * app/layout.tsx (a constant). If this CSP ever moves from 'unsafe-inline' to
 * hashes or nonces, both blocks will need one.
 */

import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV === 'development';

const csp = [
  "default-src 'self'",
  // 'unsafe-eval' only in development, where React uses eval for better stack traces.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  // Dev also needs the hot-reload websocket.
  `connect-src 'self' https://api.anthropic.com${isDev ? ' ws: wss:' : ''}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  // HTTPS only, for two years, including subdomains. No `preload`: that is a
  // commitment for a whole registrable domain, decided when a custom domain exists.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  // Browsers must not guess content types (stops a text file being run as script).
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // No framing anywhere (older browsers that ignore frame-ancestors).
  { key: 'X-Frame-Options', value: 'DENY' },
  // Other sites see only our origin, never full URLs (which can hold ?scenario&seed).
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The app needs no device features; deny them all explicitly.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), browsing-topics=()' },
  // Isolates our window from any page that opens it or that it opens.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Do not advertise the framework in an X-Powered-By header.
  poweredByHeader: false,
  // Development only: hide Next's idle "N" badge (it never ships to production, but it
  // showed up in local demo recordings). Build/runtime errors still surface in dev.
  devIndicators: false,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
