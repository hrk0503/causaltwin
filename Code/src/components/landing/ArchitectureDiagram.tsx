/**
 * @file ArchitectureDiagram.tsx
 * @module components/landing/ArchitectureDiagram
 *
 * How CausalTwin is deployed, drawn as a flow: CDN → the visitor's browser tab
 * (interface ⇄ Web Worker running the engine) → an optional serverless copilot
 * route → Claude.
 *
 * DESIGN DECISIONS
 * ----------------
 * - Built from HTML boxes, not one big SVG: real text reflows and stays legible
 *   at 375 px (an SVG would shrink its labels to ~6 px on a phone). The flow is
 *   a column on small screens and a row on wide ones.
 * - Connectors are dashed lines whose dashes travel in the direction of the
 *   data (CSS module `flowX` / `flowY`); they stop under reduced motion.
 * - Colours keep their meanings: signal = data and compute, violet = the AI
 *   copilot, stone = plain infrastructure.
 * - It is a <figure> with a caption: screen readers read the boxes' text in
 *   order; the connectors are decorative and aria-hidden.
 */

import type { CSSProperties, ReactNode } from 'react';
import { AppWindow, Cpu, Globe, Robot, Sparkle } from '@phosphor-icons/react/ssr';
import styles from './landing.module.css';

/**
 * A data-flow connector with a short label. Vertical below `lg`, horizontal at
 * `lg` and up. `tone` sets the dash colour; `back` adds a reverse lane (replies).
 */
function Connector({ label, tone = 'signal', back = false }: { label: string; tone?: 'signal' | 'violet'; back?: boolean }) {
  const flow = { '--flow': tone === 'violet' ? 'var(--violet-fill)' : 'var(--signal-fill)' } as CSSProperties;
  return (
    <div aria-hidden className="flex items-center justify-center gap-3 py-1 lg:flex-col lg:gap-2 lg:px-1 lg:py-0">
      {/* Vertical lanes (phones, tablets). */}
      <span className="flex h-12 gap-1.5 lg:hidden">
        <span className={`${styles.flowY} h-full`} style={flow} />
        {back && <span className={`${styles.flowY} ${styles.reverse} h-full opacity-50`} style={flow} />}
      </span>
      {/* Horizontal lanes (desktop). */}
      <span className="hidden w-full min-w-14 flex-col gap-1.5 lg:flex">
        <span className={`${styles.flowX} w-full`} style={flow} />
        {back && <span className={`${styles.flowX} ${styles.reverse} w-full opacity-50`} style={flow} />}
      </span>
      <span className="max-w-[14ch] text-[12px] font-medium leading-tight text-ink-2 lg:text-center">{label}</span>
    </div>
  );
}

/** One box of the diagram: an icon tile, a title and a short description. */
function Node({ icon, tile, title, children, className = '' }: { icon: ReactNode; tile: string; title: string; children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-[var(--r-lg)] bg-card p-4 shadow-card ring-1 ring-line transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-float ${className}`}
    >
      <span aria-hidden className={`grid h-10 w-10 place-items-center rounded-[var(--r-sm)] ${tile}`}>
        {icon}
      </span>
      <p className="mt-3 text-[15px] font-semibold leading-tight text-ink">{title}</p>
      <div className="mt-1 text-[13px] leading-snug text-ink-2">{children}</div>
    </div>
  );
}

/** The architecture diagram. */
export function ArchitectureDiagram() {
  const icon = { size: 22, weight: 'duotone', 'aria-hidden': true } as const;
  return (
    <figure data-reveal="scale" className="m-0 rounded-[var(--r-xl)] bg-paper p-5 ring-1 ring-line sm:p-8">
      <h3 className="mb-6 font-display text-[22px] leading-tight text-ink">How it runs</h3>
      <div className="grid grid-cols-1 items-center gap-1 lg:grid-cols-[minmax(0,0.9fr)_auto_minmax(0,2fr)_auto_minmax(0,0.95fr)_auto_minmax(0,0.8fr)] lg:gap-0">
        <Node icon={<Globe {...icon} />} tile="bg-stone-soft text-ink-2" title="CDN">
          Static pages, prerendered at build time. No database.
        </Node>

        <Connector label="pages + engine code, once" />

        {/* The visitor's tab: where every diagnosis is computed. */}
        <div className="rounded-[var(--r-lg)] bg-signal-soft p-3 ring-1 ring-signal-fill/25 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-3">
            <p className="flex items-center gap-2 text-[14px] font-semibold text-signal">
              <AppWindow size={18} weight="duotone" aria-hidden /> Visitor’s browser tab
            </p>
            <span className="rounded-full bg-card px-2.5 py-0.5 text-[11.5px] font-semibold text-teal-ink ring-1 ring-teal-fill/40">0 server compute per diagnosis</span>
          </div>
          <div className="grid grid-cols-1 items-center gap-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.25fr)]">
            <div className="rounded-[var(--r-md)] bg-card p-3 ring-1 ring-line">
              <p className="text-[13.5px] font-semibold text-ink">Interface</p>
              <p className="text-[12.5px] leading-snug text-ink-2">React. Your CSV is read here and never uploaded.</p>
            </div>
            {/* Two-way lanes between the UI thread and the worker. */}
            <div aria-hidden className="flex justify-center gap-1.5 py-1 sm:flex-col sm:px-2 sm:py-0">
              <span className={`${styles.flowY} h-8 sm:hidden`} />
              <span className={`${styles.flowY} ${styles.reverse} h-8 opacity-50 sm:hidden`} />
              <span className={`${styles.flowX} hidden w-8 sm:block`} />
              <span className={`${styles.flowX} ${styles.reverse} hidden w-8 opacity-50 sm:block`} />
            </div>
            <div className="rounded-[var(--r-md)] bg-ink p-3 text-white">
              <p className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                <Cpu size={16} weight="duotone" aria-hidden /> Web Worker
              </p>
              <p className="text-[12.5px] leading-snug text-white/80">The engine: discovery, experiments, twin, fix search.</p>
            </div>
          </div>
        </div>

        <Connector label="diagnosis summary only, never rows" tone="violet" back />

        <Node icon={<Robot {...icon} />} tile="bg-violet-soft text-violet-ink" title="Copilot route">
          One small serverless function. Optional. Rate-limited, with a spend cap.
        </Node>

        <Connector label="tool calls" tone="violet" back />

        <Node icon={<Sparkle {...icon} />} tile="bg-brand text-white" title="Claude">
          Answers with the engine’s own numbers.
        </Node>
      </div>
      <figcaption className="mt-6 text-[13px] leading-relaxed text-muted">
        Deployment: everything except the copilot route is static files. More visitors bring more browsers, so diagnosis capacity grows with the audience at no extra server cost.
      </figcaption>
    </figure>
  );
}
