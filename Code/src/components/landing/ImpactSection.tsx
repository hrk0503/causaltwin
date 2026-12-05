/**
 * @file ImpactSection.tsx
 * @module components/landing/ImpactSection
 *
 * "If you had followed the dashboard": the business case in one comparison.
 * Two actions on the same system, at the same moment, with the same random seed:
 *
 *   left  (caution)  push the loudest decoy, as a correlation dashboard suggests
 *   right (teal)     apply the twin's smallest recommended fix
 *
 * HONESTY RULES (enforced by the layout)
 * --------------------------------------
 * Every arm shows three numbers with their source spelled out:
 *   "now"                 observed failure rate in the latest window (data)
 *   "twin predicted"      the learned model's prediction (MODEL PREDICTION)
 *   "replayed"            the real simulator re-run with the action (SIMULATOR REPLAY)
 * The big number is the replay, never the prediction. A 20-run average and the
 * second built-in system sit underneath, so the headline is not one lucky run.
 * All numbers come from lib/showcase.ts (computeImpact), at build time.
 */

import type { ReactNode } from 'react';
import { ArrowRight, ArrowsClockwise, Cube, Lightning, TrendDown } from '@phosphor-icons/react/ssr';
import type { Impact, ImpactArm, SystemGrade } from '@/lib/showcase';
import { formatCount, formatRisk, formatSignedPercent } from '@/lib/format';
import { Count, Eyebrow, RiskCount, SectionIntro } from './ui';

/** "Cut vibration by 30%" / "Raise coolant flow by 12%". */
function actionText(arm: ImpactArm) {
  return `${arm.percent < 0 ? 'Cut' : 'Raise'} ${arm.variableLabel.toLowerCase()} by ${Math.abs(arm.percent)}%`;
}

/** Signed change in percentage points with a true minus sign: "−17.3 pts". */
function points(delta: number) {
  const v = delta * 100;
  if (Math.abs(v) < 0.05) return '0.0 pts';
  return `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} pts`;
}

/** A labelled row of the "now → predicted → replayed" ledger. */
function LedgerRow({ icon, label, source, value }: { icon: ReactNode; label: string; source: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-ink/10 py-3 first:border-t-0">
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-card/80 text-ink-2">
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-[14.5px] font-medium text-ink">{label}</p>
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.07em] text-ink-2">{source}</p>
        </div>
      </div>
      <div className="text-right">{value}</div>
    </div>
  );
}

/**
 * One side of the comparison. `kind` picks the colour meaning: caution for the
 * decoy (with the caution-tape band), teal for the fix.
 */
