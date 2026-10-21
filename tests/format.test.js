import test from 'node:test';
import assert from 'node:assert/strict';
import {
  csvCell,
  localDay,
  localInput,
  toInstant,
  hours,
  percent,
} from '../src/js/utils/format.js';

test('CSV protects formulas, control prefixes, quotes and multiline values', () => {
  for (const value of [
    '=1+1',
    '+SUM(A1:A2)',
    '-2+3',
    '@SUM(A1:A2)',
    '  =HYPERLINK("x")',
    '\t=1+1',
    '\rcommand',
  ]) {
    assert.ok(csvCell(value).startsWith('"\''), `Unsafe: ${value}`);
  }
  assert.equal(csvCell('Manila, PH'), '"Manila, PH"');
  assert.equal(csvCell('A "quoted" value'), '"A ""quoted"" value"');
  assert.equal(csvCell('line\nnext'), '"line\nnext"');
});
test('Manila local day and form conversions preserve overnight schedules', () => {
  assert.equal(localDay('2026-10-20T16:01:00Z'), '2026-10-21');
  assert.equal(localInput('2026-10-20T16:01:00Z'), '2026-10-21T00:01');
  assert.equal(toInstant('2026-10-21T00:01'), '2026-10-20T16:01:00.000Z');
});
test('Duration and rates handle empty denominators and overnight totals', () => {
  assert.equal(hours(25.5), '25h 30m');
  assert.equal(hours(0), '0h 0m');
  assert.equal(hours(null), '—');
  assert.equal(percent(0, 0), '—');
  assert.equal(percent(1, 4), '25%');
});
