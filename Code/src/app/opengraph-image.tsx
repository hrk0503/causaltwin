/**
 * @file opengraph-image.tsx
 * @module app/opengraph-image
 *
 * The 1200×630 social card shown when a CausalTwin link is shared (Open Graph and
 * Twitter/X). Rendered once at build time. Every page inherits it.
 *
 * The picture is the product's idea in one glance, in the "Signal Lab" palette:
 * the real causal chain of the CNC Line 4 example (coolant flow → bearing
 * temperature → overheat trip, in ember) next to the loud decoy (vibration,
 * in caution yellow with the caution-tape motif) that an experiment refuted,
 * and the verified fix in teal. Variable names are the factory scenario's own.
 *
 * Implementation notes: next/og renders a subset of CSS with flexbox only, so
 * every container sets `display: flex`; colours are literal hex values because
 * the design tokens (CSS variables) do not exist inside the image renderer.
 */

import { ImageResponse } from 'next/og';
import { SITE } from '@/lib/site';

export const alt = 'CausalTwin: dashboards show what moved, CausalTwin finds what caused it.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Design tokens from globals.css (v2, "Signal Lab"), as literal colours.
const PAPER = '#f4f5f9';
const CARD = '#ffffff';
const INK = '#0b1020';
const INK_2 = '#343b4f';
const EMBER = '#c73a06'; // text-safe ember
const EMBER_FILL = '#ff5a1f';
const EMBER_SOFT = '#ffe7dc';
const CAUTION_FILL = '#ffc21a';
const CAUTION_SOFT = '#fff4cc';
const TEAL = '#007a52';
const TEAL_FILL = '#12c27e';
const TEAL_SOFT = '#d6f8e9';
const VIOLET = '#5b36f2';
const LINE = '#e0e3ec';

/** The brand mark (same drawing as components/ui/Mark.tsx), sized for the card. */
function Mark({ size: s }: { size: number }) {
  return (
    <svg width={s} height={s} viewBox="0 0 32 32">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7a4dff" />
          <stop offset="1" stopColor="#2f6bff" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#g)" />
      <path d="M22.4 9.9 A8.6 8.6 0 1 0 22.4 22.1" fill="none" stroke="#fff" strokeWidth="2.7" strokeLinecap="round" />
      <circle cx="22.4" cy="9.9" r="2.8" fill="#fff" />
      <circle cx="16" cy="16" r="3.4" fill={EMBER_FILL} stroke="#fff" strokeWidth="1.4" />
    </svg>
  );
}

/** One node of the illustration: a rounded box with a label and a small role line. */
function Node({
  x,
  y,
  label,
  role,
  border,
  bg,
  roleColor,
  dashed,
}: {
  x: number;
  y: number;
  label: string;
  role: string;
  border: string;
  bg: string;
  roleColor: string;
  dashed?: boolean;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: 220,
        height: 74,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        paddingLeft: 20,
        borderRadius: 16,
        border: `3px ${dashed ? 'dashed' : 'solid'} ${border}`,
        background: bg,
        boxShadow: '0 12px 28px -14px rgba(16,24,56,0.35)',
      }}
    >
      <div style={{ display: 'flex', fontSize: 24, color: INK, fontWeight: 700 }}>{label}</div>
      <div style={{ display: 'flex', fontSize: 16, color: roleColor, marginTop: 2 }}>{role}</div>
    </div>
  );
}

