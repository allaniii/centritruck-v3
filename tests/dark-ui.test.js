import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { aggregateActivity } from '../src/js/utils/activity.js';
import { renderActivity } from '../src/js/components/activity-heatmap.js';
import { quickSearch } from '../src/js/components/quick-search.js';
import { operationsChart } from '../src/js/components/operations-chart.js';

const now = new Date('2026-10-30T12:00:00+08:00');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function dom(markup) {
  const { document, window } = parseHTML(`<html><body>${markup}</body></html>`);
  Object.assign(globalThis, { document, window, CustomEvent: window.CustomEvent });
  return document;
}

test('Activity counts use Manila weekday/time boundaries and exclude cancelled/out-of-range records', () => {
  const rows = [
    { starts_at: '2026-10-25T16:00:00Z' }, // Monday, midnight in Manila.
    { starts_at: '2026-10-26T03:59:59+08:00' },
    { starts_at: '2026-10-26T04:00:00+08:00' },
    { starts_at: '2026-10-26T10:00:00+08:00', status: 'Cancelled' },
    { starts_at: '2026-10-31T00:00:00+08:00' },
    { starts_at: '2025-01-01T00:00:00+08:00' },
    { starts_at: 'invalid' },
  ];
  const { counts, total } = aggregateActivity(rows, 'week', now);
  assert.equal(counts[0][0], 2);
  assert.equal(counts[1][0], 1);
  assert.equal(total, 3);
  assert.equal(aggregateActivity([], 'year', now).total, 0);
});

test('Heatmap exposes exact values on hover and tap and supports arrow-key focus', () => {
  const document = dom('<div id="heatmap"></div>');
  const target = document.querySelector('#heatmap');
  renderActivity(target, aggregateActivity([{ starts_at: '2026-10-26T04:00:00+08:00' }], 'week', now));
  const cells = [...target.querySelectorAll('button')];
  assert.equal(cells.length, 42);
  assert.equal(cells.filter(c => c.getAttribute('tabindex') === '0').length, 1);
  cells[7].dispatchEvent(new window.Event('pointerenter'));
  assert.match(target.querySelector('.heatmap-readout').textContent, /Mon, 04–08 Manila: 1 scheduled trip/);
  cells[7].click();
  assert.equal(cells[7].getAttribute('aria-pressed'), 'true');
  let focused = false;
  cells[14].focus = () => { focused = true; };
  const key = new window.Event('keydown');
  key.key = 'ArrowDown';
  cells[7].dispatchEvent(key);
  assert.equal(focused, true);
});

test('Quick search filters authorized navigation and opens/closes with focus restoration', () => {
  const document = dom('<nav><a href="/driver/dashboard.html">Dashboard</a><a href="/driver/my-truck.html">My Truck</a></nav>');
  const toggle = quickSearch(document.querySelector('nav'));
  document.body.append(toggle);
  const dialog = document.querySelector('dialog');
  const input = dialog.querySelector('input');
  let restored = false, inputFocused = false;
  toggle.focus = () => { restored = true; };
  input.focus = () => { inputFocused = true; };
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new window.Event('close')); };
  toggle.click();
  assert.equal(dialog.open, true);
  assert.equal(inputFocused, true);
  assert.equal(dialog.querySelectorAll('.quick-search-results a').length, 2);
  input.value = 'truck';
  input.dispatchEvent(new window.Event('input'));
  assert.equal(dialog.querySelector('.quick-search-results a').getAttribute('href'), '/driver/my-truck.html');
  input.value = '<img src=x onerror=alert(1)>';
  input.dispatchEvent(new window.Event('input'));
  assert.equal(dialog.querySelectorAll('.quick-search-results a, .quick-search-results img').length, 0);
  assert.match(dialog.textContent, /No matching modules/);
  dialog.querySelector('button').click();
  assert.equal(dialog.open, false);
  assert.equal(restored, true);
  assert.equal(document.body.classList.contains('locked'), false);
});

test('Dashboard periods share real chart/heatmap data and retain both when requests fail or arrive late', async () => {
  const document = dom('<div id="dashboard-period"></div><section class="card"><div class="card-head"><h2>Weekly Operations</h2></div><div><canvas></canvas></div><p id="summary"></p></section><div id="activity-heatmap"></div>');
  const calls = [], draws = [];
  let fail = false, deferred;
  const rows = [{ starts_at: '2026-10-26T04:00:00+08:00' }];
  const controller = operationsChart({
    canvas: document.querySelector('canvas'), summary: document.querySelector('#summary'),
    renderChart: (_canvas, labels, series) => draws.push({ labels, series }),
    loadRows: async (table, options) => {
      calls.push({ table, options });
      if (fail) throw Error('Offline');
      if (deferred) return new Promise(resolve => { deferred.resolve = resolve; });
      return rows;
    },
  });
  await controller.refresh([], now.toISOString());
  assert.equal(draws.at(-1).series[0].data.reduce((a, b) => a + b), 1);
  assert.match(document.querySelector('.heatmap-caption').textContent, /^1 non-cancelled/);
  assert.equal(calls[0].table, 'dispatches');
  assert.deepEqual(calls[0].options.filters.at(-1), ['neq', 'status', 'Cancelled']);
  const controls = [...document.querySelectorAll('#dashboard-period button')];
  assert.equal(controls.length, 3);
  const before = document.querySelector('#activity-heatmap').innerHTML;
  fail = true; controls[1].click(); await tick();
  assert.equal(document.querySelector('#activity-heatmap').innerHTML, before);
  assert.equal(draws.length, 1);
  assert.equal(controls[0].getAttribute('aria-pressed'), 'true');
  fail = false; deferred = {}; controls[1].click(); await tick();
  const pending = deferred; deferred = null;
  controls[2].click(); await tick();
  assert.equal(draws.at(-1).labels.length, 12);
  pending.resolve([]); await tick();
  assert.equal(draws.at(-1).labels.length, 12);
  assert.match(document.querySelector('.heatmap-caption').textContent, /^1 non-cancelled/);
  assert.equal(controls[2].getAttribute('aria-pressed'), 'true');
});
