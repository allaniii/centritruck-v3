import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { aggregateActivity, activityLevel, activityLevels } from '../src/js/utils/activity.js';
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

test('Activity splits actual trip duration across Manila four-hour windows and midnight', () => {
  const rows = [
    { departed_at: '2026-10-26T03:30:00+08:00', completed_at: '2026-10-26T05:30:00+08:00', status: 'Delivered' },
    { departed_at: '2026-10-25T15:30:00Z', completed_at: '2026-10-25T16:30:00Z', status: 'Delivered' },
    { departed_at: '2026-10-30T11:30:00+08:00', completed_at: null, status: 'On the Way' },
    { starts_at: '2026-10-26T10:00:00+08:00', status: 'Scheduled' },
    { departed_at: '2026-10-31T00:00:00+08:00', completed_at: null, status: 'On the Way' },
    { departed_at: '2025-01-01T00:00:00+08:00', completed_at: '2025-01-01T08:00:00+08:00', status: 'Delivered' },
    { departed_at: 'invalid' },
  ];
  const { minutes, totalMinutes } = aggregateActivity(rows, now);
  assert.equal(minutes[0][1], 60);
  assert.equal(minutes[1][1], 90);
  assert.equal(minutes[5][0], 30);
  assert.equal(minutes[2][5], 30);
  assert.equal(totalMinutes, 210);
  assert.equal(aggregateActivity([], now).totalMinutes, 0);
});

test('Activity clips trips to the visible week, counts time before cancellation and never double-counts overlaps', () => {
  const { minutes, totalMinutes } = aggregateActivity([
    { departed_at: '2026-10-24T23:00:00+08:00', completed_at: '2026-10-25T01:00:00+08:00', status: 'Cancelled' },
    { departed_at: '2026-10-26T00:00:00+08:00', completed_at: '2026-10-26T10:00:00+08:00', status: 'Delivered' },
    { departed_at: '2026-10-26T02:00:00+08:00', completed_at: '2026-10-26T06:00:00+08:00', status: 'Delivered' },
    { departed_at: '2026-10-27T02:00:00+08:00', completed_at: null, status: 'Delivered' },
  ], now);
  assert.equal(minutes[0][0], 60);
  assert.deepEqual([minutes[0][1], minutes[1][1], minutes[2][1]], [240, 240, 120]);
  assert.ok(minutes.flat().every(value => value <= 240));
  assert.equal(totalMinutes, 660);
});

test('Heatmap exposes exact values on hover and tap and supports arrow-key focus', () => {
  const document = dom('<div id="heatmap"></div>');
  const target = document.querySelector('#heatmap');
  renderActivity(target, aggregateActivity([{ departed_at: '2026-10-26T04:00:00+08:00', completed_at: '2026-10-26T05:30:00+08:00', status: 'Delivered' }], now));
  const cells = [...target.querySelectorAll('button')];
  assert.equal(cells.length, 42);
  assert.equal(cells.filter(c => c.getAttribute('tabindex') === '0').length, 1);
  cells[8].dispatchEvent(new window.Event('pointerenter'));
  assert.match(target.querySelector('.heatmap-readout').textContent, /Oct\. 26 \(Mon\), 04–08 Manila: 1h 30m on trip · 38%/);
  cells[8].click();
  assert.equal(cells[8].getAttribute('aria-pressed'), 'true');
  let focused = false;
  cells[15].focus = () => { focused = true; };
  const key = new window.Event('keydown');
  key.key = 'ArrowDown';
  cells[8].dispatchEvent(key);
  assert.equal(focused, true);
});

