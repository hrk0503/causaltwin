/**
 * @file BenchmarkChart.tsx
 * @module components/landing/BenchmarkChart
 *
 * "Analysis time versus number of variables", measured when the page was built
 * (lib/benchmark.ts). A small column chart drawn with plain HTML.
 *
 * DESIGN DECISIONS
 * ----------------
 * - Honest labelling is part of the component: the caption says where and how
 *   the numbers were measured, and any size skipped for time is listed.
 * - Columns are signal blue (measurements are evidence). Heights are linear in
 *   milliseconds on one shared scale; each column carries its value, so the
 *   chart needs no y-axis.
 * - Accessibility: the visual chart is aria-hidden and a visually hidden table
 *   carries the same data for screen readers.
 * - Columns grow from the baseline on scroll (LandingMotion `data-grow="y"`).
 */

import type { BenchmarkResult } from '@/lib/benchmark';
import { formatCount } from '@/lib/format';

/** Milliseconds as "385 ms" or "1.4 s". */
export function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** The benchmark column chart with its hidden data table. */
export function BenchmarkChart({ benchmark }: { benchmark: BenchmarkResult }) {
  const { points } = benchmark;
  const max = Math.max(...points.map((p) => p.ms), 1);
  return (
    <figure data-reveal className="m-0 flex h-full flex-col rounded-[var(--r-xl)] bg-card p-6 shadow-card ring-1 ring-line sm:p-8">
      <h3 className="font-display text-[22px] leading-tight text-ink">Analysis time vs variables</h3>
      <p className="mt-1 text-[14px] text-ink-2">Full observational diagnosis of {formatCount(benchmark.rows)} rows, from discovery to the fix search.</p>

      {/* Visual chart (the table below carries the same data for assistive tech). */}
      <div aria-hidden data-grow-group className="mt-8 grid flex-1 grid-flow-col items-end gap-3 sm:gap-5" style={{ gridAutoColumns: 'minmax(0, 1fr)', minHeight: 220 }}>
        {points.map((p) => (
          <div key={p.variables} className="flex h-full flex-col items-center justify-end gap-2">
            <span className="num text-[12.5px] font-semibold text-ink">{formatMs(p.ms)}</span>
            <span
              data-grow="y"
              className="w-full max-w-16 rounded-t-[10px] rounded-b-[4px] bg-gradient-to-t from-signal to-signal-fill transition-[filter] duration-200 hover:brightness-110"
              style={{ height: `${Math.max(4, (p.ms / max) * 170)}px` }}
            />
            <span className="num text-[13px] font-semibold text-ink-2">{p.variables}</span>
          </div>
        ))}
      </div>
      <p aria-hidden className="mt-2 text-center text-[12px] text-ink-2">
        variables in the dataset
      </p>

      {/* The wrapper (not the table) is visually hidden: a table ignores a 1 px width and would widen the page. */}
      <div className="sr-only">
        <table>
          <caption>Time of one full observational analysis by number of variables, measured when this page was built</caption>
          <thead>
            <tr>
              <th scope="col">Variables</th>
              <th scope="col">Rows</th>
              <th scope="col">Analysis time</th>
              <th scope="col">Independence tests</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.variables}>
                <th scope="row">{p.variables}</th>
                <td>{p.rows}</td>
                <td>{formatMs(p.ms)}</td>
                <td>{p.testsRun}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <figcaption className="mt-6 border-t border-line pt-4 text-[12.5px] leading-relaxed text-muted">
        Measured on the build machine when this page was built (Node.js, one CPU thread, median of {benchmark.repeats} runs, {benchmark.bootstrapRounds} bootstrap rounds) on random
        linear-Gaussian causal graphs. Your browser runs the same code and may be faster or slower.
        {benchmark.skipped.length > 0 && ` Skipped for time: ${benchmark.skipped.join(', ')} variables.`}
      </figcaption>
    </figure>
  );
}
