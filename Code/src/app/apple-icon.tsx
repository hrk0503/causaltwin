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
  // iOS rounds the corners itself, so the tile fills the square edge to edge.
  return new ImageResponse(
    <div
      style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg, #7a4dff 0%, #2f6bff 100%)' }}
    >
      <svg width="150" height="150" viewBox="4 4 24 24">
        {/* Same geometry as components/ui/Mark.tsx, cropped to the loop. */}
        <path d="M22.4 9.9 A8.6 8.6 0 1 0 22.4 22.1" fill="none" stroke="#fff" strokeWidth="2.7" strokeLinecap="round" />
        <circle cx="22.4" cy="9.9" r="2.8" fill="#fff" />
        <circle cx="16" cy="16" r="3.4" fill="#ff5a1f" stroke="#fff" strokeWidth="1.4" />
      </svg>
    </div>,
    size,
  );
}
