/**
 * @file apple-icon.tsx
 * @module app/apple-icon
 *
 * 180×180 PNG home-screen icon (iOS does not accept SVG icons), drawn from the
 * same brand mark as icon.svg and rendered once at build time.
 */

import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f5f2eb' }}>
      <svg width="132" height="132" viewBox="0 0 24 24">
        <circle cx="6" cy="7" r="3.2" fill="#1d1b17" />
        <circle cx="18" cy="17" r="3.2" fill="#c2410c" />
        <path d="M8.6 9.2 L15.2 14.8" stroke="#1d1b17" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M15.6 11.6 L15.6 15.2 L12 15.2" fill="none" stroke="#1d1b17" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>,
    size,
  );
}
