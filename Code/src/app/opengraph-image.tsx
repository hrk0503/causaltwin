/**
 * @file opengraph-image.tsx
 * @module app/opengraph-image
 *
 * The 1200×630 social card shown when a CausalTwin link is shared (Open Graph and
 * Twitter/X). Rendered once at build time. Every page inherits it.
 *
 * The picture is the product's idea in one glance: a loud, correlated signal that
 * is not the cause (dashed, grey) next to the quiet one that is (ember arrow).
 */

import { ImageResponse } from 'next/og';
import { SITE } from '@/lib/site';

export const alt = 'CausalTwin: dashboards show what moved, CausalTwin finds what caused it.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const INK = '#1d1b17';
const EMBER = '#c2410c';
const STONE = '#8f897c';
const PAPER = '#f5f2eb';
const MUTED = '#6b6558';

/** One labelled node of the illustration. */
function Node({ x, y, label, color, dashed }: { x: number; y: number; label: string; color: string; dashed?: boolean }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: 190,
        height: 64,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 14,
        border: `2.5px ${dashed ? 'dashed' : 'solid'} ${color}`,
        background: '#fbfaf6',
        color: color === STONE ? MUTED : INK,
        fontSize: 24,
      }}
    >
      {label}
    </div>
  );
}

export default function OpengraphImage() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', background: PAPER, padding: '64px 72px', color: INK, position: 'relative' }}>
      {/* Left: brand and promise */}
      <div style={{ display: 'flex', flexDirection: 'column', width: 600, justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 34, fontWeight: 600 }}>
          <svg width="44" height="44" viewBox="0 0 24 24">
            <circle cx="6" cy="7" r="3.2" fill={INK} />
            <circle cx="18" cy="17" r="3.2" fill={EMBER} />
            <path d="M8.6 9.2 L15.2 14.8" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
            <path d="M15.6 11.6 L15.6 15.2 L12 15.2" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {SITE.name}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 58, lineHeight: 1.08, letterSpacing: -1.5 }}>Dashboards show what moved.</div>
          <div style={{ fontSize: 58, lineHeight: 1.08, letterSpacing: -1.5, color: EMBER }}>CausalTwin finds what caused it.</div>
        </div>
        <div style={{ fontSize: 22, color: MUTED }}>Causal discovery, checked on a digital twin.</div>
      </div>

      {/* Right: the real causal chain, and a correlated decoy that tested as no effect */}
      <div style={{ display: 'flex', position: 'relative', width: 440, height: 502 }}>
        <svg width="440" height="502" style={{ position: 'absolute', left: 0, top: 0 }}>
          <defs>
            <marker id="a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0 0 L10 5 L0 10 z" fill={EMBER} />
            </marker>
          </defs>
          <line x1="95" y1="152" x2="95" y2="232" stroke={EMBER} strokeWidth="4" markerEnd="url(#a)" />
          <line x1="95" y1="300" x2="95" y2="380" stroke={EMBER} strokeWidth="4" markerEnd="url(#a)" />
          <line x1="345" y1="300" x2="200" y2="398" stroke={STONE} strokeWidth="3" strokeDasharray="3 9" strokeLinecap="round" />
        </svg>
        <Node x={0} y={88} label="Coolant flow" color={EMBER} />
        <Node x={0} y={236} label="Bearing temp" color={INK} />
        <Node x={0} y={384} label="Overheat trip" color={EMBER} />
        <Node x={250} y={236} label="Vibration" color={STONE} dashed />
        <div style={{ position: 'absolute', left: 250, top: 158, width: 190, display: 'flex', flexDirection: 'column', fontSize: 19, lineHeight: 1.3, color: MUTED }}>
          <div style={{ display: 'flex' }}>Moves with failures.</div>
          <div style={{ display: 'flex' }}>Tested: no effect.</div>
        </div>
      </div>
    </div>,
    size,
  );
}
