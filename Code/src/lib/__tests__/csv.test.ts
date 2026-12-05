/**
 * Tests for the CSV reader (lib/csv.ts): which columns are kept, and what the
 * user is told about the rest.
 *
 * Found 5 Dec by the QA pass: a numeric column with a few text cells ("error",
 * "N/A") was dropped whole, as "not numeric (text or dates)". When that column
 * was the root cause, the diagnosis could not find it.
 */

import { describe, expect, it } from 'vitest';
import { formatRisk, formatValue } from '../format';
import { parseCsv, splitUnit } from '../csv';

/** 300 rows: a signal, a 0/1 failure, a timestamp and a free-text note. */
function file(textEvery = 0) {
  const rows = ['fan speed (%),failure,time,note'];
  for (let i = 0; i < 300; i++) {
    const fan = textEvery && i % textEvery === 0 ? 'error' : String(50 + (i % 17));
    rows.push(`${fan},${i % 5 === 0 ? 1 : 0},2026-12-05T10:${String(i % 60).padStart(2, '0')}:00Z,ok ${i}`);
  }
  return rows.join('\n');
}

describe('parseCsv', () => {
  it('keeps a mostly numeric column and treats its text cells as gaps', () => {
    const p = parseCsv(file(10)); // 30 of 300 cells say "error"
    expect(p.columns.map((c) => c.label)).toContain('fan speed (%)');
    expect(p.textAsGaps).toEqual([{ label: 'fan speed (%)', cells: 30 }]);
    expect(p.droppedRows).toBe(30);
    expect(p.rows).toBe(270);
  });

  it('skips text and date columns with a reason that has no nested brackets', () => {
    const p = parseCsv(file());
    expect(p.skipped).toEqual([
      { label: 'time', reason: 'mostly text or dates, not numbers' },
      { label: 'note', reason: 'mostly text or dates, not numbers' },
    ]);
    for (const s of p.skipped) expect(s.reason).not.toMatch(/[()]/);
    expect(p.textAsGaps).toEqual([]);
  });

  it('still skips a column that is mostly text', () => {
    // Every fan cell is text: the column is skipped, which leaves only the failure
    // column, so the file is refused with the usual message.
    expect(() => parseCsv(file(1))).toThrow(/at least two numeric columns/);
  });
});

describe('splitUnit', () => {
  it('takes a trailing unit out of the header', () => {
    expect(splitUnit('Cooling tower fan speed (%)')).toEqual({ label: 'Cooling tower fan speed', unit: '%' });
    expect(splitUnit('Load [kW]')).toEqual({ label: 'Load', unit: 'kW' });
    expect(splitUnit('Inbound pallets (per hour)')).toEqual({ label: 'Inbound pallets', unit: 'per hour' });
  });

  it('leaves headers without a short trailing unit alone', () => {
    expect(splitUnit('Coolant flow')).toEqual({ label: 'Coolant flow', unit: '' });
    expect(splitUnit('(%)')).toEqual({ label: '(%)', unit: '' });
    expect(splitUnit('Vibration (a very long explanation here)')).toEqual({ label: 'Vibration (a very long explanation here)', unit: '' });
  });
});

describe('number formats read the same everywhere', () => {
  it('puts % on the number, other units after a thin space, thousands with commas', () => {
    expect(formatValue(52.7, '%')).toBe('52.7%');
    expect(formatValue(7587, 'rpm')).toBe('7,587\u2009rpm');
  });

  it('never prints a risk as 0.0%', () => {
    expect(formatRisk(0.0001)).toBe('<0.1%');
    expect(formatRisk(0.093)).toBe('9.3%');
  });
});
