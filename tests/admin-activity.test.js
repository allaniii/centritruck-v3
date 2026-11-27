import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { aggregateActivity } from '../src/js/utils/activity.js';
import { drivingActivity } from '../src/js/components/driving-activity.js';

const now = new Date('2026-11-06T12:00:00+08:00');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const drivers = [
  { id: 'driver-a', full_name: 'Driver A', active: true },
  { id: 'driver-b', full_name: 'Driver B', active: true },
];
const trips = [
  { driver_id: 'driver-a', departed_at: '2026-11-06T08:00:00+08:00', completed_at: '2026-11-06T10:00:00+08:00', status: 'Delivered' },
  { driver_id: 'driver-a', departed_at: '2026-11-06T08:30:00+08:00', completed_at: '2026-11-06T09:30:00+08:00', status: 'Delivered' },
  { driver_id: 'driver-b', departed_at: '2026-11-06T08:00:00+08:00', completed_at: '2026-11-06T12:00:00+08:00', status: 'Delivered' },
];
function dom(markup) {
  const { document, window } = parseHTML(markup);
  Object.assign(globalThis, { document, window, Node: window.Node });
  return document;
}
function selectDriver(select, value) {
  [...select.querySelectorAll('option')].find(option => option.value === value).selected = true;
  select.dispatchEvent(new window.Event('change'));
}
function matchingTrips(options) {
  const driver = options.filters.find(filter => filter[1] === 'driver_id')?.[2];
  return options.filters.some(filter => filter[0] === 'is') ? [] : trips.filter(trip => !driver || trip.driver_id === driver);
}

test('Fleet activity counts simultaneous drivers separately while merging overlaps for each driver', () => {
  const result = aggregateActivity(trips, now, { fleet: true });
  assert.equal(result.totalMinutes, 360);
  assert.equal(result.minutes[2][5], 360);
  assert.equal(aggregateActivity(trips.filter(trip => trip.driver_id === 'driver-a'), now).totalMinutes, 120);
});