function ArmCard({ arm, kind, windowMinutes, delay }: { arm: ImpactArm; kind: 'decoy' | 'fix'; windowMinutes: number; delay: string }) {
  const decoy = kind === 'decoy';
  const saved = arm.observedMinutes - arm.replayedMinutes;
  const hours = windowMinutes / 60;
  return (
    <article
      data-reveal={decoy ? 'left' : 'right'}
      data-reveal-delay={delay}
      className={`relative flex flex-col overflow-hidden rounded-[var(--r-xl)] p-6 pt-9 transition-transform duration-300 hover:-translate-y-1 sm:p-9 sm:pt-11 ${decoy ? 'bg-caution-soft' : 'bg-teal-soft'}`}
    >
      {/* Top band: caution tape for the decoy, a solid teal bar for the fix. */}
      <span aria-hidden className={`absolute inset-x-0 top-0 h-3 ${decoy ? 'caution-stripes' : 'bg-teal-fill'}`} />
      <p className={`text-[12.5px] font-semibold uppercase tracking-[0.08em] ${decoy ? 'text-caution' : 'text-teal-ink'}`}>
        {decoy ? 'If you followed the dashboard' : 'If you followed the twin'}
      </p>
      <h3 className="mt-2 font-display text-[28px] leading-[1.05] text-ink sm:text-[34px]">{actionText(arm)}</h3>
      <p className="mt-2 text-[14.5px] text-ink-2">
        {decoy
          ? 'The most correlated suspect that experiments refuted, changed generously in the direction its correlation suggests.'
          : 'The smallest single change the twin found that brings risk to its 10% target.'}
      </p>

      {/* The big number is the SIMULATOR REPLAY, never the model's prediction. */}
      <div className="mt-7 flex flex-wrap items-end gap-x-4 gap-y-1">
        <span className="font-display text-[64px] leading-[0.9] text-ink sm:text-[84px]">
          <RiskCount risk={arm.replayedRisk} mono={false} />
        </span>
        <span className="pb-2 text-[14px] text-ink-2">
          failure risk after the change
          <br />
          (was <span className="num">{formatRisk(arm.observedRisk)}</span>, replayed on the simulator)
        </span>
      </div>

      {/* Now vs after, as two bars on the same scale (100% = the current risk). */}
      <div data-grow-group aria-hidden className="mt-6 space-y-2">
        <div className="flex items-center gap-3">
          <span className="w-12 text-[12px] font-semibold text-ink-2">Now</span>
          <span className="h-3 flex-1 rounded-full bg-card/70">
            <span data-grow="x" className="block h-full w-full rounded-full bg-ember-fill" />
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="w-12 text-[12px] font-semibold text-ink-2">After</span>
          <span className="h-3 flex-1 rounded-full bg-card/70">
            <span
              data-grow="x"
              className={`block h-full rounded-full ${decoy ? 'bg-caution-fill' : 'bg-teal-fill'}`}
              style={{ width: `${Math.min(100, (arm.replayedRisk / Math.max(arm.observedRisk, 1e-6)) * 100)}%` }}
            />
          </span>
        </div>
      </div>

      {/* The ledger: where each number comes from. */}
      <div className="mt-7 rounded-[var(--r-lg)] bg-card/60 px-4 py-1 ring-1 ring-ink/5">
        <LedgerRow
          icon={<Lightning size={16} weight="duotone" />}
          label="Failure risk now"
          source="Observed data"
          value={<span className="num text-[16px] font-semibold text-ink">{formatRisk(arm.observedRisk)}</span>}
        />
        <LedgerRow
          icon={<Cube size={16} weight="duotone" />}
          label="Twin predicted"
          source="Model prediction"
          value={
            <span className="num text-[16px] font-semibold text-ink">
              {formatRisk(arm.predictedRisk)}
              <span className="block whitespace-nowrap text-[11.5px] font-normal text-ink-2">
                90%: {formatRisk(arm.predictedLow)}–{formatRisk(arm.predictedHigh)}
              </span>
            </span>
          }
        />
        <LedgerRow
          icon={<ArrowsClockwise size={16} weight="duotone" />}
          label="Replayed"
          source="Simulator replay"
          value={<span className={`num text-[16px] font-semibold ${decoy ? 'text-caution' : 'text-teal-ink'}`}>{formatRisk(arm.replayedRisk)}</span>}
        />
      </div>

      <p className="mt-6 flex items-center gap-2 text-[15px] font-semibold text-ink">
        <TrendDown size={20} weight="duotone" aria-hidden className={decoy ? 'text-caution' : 'text-teal'} />
        {saved > 0 ? (
          <span>
            <Count value={saved} /> fewer trip-minutes in the last {hours.toFixed(1)} hours
          </span>
        ) : (
          <span>
            <span className="num">0</span> trip-minutes saved in the last {hours.toFixed(1)} hours
          </span>
        )}
      </p>
    </article>
  );
}

