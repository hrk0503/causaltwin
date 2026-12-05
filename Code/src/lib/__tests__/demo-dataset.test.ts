/**
 * End-to-end check of the demo-video datasets in `Data/demo/` (made by
 * `Data/tools/make_demo_data.py`). Each file is pushed through exactly what the
 * "Upload CSV" button does: parseCsv() -> toDataset() with the roles the README
 * tells the presenter to tick -> analyze(dataset, null) with default options (no
 * simulator, so passive data only). The planted ground truth must come out:
 *   - the planted root cause is the top root cause and the headline names it,
 *   - the loud decoys get no blame and have no causal path to the failure,
 *   - the smallest fix moves the right lever in the right direction,
 *   - it all finishes quickly.
 *
 * A file that is missing is skipped (the data folder lives outside Code/).
 * Set DEMO_DATA_DIR to test files generated elsewhere (e.g. other seeds).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyze } from '@/engine/analyze';
import { parseCsv, toDataset } from '@/lib/csv';

const DATA_DIR = process.env.DEMO_DATA_DIR ?? path.resolve(process.cwd(), '..', 'Data', 'demo');
const VERBOSE = !!process.env.DEMO_VERBOSE;

interface Case {
  file: string;
  outcome: string;
  /** Columns ticked "You control it". */
  actionable: string[];
  /** Columns ticked "External". */
  exogenous: string[];
  root: string;
  /** Loud decoys: correlated with failure, no causal effect. */
  decoys: string[];
  /** Expected sign of the recommended change to the root cause. */
  fixSign: 1 | -1;
  /** Columns ignored by the parser (text timestamps). */
  skipped: string[];
}

const CASES: Case[] = [
  {
    file: 'brindlewood_compressor_c3.csv',
    outcome: 'compressor_trip',
    actionable: ['cooling_tower_fan_speed', 'dock_door_open_time_min_h'],
    exogenous: ['ambient_wet_bulb_temp_c', 'inbound_pallets_per_h'],
    root: 'cooling_tower_fan_speed',
    decoys: ['compressor_vibration_mm_s', 'motor_current_a'],
    fixSign: 1,
    skipped: ['timestamp'],
  },
  {
    file: 'tallyline_checkout_api.csv',
    outcome: 'auth_failure',
    actionable: ['db_connection_pool_size', 'client_retry_limit'],
    exogenous: ['checkout_requests_per_min'],
    root: 'db_connection_pool_size',
    decoys: ['api_cpu', 'error_log_lines_per_min'],
    fixSign: 1,
    skipped: ['timestamp'],
  },
];

for (const c of CASES) {
  const file = path.join(DATA_DIR, c.file);
  const present = fs.existsSync(file);

  describe.skipIf(!present)(`demo dataset ${c.file}`, () => {
    // Same steps as UploadDialog: parse, set roles, analyze with no simulator.
    const parsed = present ? parseCsv(fs.readFileSync(file, 'utf8')) : null!;
    const dataset = present ? toDataset(parsed, { outcomeId: c.outcome, actionable: new Set(c.actionable), exogenous: new Set(c.exogenous) }) : null!;
    const started = performance.now();
    const { result } = present ? analyze(dataset, null) : { result: null! };
    const elapsedMs = performance.now() - started;

    if (present && VERBOSE) {
      const r = result;
      console.log(`\n=== ${c.file} (${Math.round(elapsedMs)} ms) ===`);
      console.log(r.narrative.headline);
      console.log(r.narrative.summary);
      console.log(r.narrative.bullets.join('\n'));
      console.log(r.narrative.caveats.join('\n'));
      console.log('graph:', r.graph.map((e) => `${e.from}${e.status === 'undirected' ? ' — ' : ' → '}${e.to} (${e.stability.toFixed(2)})`).join(', '));
      console.log('attribution:', r.attribution.contributions.map((a) => `${a.variableId}=${(a.contribution * 100).toFixed(1)}pt`).join(', '));
      console.log('fixes:', r.recommendation.fixes.map((f) => `${f.variableId} ${f.percent}% -> ${(f.predictedRisk * 100).toFixed(1)}%`).join(', '));
      console.log('corr:', r.variables.map((v) => `${v.id}=${v.correlationWithOutcome.toFixed(2)}${v.causalPathToOutcome ? '*' : ''}`).join(', '));
    }

    it('parses like an upload: timestamp skipped, outcome binary, roles applied', () => {
      expect(parsed.droppedRows).toBe(0);
      expect(parsed.skipped.map((s) => s.label)).toEqual(c.skipped);
      expect(parsed.columns.find((col) => col.id === c.outcome)?.binary).toBe(true);
      for (const id of [...c.actionable, ...c.exogenous, c.root, ...c.decoys]) expect(parsed.columns.some((col) => col.id === id)).toBe(true);
      expect(result.dataset.source).toBe('uploaded');
      expect(result.experiments).toBeNull();
    });

    it('failure risk rose between the healthy past and now', () => {
      expect(result.attribution.currentRisk - result.attribution.referenceRisk).toBeGreaterThan(0.1);
    });

    it('names the planted root cause', () => {
      const root = result.attribution.contributions.find((a) => a.causal && a.contribution > 0.005);
      expect(root?.variableId).toBe(c.root);
      // It explains most of the rise.
      const rise = result.attribution.currentRisk - result.attribution.referenceRisk;
      expect(root!.contribution / rise).toBeGreaterThan(0.6);
      const label = result.variables.find((v) => v.id === c.root)!.label.toLowerCase();
      expect(result.narrative.headline.toLowerCase()).toContain(label);
    });

    it('does not blame the loud decoys', () => {
      for (const id of c.decoys) {
        const v = result.variables.find((x) => x.id === id)!;
        expect(Math.abs(v.correlationWithOutcome)).toBeGreaterThan(0.2); // they ARE loud...
        expect(v.causalPathToOutcome).toBe(false); // ...but not causes
        const a = result.attribution.contributions.find((x) => x.variableId === id)!;
        expect(a.contribution).toBeLessThan(0.005);
      }
    });

    it('recommends moving the root-cause lever in the right direction', () => {
      const best = result.recommendation.fixes[0];
      expect(best.variableId).toBe(c.root);
      expect(best.reachable).toBe(true);
      expect(Math.sign(best.percent)).toBe(c.fixSign);
      expect(best.predictedRisk).toBeLessThan(result.attribution.currentRisk / 2);
      // The other lever is correctly reported as doing nothing.
      const others = c.actionable.filter((id) => id !== c.root);
      for (const id of others) expect(result.recommendation.noEffect.some((f) => f.variableId === id)).toBe(true);
    });

    it('finishes in a few seconds', () => {
      expect(elapsedMs).toBeLessThan(15_000);
    });
  });
}