test('Admin dashboard actually initializes the activity module and keeps its driver filter during realtime refresh', async () => {
  const document = dom(readFileSync('admin/dashboard.html', 'utf8'));
  const calls = [];
  const reviewQueries = [];
  const routeQueries = [];
  let refreshDashboard;
  globalThis.__adminActivityTest = {
    app: { startPage: async () => ({ profile: { role: 'admin' } }) },
    api: {
      list: async (table, options) => {
        if (table === 'dispatch_overview' && options.select === 'id') {
          routeQueries.push(options);
          return { rows: [{ id: 'running-trip' }], count: 7 };
        }
        if (table === 'report_overview' || table === 'cancellation_requests') {
          reviewQueries.push({ table, options });
          return { rows: [], count: table === 'report_overview' ? 12 : 3 };
        }
        return { rows: [], count: 0 };
      },
      rpc: async () => ({ total_trucks: 0, active_dispatches: 0, maintenance_alerts: 0, server_time: now.toISOString() }),
      exportRows: async (table, options) => {
        calls.push({ table, options });
        return table === 'driver_overview' ? drivers : matchingTrips(options);
      },
    },
    charts: { chart: () => {} },
    realtime: { liveUpdates: async (_tables, refresh) => { refreshDashboard = refresh; await refresh(); } },
  };
  const replacements = {
    '/app.js': ['app', 'startPage'],
    '/services/api.js': ['api', 'list,rpc,exportRows'],
    '/components/charts.js': ['charts', 'chart'],
    '/services/realtime.js': ['realtime', 'liveUpdates'],
  };
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      if ([...Object.keys(replacements), '/components/driving-activity.js'].some(suffix => result.url.endsWith(suffix))) {
        return { ...result, url: result.url + '?admin-activity-test' };
      }
      return result;
    },
    load(url, context, nextLoad) {
      const match = Object.entries(replacements).find(([suffix]) => url.split('?')[0].endsWith(suffix));
      if (!match) return nextLoad(url, context);
      const [, [key, exports]] = match;
      return { format: 'module', shortCircuit: true, source: `export const {${exports}} = globalThis.__adminActivityTest.${key};` };
    },
  });
  try { await import('../src/js/pages/admin/dashboard.js'); }
  finally { hooks.deregister(); }
  assert.equal(document.querySelector('#open-report-count').textContent, '12');
  assert.equal(document.querySelector('#cancellation-request-count').textContent, '3');
  assert.equal(document.querySelector('#on-route-count').textContent, '7');
  assert.deepEqual(routeQueries[0].filters, [['in', 'status', ['On the Way', 'Not Yet Delivered']]]);
  assert.equal(document.querySelector('#on-route-count').closest('a').getAttribute('href'), 'dispatch.html?status=on-route');
  assert.equal(document.querySelector('.dashboard-metrics').nextElementSibling.id, 'needs-attention');
  assert.equal(document.querySelector('#needs-review-title'), null);
  assert.deepEqual(reviewQueries[0].options.filters, [['eq', 'status', 'Open']]);
  assert.deepEqual(reviewQueries[1].options.filters, [['eq', 'status', 'Pending']]);
  assert.equal(document.querySelector('#open-report-count').closest('a').getAttribute('href'), 'maintenance.html#driver-reports');
  assert.equal(document.querySelector('#cancellation-request-count').closest('a').getAttribute('href'), 'dispatch.html#cancellation-requests');
  const target = document.querySelector('#activity-heatmap');
  const select = document.querySelector('#activity-driver');
  assert.equal(target.querySelectorAll('.heatmap-grid button').length, 42);
  assert.equal(select.disabled, false);
  assert.equal(select.querySelectorAll('option').length, 3);
  assert.match(target.querySelector('.heatmap-caption').textContent, /^All drivers · 6h combined driver time/);
  const fridayMorning = () => [...target.querySelectorAll('.heatmap-grid button')]
    .find(cell => cell.title.includes('Nov. 6 (Fri), 08–12 Manila'));
  assert.equal(fridayMorning().title.includes('%'), false);
  selectDriver(select, 'driver-a'); await tick();
  const filtered = calls.slice(-2);
  assert.ok(filtered.every(call => call.options.filters.some(filter => filter[0] === 'eq' && filter[1] === 'driver_id' && filter[2] === 'driver-a')));
  assert.match(target.querySelector('.heatmap-caption').textContent, /^Driver A · 2h recorded on trips/);
  assert.match(fridayMorning().title, /50%/);
  await refreshDashboard();
  assert.equal(select.value, 'driver-a');
  assert.match(target.querySelector('.heatmap-caption').textContent, /^Driver A · 2h/);
  selectDriver(select, ''); await tick();
  assert.match(target.querySelector('.heatmap-caption').textContent, /^All drivers · 6h/);
});

test('Driver activity filter ignores stale selections, restores the prior selection on failure and retries the requested driver', async () => {
  const document = dom('<html><body><select id="driver"><option value="">All drivers</option></select><div id="activity"></div></body></html>');
  const target = document.querySelector('#activity');
  const select = document.querySelector('#driver');
  let fail = false, pending;
  const controller = drivingActivity(target, {
    driverSelect: select,
    loadDrivers: async () => drivers,
    loadRows: async (_table, options) => {
      const id = options.filters.find(filter => filter[1] === 'driver_id')?.[2];
      if (fail && id === 'driver-b') throw Error('Offline');
      if (pending && id === 'driver-b') return new Promise(resolve => pending.push(() => resolve(matchingTrips(options))));
      return matchingTrips(options);
    },
  });
  await controller.refresh(now.toISOString());
  pending = [];
  selectDriver(select, 'driver-b'); await tick();
  const old = pending; pending = null;
  selectDriver(select, 'driver-a'); await tick();
  old.forEach(resolve => resolve()); await tick();
  assert.equal(select.value, 'driver-a');
  assert.match(target.querySelector('.heatmap-caption').textContent, /^Driver A · 2h/);
  fail = true;
  selectDriver(select, 'driver-b'); await tick();
  assert.equal(select.value, 'driver-a');
  assert.match(target.querySelector('.heatmap-caption').textContent, /^Driver A · 2h/);
  assert.match(target.querySelector('.activity-error').textContent, /Offline/);
  fail = false;
  target.querySelector('.activity-error button').click(); await tick();
  assert.equal(select.value, 'driver-b');
  assert.match(target.querySelector('.heatmap-caption').textContent, /^Driver B · 4h/);
});