test('Activity brightness follows fixed time thresholds and dates, regardless of trip count', () => {
  assert.deepEqual([0, 1, 60, 61, 120, 121, 180, 181, 240].map(activityLevel), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  const document = dom('<div id="heatmap"></div>');
  const target = document.querySelector('#heatmap');
  renderActivity(target, aggregateActivity([{ departed_at: '2026-10-26T04:00:00+08:00', completed_at: '2026-10-26T04:10:00+08:00', status: 'Delivered' }], now));
  assert.equal(target.querySelectorAll('button')[8].dataset.level, '1');
  assert.deepEqual([...target.querySelectorAll('.heatmap-legend-item')].map(item => item.textContent), activityLevels);
  assert.equal(target.querySelectorAll('.heatmap-date')[5].textContent, 'Oct. 30');
  assert.equal(target.querySelectorAll('.heatmap-day')[5].lastElementChild.textContent, 'Fri');
  assert.match(target.querySelector('.heatmap-caption').textContent, /10m recorded on trips/);
});

test('Activity headers stay fixed through Saturday and all switch to the next week on Sunday in Manila', () => {
  const document = dom('<div id="heatmap"></div>');
  const target = document.querySelector('#heatmap');
  const rows = [
    { departed_at: '2026-11-27T12:00:00+08:00', completed_at: '2026-11-27T12:07:00+08:00', status: 'Delivered' },
    { departed_at: '2026-11-28T23:30:00+08:00', completed_at: null, status: 'On the Way' },
  ];
  const headers = () => [...target.querySelectorAll('.heatmap-day')].map(header => header.textContent);
  const thisWeek = ['Nov. 22Sun', 'Nov. 23Mon', 'Nov. 24Tue', 'Nov. 25Wed', 'Nov. 26Thu', 'Nov. 27Fri', 'Nov. 28Sat'];
  renderActivity(target, aggregateActivity(rows, new Date('2026-11-27T18:00:00+08:00')));
  assert.deepEqual(headers(), thisWeek);
  assert.match(target.querySelectorAll('button')[26].title, /Nov\. 27 \(Fri\).*7m on trip/);
  assert.match(target.querySelectorAll('button')[41].title, /Nov\. 28 \(Sat\).*0m on trip/);
  renderActivity(target, aggregateActivity(rows, new Date('2026-11-28T15:59:00Z')));
  assert.deepEqual(headers(), thisWeek);
  assert.match(target.querySelectorAll('button')[41].title, /Nov\. 28 \(Sat\).*29m on trip/);
  renderActivity(target, aggregateActivity(rows, new Date('2026-11-28T16:15:00Z')));
  assert.deepEqual(headers(), ['Nov. 29Sun', 'Nov. 30Mon', 'Dec. 1Tue', 'Dec. 2Wed', 'Dec. 3Thu', 'Dec. 4Fri', 'Dec. 5Sat']);
  assert.match(target.querySelector('button').title, /Nov\. 29 \(Sun\).*15m on trip/);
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

test('Trip report filters retain the chart on failure, ignore stale responses and leave driving activity independent', async () => {
  const document = dom('<section class="card"><div class="card-head"><h2>Trip Report</h2></div><div><canvas id="trips"></canvas></div><p id="summary"></p></section><div id="activity-heatmap">Independent driving activity</div>');
  const calls = [], draws = [];
  let fail = false, deferred;
  const rows = [{ completed_at: '2026-10-26T04:00:00+08:00', status: 'Delivered' }];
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
  await controller.refresh(now.toISOString());
  assert.equal(draws.at(-1).series[0].data.reduce((a, b) => a + b), 1);
  assert.match(document.querySelector('#summary').textContent, /^1 completed trip/);
  assert.equal(calls[0].table, 'dispatches');
  assert.deepEqual(calls[0].options.filters.at(-1), ['eq', 'status', 'Delivered']);
  const controls = [...document.querySelectorAll('.period-controls button')];
  assert.equal(controls.length, 4);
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
  assert.match(document.querySelector('#summary').textContent, /^1 completed trip/);
  assert.equal(document.querySelector('#activity-heatmap').textContent, 'Independent driving activity');
  assert.equal(controls[2].getAttribute('aria-pressed'), 'true');
});
