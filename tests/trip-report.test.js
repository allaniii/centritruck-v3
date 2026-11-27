import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { operationPeriod, aggregateOperations } from '../src/js/utils/operations.js';
import { operationsChart } from '../src/js/components/operations-chart.js';
import { drivingActivity } from '../src/js/components/driving-activity.js';

const now = new Date('2026-11-06T12:00:00+08:00');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function dom(markup) {
  const { document, window } = parseHTML(`<html><body>${markup}</body></html>`);
  Object.assign(globalThis, { document, window });
  return document;
}

test('Custom report ranges include both dates and reject missing, reversed, invalid or future dates', () => {
  const oneDay = operationPeriod('custom', now, { from: '2026-11-05', to: '2026-11-05' });
  assert.equal(oneDay.buckets.length, 1);
  assert.equal(oneDay.from, '2026-11-05T00:00:00+08:00');
  assert.equal(Date.parse(oneDay.to), Date.parse('2026-11-06T00:00:00+08:00'));
  const range = operationPeriod('custom', now, { from: '2024-02-28', to: '2024-03-01' });
  assert.deepEqual(range.buckets.map(bucket => bucket.day), ['2024-02-28', '2024-02-29', '2024-03-01']);
  for (const custom of [
    {}, { from: '', to: '2026-11-05' },
    { from: '2026-02-30', to: '2026-03-01' },
    { from: '2026-11-06', to: '2026-11-05' },
    { from: '2026-11-06', to: '2026-11-07' },
  ]) assert.throws(() => operationPeriod('custom', now, custom));
});

test('Long custom ranges group by month while respecting partial months and Manila end dates', () => {
  const custom = { from: '2026-01-15', to: '2026-10-15' };
  const result = aggregateOperations([
    { completed_at: '2026-01-14T23:59:59+08:00', status: 'Delivered' },
    { completed_at: '2026-01-15T00:00:00+08:00', status: 'Delivered' },
    { completed_at: '2026-10-15T15:59:59Z', status: 'Delivered' },
    { completed_at: '2026-10-15T16:00:00Z', status: 'Delivered' },
  ], 'custom', now, custom);
  assert.equal(result.granularity, 'month');
  assert.equal(result.buckets.length, 10);
  assert.equal(result.buckets[0].trips, 1);
  assert.equal(result.buckets.at(-1).trips, 1);
  assert.equal(result.from, '2026-01-15T00:00:00+08:00');
  assert.equal(Date.parse(result.to), Date.parse('2026-10-16T00:00:00+08:00'));
});

test('Custom controls query completed trips, preserve the applied range on refresh and recover from failed changes', async () => {
  const document = dom('<section class="card"><div class="card-head"><h2>Trip Report</h2></div><div><canvas id="trips"></canvas></div><p id="summary"></p></section>');
  const calls = [], draws = [];
  let fail = false;
  const controller = operationsChart({
    canvas: document.querySelector('canvas'), summary: document.querySelector('#summary'),
    renderChart: (_canvas, labels, series) => draws.push({ labels, series }),
    loadRows: async (table, options) => {
      calls.push({ table, options });
      if (fail) throw Error('Offline');
      return [
        { completed_at: '2026-11-05T23:59:59+08:00', status: 'Delivered' },
        { completed_at: '2026-11-06T00:00:00+08:00', status: 'Delivered' },
      ];
    },
  });
  await controller.refresh(now.toISOString());
  const buttons = [...document.querySelectorAll('.period-button')];
  const form = document.querySelector('form');
  const [start, end] = form.querySelectorAll('input');
  form.reportValidity = () => true;
  buttons[3].click();
  assert.equal(form.hidden, false);
  assert.equal(buttons[3].getAttribute('aria-expanded'), 'true');
  assert.equal(end.max, '2026-11-06');
  start.value = '2026-11-05'; end.value = '2026-11-05';
  form.dispatchEvent(new window.Event('submit', { cancelable: true })); await tick();
  assert.equal(buttons[3].getAttribute('aria-pressed'), 'true');
  assert.equal(draws.at(-1).labels.length, 1);
  assert.deepEqual(draws.at(-1).series[0].data, [1]);
  assert.deepEqual(calls.at(-1).options.filters, [
    ['gte', 'completed_at', '2026-11-05T00:00:00+08:00'],
    ['lt', 'completed_at', '2026-11-05T16:00:00.000Z'],
    ['eq', 'status', 'Delivered'],
  ]);
  await controller.refresh('2026-11-07T12:00:00+08:00');
  assert.equal(calls.at(-1).options.filters[0][2], '2026-11-05T00:00:00+08:00');
  const lastDraws = draws.length;
  start.value = '2026-11-06'; end.value = '2026-11-05';
  form.dispatchEvent(new window.Event('submit', { cancelable: true })); await tick();
  assert.equal(draws.length, lastDraws);
  assert.match(document.querySelector('.chart-error').textContent, /Start date must be/);
  fail = true;
  buttons[1].click(); await tick();
  assert.equal(buttons[3].getAttribute('aria-pressed'), 'true');
  assert.match(document.querySelector('.chart-error').textContent, /Offline/);
  fail = false;
  document.querySelector('.chart-error button').click(); await tick();
  assert.equal(buttons[1].getAttribute('aria-pressed'), 'true');
  assert.equal(form.hidden, true);
  assert.equal(buttons[3].getAttribute('aria-expanded'), 'false');
  assert.equal(draws.at(-1).labels.length, 30);
});

test('Driving activity loads overlapping completed and active trips and retains valid data on failure', async () => {
  const document = dom('<div id="activity"></div>');
  const target = document.querySelector('#activity');
  const calls = [];
  let fail = false;
  let deferred;
  const controller = drivingActivity(target, {
    loadRows: async (table, options) => {
      calls.push({ table, options });
      if (fail) throw Error('Offline');
      if (deferred) return new Promise(resolve => { deferred.push(resolve); });
      return options.filters.some(filter => filter[0] === 'is')
        ? [{ departed_at: '2026-11-06T10:00:00+08:00', completed_at: null, status: 'On the Way' }]
        : [{ departed_at: '2026-10-31T23:00:00+08:00', completed_at: '2026-11-01T01:00:00+08:00', status: 'Delivered' }];
    },
  });
  await controller.refresh(now.toISOString());
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].options.filters, [
    ['lt', 'departed_at', '2026-11-08T00:00:00+08:00'],
    ['gte', 'completed_at', '2026-11-01T00:00:00+08:00'],
  ]);
  assert.deepEqual(calls[1].options.filters.at(-1), ['in', 'status', ['On the Way', 'Not Yet Delivered']]);
  assert.match(target.querySelector('.heatmap-caption').textContent, /^3h recorded on trips/);
  const before = target.querySelector('.activity-content').innerHTML;
  fail = true;
  await controller.refresh(now.toISOString());
  assert.equal(target.querySelector('.activity-content').innerHTML, before);
  assert.match(target.querySelector('[role="alert"]').textContent, /Offline/);
  fail = false;
  deferred = [];
  const old = controller.refresh(now.toISOString());
  const pending = deferred; deferred = null;
  await controller.refresh(now.toISOString());
  pending.forEach(resolve => resolve([]));
  await old;
  assert.match(target.querySelector('.heatmap-caption').textContent, /^3h recorded on trips/);
  assert.equal(target.hasAttribute('aria-busy'), false);
});
