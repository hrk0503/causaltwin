/**
 * @file ScaleSection.tsx
 * @module components/landing/ScaleSection
 *
 * "Built to scale from day one": the feasibility case.
 *
 *   1. Six reasons it scales, each a short, checkable fact about the build.
 *   2. The architecture diagram (CDN → browser worker → optional copilot → Claude).
 *   3. A measured benchmark: analysis time versus number of variables.
 *   4. "From pilot to plant": the roadmap, clearly marked as future work.
 *
 * Claims stay literal: what runs where, what is static, what is rate-limited.
 * Nothing here promises a feature that does not exist; the roadmap row is
 * visibly different (dashed outlines, "Future work" tags).
 */

import type { ReactNode } from 'react';
import { ClockCounterClockwise, Cpu, Factory, FileCsv, Fingerprint, Globe, HandPalm, Plugs, Robot, Stack } from '@phosphor-icons/react/ssr';
import type { BenchmarkResult } from '@/lib/benchmark';
import { ArchitectureDiagram } from './ArchitectureDiagram';
import { BenchmarkChart, formatMs } from './BenchmarkChart';
import { Eyebrow, SectionIntro, type Tone } from './ui';

/** Soft tile colours per tone for the reason icons. */
const TILE: Record<Tone, string> = {
  ember: 'bg-ember-soft text-ember-ink',
  teal: 'bg-teal-soft text-teal-ink',
  caution: 'bg-caution-soft text-caution',
  signal: 'bg-signal-soft text-signal',
  violet: 'bg-violet-soft text-violet-ink',
  stone: 'bg-stone-soft text-ink-2',
};

/** One reason it scales. */
function Reason({ icon, tone, title, children }: { icon: ReactNode; tone: Tone; title: string; children: ReactNode }) {
  return (
    <li
      data-reveal
      className="group rounded-[var(--r-lg)] bg-card p-6 shadow-card ring-1 ring-line transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-float"
    >
      <span aria-hidden className={`grid h-11 w-11 place-items-center rounded-[var(--r-sm)] transition-transform duration-300 group-hover:scale-110 ${TILE[tone]}`}>
        {icon}
      </span>
      <h3 className="mt-4 text-[17px] font-semibold leading-snug text-ink">{title}</h3>
      <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-2">{children}</p>
    </li>
  );
}

/** The scale and feasibility section. */
export function ScaleSection({ benchmark }: { benchmark: BenchmarkResult }) {
  const icon = { size: 24, weight: 'duotone', 'aria-hidden': true } as const;
  const largest = benchmark.points[benchmark.points.length - 1];

  return (
    <section id="scale" aria-labelledby="scale-h" className="scroll-mt-20">
      <div className="mx-auto max-w-[1240px] px-5 py-24 md:px-8 md:py-32">
        <SectionIntro
          id="scale-h"
          eyebrow={
            <Eyebrow tone="violet" icon={<Stack size={15} weight="duotone" aria-hidden />}>
              Scale and feasibility
            </Eyebrow>
          }
          title="It scales with its visitors, not with a server bill."
          lead="The whole causal engine runs inside the visitor’s browser. The site itself is static files; the only server code is one small, optional route for the AI copilot."
        />

        <ul data-stagger className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Reason icon={<Cpu {...icon} />} tone="signal" title="Zero server compute per diagnosis">
            The engine runs in a Web Worker in the visitor’s tab. A thousand visitors bring a thousand CPUs, and the interface never freezes.
          </Reason>
          <Reason icon={<Globe {...icon} />} tone="stone" title="Static pages on a CDN">
            Every page, this one included, is prerendered at build time and served as files. No database, no session store.
          </Reason>
          <Reason icon={<Robot {...icon} />} tone="violet" title="One small serverless route">
            Only the optional AI copilot calls a server. It has per-visitor rate limits, a daily cap, and a spend cap on its API account.
          </Reason>
          <Reason icon={<FileCsv {...icon} />} tone="teal" title="Works today on any CSV">
            Upload sensor logs with one failure column and the same pipeline runs. Without a simulator it skips experiments, and says so.
          </Reason>
          <Reason icon={<Fingerprint {...icon} />} tone="ember" title="Reproducible by seed">
            Every random step is seeded. The same data and seed give the same graph, the same fix and the same numbers, on any machine.
          </Reason>
          <Reason icon={<Factory {...icon} />} tone="caution" title="A new industry is one file">
            A built-in system is one scenario file of causal mechanisms. The engine and the interface need no changes to add one.
          </Reason>
        </ul>

        <div className="mt-8">
          <ArchitectureDiagram />
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <BenchmarkChart benchmark={benchmark} />

          {/* ── Roadmap: clearly future work ── */}
          <div data-reveal className="flex flex-col rounded-[var(--r-xl)] bg-violet-soft p-6 sm:p-8">
            <h3 className="font-display text-[22px] leading-tight text-ink">From pilot to plant</h3>
            <p className="mt-1 text-[14px] text-ink-2">
              {largest ? `Today: up to ${largest.variables} variables in ${formatMs(largest.ms)} on one thread, on recorded logs.` : 'Today: recorded logs.'} Next:
            </p>
            <ol className="mt-6 flex flex-1 flex-col gap-3">
              {[
                { icon: <Plugs {...icon} />, title: 'Live connectors', body: 'Stream readings from plant historians and metrics systems instead of a CSV export.' },
                { icon: <ClockCounterClockwise {...icon} />, title: 'Time-lagged discovery', body: 'Find causes that act with a delay, such as heat that builds up over minutes.' },
                {
                  icon: <HandPalm {...icon} />,
                  title: 'Operator-approved real experiment',
                  body: 'Propose one small, reversible trial on the real line, run only after a person signs off.',
                },
              ].map((r) => (
                <li key={r.title} className="flex gap-3 rounded-[var(--r-md)] border-2 border-dashed border-violet-fill/35 bg-card/60 p-4">
                  <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--r-sm)] bg-card text-violet-ink">
                    {r.icon}
                  </span>
                  <div>
                    <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
                      {r.title}
                      <span className="rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-violet-ink ring-1 ring-violet-fill/30">
                        Future work
                      </span>
                    </p>
                    <p className="mt-0.5 text-[13.5px] leading-snug text-ink-2">{r.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