/** Builds the social card image. */
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        position: 'relative',
        padding: '60px 64px',
        color: INK,
        background: PAPER,
        // Soft colour blobs, as on the landing page hero (violet, blue, ember).
        backgroundImage:
          'radial-gradient(circle at 8% 0%, rgba(108,71,255,0.28), transparent 42%), radial-gradient(circle at 92% 18%, rgba(47,107,255,0.22), transparent 40%), radial-gradient(circle at 70% 105%, rgba(255,90,31,0.20), transparent 40%)',
      }}
    >
      {/* Left: brand and promise */}
      <div style={{ display: 'flex', flexDirection: 'column', width: 590, justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 38, fontWeight: 700, letterSpacing: -1 }}>
          <Mark size={52} />
          <div style={{ display: 'flex' }}>
            Causal<span style={{ color: VIOLET }}>Twin</span>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', fontSize: 60, lineHeight: 1.04, letterSpacing: -2, fontWeight: 700 }}>Dashboards show what moved.</div>
          <div style={{ display: 'flex', fontSize: 60, lineHeight: 1.04, letterSpacing: -2, fontWeight: 700, color: EMBER }}>CausalTwin finds what caused it.</div>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {['Causal discovery', 'Experiments on a twin', 'In your browser'].map((t) => (
            <div
              key={t}
              style={{
                display: 'flex',
                flexShrink: 0,
                whiteSpace: 'nowrap',
                alignItems: 'center',
                height: 42,
                fontSize: 18,
                color: INK_2,
                background: CARD,
                border: `1.5px solid ${LINE}`,
                borderRadius: 999,
                padding: '0 16px',
              }}
            >
              {t}
            </div>
          ))}
        </div>
      </div>

      {/* Right: the real causal chain, the refuted decoy and the fix */}
      <div style={{ display: 'flex', position: 'relative', width: 482, height: 510 }}>
        <svg width="482" height="510" style={{ position: 'absolute', left: 0, top: 0 }}>
          <defs>
            <marker id="a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0 0 L10 5 L0 10 z" fill={EMBER_FILL} />
            </marker>
          </defs>
          {/* The causal path into the failure. */}
          <line x1="140" y1="134" x2="140" y2="208" stroke={EMBER_FILL} strokeWidth="5" markerEnd="url(#a)" />
          <line x1="140" y1="290" x2="140" y2="364" stroke={EMBER_FILL} strokeWidth="5" markerEnd="url(#a)" />
          {/* The decoy: correlated with failures, no arrow into them. */}
          <line x1="372" y1="290" x2="240" y2="388" stroke="#8a90a2" strokeWidth="3" strokeDasharray="3 9" strokeLinecap="round" />
        </svg>
        <Node x={30} y={56} label="Coolant flow" role="root cause · tested" border={EMBER_FILL} bg={CARD} roleColor={EMBER} />
        <Node x={30} y={212} label="Bearing temp" role="on the causal path" border={INK} bg={CARD} roleColor={INK_2} />
        <Node x={30} y={368} label="Overheat trip" role="the failure" border={EMBER_FILL} bg={EMBER_SOFT} roleColor={EMBER} />
        <Node x={262} y={212} label="Vibration" role="decoy · no effect" border={INK} bg={CAUTION_SOFT} roleColor={INK_2} dashed />
        {/* Caution tape on the decoy (the "looks guilty, proven harmless" motif). */}
        <div
          style={{
            position: 'absolute',
            left: 262,
            top: 188,
            width: 220,
            height: 14,
            borderRadius: 7,
            backgroundImage: `repeating-linear-gradient(-45deg, ${CAUTION_FILL} 0px, ${CAUTION_FILL} 10px, ${INK} 10px, ${INK} 20px)`,
          }}
        />
        {/* The fix, verified. */}
        <div
          style={{
            position: 'absolute',
            left: 262,
            top: 56,
            width: 220,
            display: 'flex',
            flexDirection: 'column',
            padding: '12px 16px',
            borderRadius: 16,
            background: TEAL_SOFT,
            borderLeft: `8px solid ${TEAL_FILL}`,
          }}
        >
          <div style={{ display: 'flex', fontSize: 16, color: TEAL, fontWeight: 700, letterSpacing: 1 }}>SMALLEST FIX</div>
          <div style={{ display: 'flex', fontSize: 21, color: INK, marginTop: 2 }}>Raise coolant flow</div>
          <div style={{ display: 'flex', fontSize: 16, color: INK_2, marginTop: 2 }}>checked on a replay</div>
        </div>
      </div>
      <div style={{ position: 'absolute', right: 64, bottom: 28, display: 'flex', fontSize: 16, color: INK_2 }}>{`${SITE.name} · hackathon challenge ${SITE.challenge}`}</div>
    </div>,
    size,
  );
}
