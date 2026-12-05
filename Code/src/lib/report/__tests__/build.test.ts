/**
 * @file build.test.ts
 * Tests of the report builders (lib/report/build.ts): CSV escaping and formula
 * injection protection, the Markdown summary, the report model built from a real
 * engine run, and file names.
 */
import { describe, expect, it } from 'vitest';
import { analyze } from '@/engine/analyze';
import { factoryScenario } from '@/engine/scenarios/factory';
import { simulate } from '@/engine/scenarios/scm';
import { BOM, buildReportModel, csvCell, formatBytes, linksCsv, mdText, reportFilename, reportJson, reportMarkdown, slugify, toCsv, variablesCsv, type ReportMeta } from '../build';

// One real, deterministic run of the factory scenario (seed 11, the demo's default).
const result = analyze(simulate(factoryScenario, { samples: 3000, seed: 11 }), factoryScenario, { datasetSeed: 11, seed: 1 }).result;
const meta: ReportMeta = { sourceName: 'CNC Line 4', generatedAt: new Date(2026, 11, 5, 14, 3), seed: 11 };
const model = buildReportModel(result, meta);

describe('csvCell', () => {
  it('leaves plain text and numbers alone', () => {
    expect(csvCell('Coolant flow')).toBe('Coolant flow');
    expect(csvCell(42)).toBe('42');
    expect(csvCell(-12.5)).toBe('-12.5'); // a real negative number stays a number
  });

  it('quotes cells with commas, quotes and line breaks (RFC 4180)', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line 1\nline 2')).toBe('"line 1\nline 2"');
    expect(csvCell('cr\rhere')).toBe('"cr\rhere"');
  });

  it('neutralises spreadsheet formulas in text cells', () => {
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
    expect(csvCell('+1+1')).toBe("'+1+1");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tcmd')).toBe("'\tcmd");
  });

  it('writes empty cells for missing values and yes/no for booleans', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(Number.NaN)).toBe('');
    expect(csvCell(true)).toBe('yes');
    expect(csvCell(false)).toBe('no');
  });
});

describe('toCsv', () => {
  it('starts with a UTF-8 BOM and uses CRLF line endings', () => {
    const csv = toCsv([
      ['a', 'b'],
      [1, 'x,y'],
    ]);
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv).toBe(`${BOM}a,b\r\n1,"x,y"\r\n`);
  });
});

describe('report model', () => {
  it('names the engine’s root cause and the outcome', () => {
    const root = result.attribution.contributions.find((c) => c.causal && c.contribution > 0)!;
    expect(model.variables.find((v) => v.role === 'root cause')?.id).toBe(root.variableId);
    expect(model.variables.find((v) => v.role === 'outcome')?.id).toBe(result.outcomeId);
    expect(model.rootCauses[0].id).toBe(root.variableId);
  });

  it('lists only the root causes the dashboard names, not a 0.2-point side effect', () => {
    // Seed 11: coolant flow explains nearly all of the rise; spindle speed a sliver.
    expect(model.rootCauses.map((r) => r.label)).toEqual(['Coolant flow']);
    expect(reportMarkdown(model)).not.toMatch(/Spindle speed[^\n]*pts/);
  });

  it('only calls a variable a decoy when an experiment refuted it', () => {
    for (const v of model.variables.filter((x) => x.role === 'decoy')) {
      expect(v.verdict).toBe('no-effect');
      expect(v.testedByExperiment).toBe(true);
    }
    for (const d of model.decoys) expect(d.evidence).toMatch(/Held at .* vs .*failure risk/);
  });

  it('copies the fix and its interval from the recommendation, never inventing numbers', () => {
    const best = result.recommendation.fixes.find((f) => f.reachable) ?? result.recommendation.fixes[0];
    expect(model.fix?.predictedRisk).toBe(best.predictedRisk);
    expect(model.fix?.riskLow).toBe(best.riskLow);
    expect(model.fix?.riskHigh).toBe(best.riskHigh);
    expect(model.check?.actualRisk).toBe(result.predictionCheck?.actualRisk);
  });

  it('lists every link of the final graph, confirmed ones first', () => {
    expect(model.links).toHaveLength(result.graph.length);
    const firstUnconfirmed = model.links.findIndex((l) => !l.confirmedByExperiment);
    if (firstUnconfirmed >= 0) expect(model.links.slice(firstUnconfirmed).every((l) => !l.confirmedByExperiment)).toBe(true);
  });
});

describe('CSV exports', () => {
  it('variables: header plus one row per variable', () => {
    const lines = variablesCsv(model).replace(BOM, '').trim().split('\r\n');
    expect(lines[0]).toMatch(/^Variable ID,Name,Unit,Kind,Role,Correlation with failure/);
    expect(lines).toHaveLength(result.variables.length + 1);
  });

  it('links: header plus one row per link', () => {
    const lines = linksCsv(model).replace(BOM, '').trim().split('\r\n');
    expect(lines[0]).toMatch(/^From,To,From ID,To ID,Evidence/);
    expect(lines).toHaveLength(result.graph.length + 1);
  });

  it('protects a hostile variable name from uploaded data', () => {
    const hostile = { ...model, variables: [{ ...model.variables[0], name: '=cmd|" /C calc"!A0' }] };
    const row = variablesCsv(hostile).split('\r\n')[1];
    expect(row).toContain(`"'=cmd|"" /C calc""!A0"`);
  });
});

describe('Markdown summary', () => {
  const md = reportMarkdown(model);

  it('has the title, the sections and the footer', () => {
    expect(md.startsWith('# Failure diagnosis: CNC Line 4')).toBe(true);
    for (const h of ['## Key figures', '## Root causes', '## Recommended fix', '## Causal links', '## Assumptions and limits']) expect(md).toContain(h);
    expect(md).toContain('**Run:** seed 11');
    expect(md).toContain('Generated by CausalTwin. The analysis ran on this device.');
  });

  it('escapes Markdown control characters in data', () => {
    expect(mdText('a|b *c* [d](e) <script>')).toBe('a\\|b \\*c\\* \\[d\\](e) \\<script\\>');
    expect(mdText('two\nlines')).toBe('two lines');
  });
});

describe('JSON and file names', () => {
  it('JSON is the full result, round-trippable', () => {
    expect(JSON.parse(reportJson(result))).toEqual(JSON.parse(JSON.stringify(result)));
  });

  it('file names are descriptive and filesystem-safe', () => {
    expect(reportFilename(meta, 'pdf')).toBe('causaltwin-cnc-line-4-seed11-2026-12-05.pdf');
    expect(reportFilename(meta, 'csv', 'variables')).toBe('causaltwin-cnc-line-4-seed11-2026-12-05-variables.csv');
    expect(reportFilename({ ...meta, sourceName: 'Ünïcode / ../evil "name".csv', seed: null }, 'md')).toBe('causaltwin-unicode-evil-name-2026-12-05.md');
    expect(slugify('')).toBe('data');
  });

  it('formats size hints', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(3300)).toBe('3.2 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB');
  });
});
