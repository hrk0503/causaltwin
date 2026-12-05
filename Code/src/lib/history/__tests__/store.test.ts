/**
 * Tests for the browser-only run history (lib/history/store.ts): summaries agree
 * with the engine, duplicates collapse, caps hold, tampered storage is dropped,
 * comparisons and CSV exports are correct and safe.
 */

import { describe, expect, it } from 'vitest';
import { analyze } from '@/engine/analyze';
import { factoryScenario } from '@/engine/scenarios/factory';
import { simulate } from '@/engine/scenarios/scm';
import {
  activityCsv,
  compareRuns,
  historyStore,
  MAX_ACTIVITY,
  REPEAT_WINDOW_MS,
  MAX_RUNS,
  parseStored,
  runsCsv,
  summarizeRun,
  withActivity,
  withRun,
  type HistoryState,
  type RunSummary,
} from '../store';

// One real analysis, shared by the tests (the engine is deterministic for a seed).
const result = analyze(simulate(factoryScenario, { samples: 3000, seed: 11 }), factoryScenario, { datasetSeed: 11 }).result;
const run = (over: Partial<RunSummary> = {}): RunSummary => ({
  ...summarizeRun(result, { source: { kind: 'scenario', scenarioId: 'cnc-line-4', seed: 11 }, sourceName: 'CNC Line 4', at: new Date('2026-12-05T09:00:00Z') }),
  ...over,
});

describe('summarizeRun', () => {
  it('says what the dashboard says: coolant flow is the root cause, vibration a decoy', () => {
    const r = run();
    expect(r.rootCause).toBe('Coolant flow');
    expect(r.decoys).toContain('Vibration');
    expect(r.riskNow).toBeGreaterThan(r.riskBefore);
    expect(r.fix?.label).toBe('Coolant flow');
    expect(r.key).toBe('scenario:cnc-line-4:11');
    expect(r.accuracyAfter).not.toBeNull();
  });
});

describe('history list', () => {
  it('moves a repeated run to the top instead of duplicating it', () => {
    let s: HistoryState = { runs: [], activity: [] };
    s = withRun(s, run({ id: 'a' }));
    s = withRun(s, run({ id: 'b', key: 'scenario:checkout-api:3' }));
    s = withRun(s, run({ id: 'c' })); // same key as "a"
    expect(s.runs.map((r) => r.id)).toEqual(['c', 'b']);
  });

  it('keeps at most MAX_RUNS runs and MAX_ACTIVITY lines', () => {
    let s: HistoryState = { runs: [], activity: [] };
    for (let i = 0; i < MAX_RUNS + 5; i++) s = withRun(s, run({ id: `r${i}`, key: `k${i}` }));
    for (let i = 0; i < MAX_ACTIVITY + 5; i++) s = withActivity(s, 'link', `copy ${i}`);
    expect(s.runs).toHaveLength(MAX_RUNS);
    expect(s.activity).toHaveLength(MAX_ACTIVITY);
    expect(s.runs[0].id).toBe(`r${MAX_RUNS + 4}`); // newest first
  });
});

describe('activity log', () => {
  it('logs the same analysis finishing twice in a row once, but a later rerun again', () => {
    // No window in this test environment: the store falls back to memory.
    historyStore.clear();
    const t = Date.parse('2026-12-05T09:00:00Z');
    historyStore.addRun(run({ id: 'x1', at: t }));
    historyStore.addRun(run({ id: 'x2', at: t + 300 })); // double mount / double click
    expect(historyStore.getSnapshot().activity.filter((e) => e.kind === 'analysis')).toHaveLength(1);
    historyStore.addRun(run({ id: 'x3', at: t + REPEAT_WINDOW_MS + 1000 })); // a real rerun
    expect(historyStore.getSnapshot().activity.filter((e) => e.kind === 'analysis')).toHaveLength(2);
    expect(historyStore.getSnapshot().runs).toHaveLength(1); // still one run (same key)
  });
});

describe('stored data is untrusted', () => {
  it('drops malformed, oversized and hostile entries but keeps the valid ones', () => {
    const good = run();
    const raw = JSON.stringify({
      runs: [good, { ...good, riskNow: 7 }, { ...good, rootCause: 'x'.repeat(5000) }, { ...good, extra: '<img src=x onerror=alert(1)>' }, 'nope', null],
      activity: [
        { id: '1', at: 1, kind: 'link', text: 'ok' },
        { id: '2', at: 1, kind: 'rm -rf', text: 'bad kind' },
        { id: '3', at: -5, kind: 'link', text: 'bad time' },
      ],
    });
    const s = parseStored(raw);
    expect(s.runs).toHaveLength(1);
    expect(s.activity).toHaveLength(1);
  });

  it('survives garbage and missing storage', () => {
    expect(parseStored(null)).toEqual({ runs: [], activity: [] });
    expect(parseStored('{not json')).toEqual({ runs: [], activity: [] });
    expect(parseStored('[]')).toEqual({ runs: [], activity: [] });
  });
});

describe('compare and export', () => {
  it('marks only the rows that differ between two runs', () => {
    const a = run();
    const b = run({ at: a.at + 86_400_000, riskNow: 0.31, rootCause: 'Spindle speed' });
    const rows = compareRuns(a, b);
    const changed = rows.filter((r) => r.changed).map((r) => r.label);
    expect(changed).toContain('Failure rate, now');
    expect(changed).toContain('Root cause');
    expect(changed).toContain('Ran on');
    expect(changed).not.toContain('Samples');
  });

  it('writes CSV a spreadsheet cannot execute', () => {
    const hostile = run({ sourceName: '=HYPERLINK("http://evil","x")', source: { kind: 'upload' } });
    const csv = runsCsv([hostile]);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"",""x"")"`);
    const log = activityCsv(withActivity({ runs: [], activity: [] }, 'upload', '@SUM(1+1)').activity);
    expect(log).toContain("'@SUM(1+1)");
    expect(log.split('\r\n')[0]).toContain('timestamp_utc,local_time,action,detail');
  });
});