/** The impact section: decoy versus fix on CNC Line 4, then the 20-run averages and the Checkout API. */
export function ImpactSection({ impact, grades }: { impact: Impact[]; grades: SystemGrade[] }) {
  const main = impact[0];
  const other = impact.slice(1);
  if (!main) return null;
  const runs = grades[0]?.runs ?? 0;
  const gradeOf = (name: string) => grades.find((g) => g.scenario === name);

  return (
    <section id="impact" aria-labelledby="impact-h" className="scroll-mt-20">
      <div className="mx-auto max-w-[1240px] px-5 py-24 md:px-8 md:py-32">
        <SectionIntro
          id="impact-h"
          eyebrow={
            <Eyebrow tone="teal" icon={<TrendDown size={15} weight="duotone" aria-hidden />}>
              Impact
            </Eyebrow>
          }
          title="If you had followed the dashboard."
          lead={
            <>
              Same machine, same moment, same random seed. One team acts on the loudest suspect; the other acts on the twin’s smallest fix. Both actions were replayed on the CNC
              Line 4 simulator when this page was built.
            </>
          }
        />

        <div className="relative mt-14 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <ArmCard arm={main.decoy} kind="decoy" windowMinutes={main.windowMinutes} delay="0" />
          <ArmCard arm={main.fix} kind="fix" windowMinutes={main.windowMinutes} delay="0.12" />
          {/* The "versus" badge between the two cards on wide screens. */}
          <span
            aria-hidden
            className="absolute left-1/2 top-1/2 hidden h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-ink font-display text-[16px] text-white shadow-float ring-4 ring-paper lg:grid"
          >
            vs
          </span>
        </div>

        {/* Not one lucky run: the 20-seed averages, and the second system. */}
        <div data-stagger className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          {impact.map((im) => {
            const g = gradeOf(im.scenarioName);
            if (!g) return null;
            return (
              <div key={im.scenarioId} data-reveal className="rounded-[var(--r-lg)] bg-card p-6 shadow-card ring-1 ring-line">
                <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-ink-2">
                  {im.scenarioName.split(' · ')[0]} · average of {runs} runs (seeds 1–{runs})
                </p>
                <dl className="mt-4 grid grid-cols-2 gap-4">
                  <div>
                    <dt className="text-[13px] text-ink-2">Act on the loudest decoy</dt>
                    <dd className="num mt-1 text-[26px] font-semibold text-caution">{points(g.meanDecoyReplayChange)}</dd>
                  </div>
                  <div>
                    <dt className="text-[13px] text-ink-2">Apply the twin’s fix</dt>
                    <dd className="num mt-1 text-[26px] font-semibold text-teal">{points(g.meanFixReplayChange)}</dd>
                  </div>
                </dl>
                <p className="mt-3 text-[12.5px] leading-relaxed text-muted">Change in replayed failure risk versus the observed latest window. Lower is better.</p>
              </div>
            );
          })}
        </div>

        {other.map((im) => (
          <p key={im.scenarioId} data-reveal className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] text-ink-2">
            <span className="font-semibold text-ink">{im.scenarioName.split(' · ')[0]}, same test:</span>
            {actionText(im.decoy).toLowerCase()} <ArrowRight size={14} aria-hidden /> <span className="num">{formatRisk(im.decoy.observedRisk)}</span> to{' '}
            <span className="num font-semibold text-caution">{formatRisk(im.decoy.replayedRisk)}</span>; {actionText(im.fix).toLowerCase()} <ArrowRight size={14} aria-hidden />{' '}
            <span className="num">{formatRisk(im.fix.observedRisk)}</span> to <span className="num font-semibold text-teal">{formatRisk(im.fix.replayedRisk)}</span> (replays;{' '}
            {formatCount(im.fix.observedMinutes - im.fix.replayedMinutes)} fewer failure minutes).
          </p>
        ))}

        <p data-reveal className="mt-6 max-w-[88ch] text-[13px] leading-relaxed text-muted">
          How this is measured: the latest {main.windowMinutes} minutes of data are the “now” window; one row is one minute. The decoy change is fixed at{' '}
          {formatSignedPercent(main.decoy.percent)} before anything is run, deliberately larger than the fix, to give the decoy a fair chance. The replay re-runs the simulator’s
          true mechanisms with the change applied and the same random seed, so any difference is caused by the change alone. These are simulated systems: on a real plant the replay
          step would be a supervised trial.
        </p>
      </div>
    </section>
  );
}
