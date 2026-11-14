import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { aggregateOperations, operationPeriod } from '../src/js/utils/operations.js';
import { renderTable, dataTable } from '../src/js/components/table.js';
import { disclosure } from '../src/js/components/disclosure.js';
import { badge } from '../src/js/components/ui.js';
import { mountLayout } from '../src/js/components/layout.js';
import { operationsChart } from '../src/js/components/operations-chart.js';

function dom() {
  const { window } = parseHTML('<html><body><main id="test"></main><button id="toggle">Account</button><nav id="panel"><a href="#account">Account</a></nav><button id="outside">Outside</button></body></html>');
  globalThis.document = window.document;
  globalThis.window = window;
  globalThis.Node = window.Node;
  return document;
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('Operations periods use Manila dates, including year boundaries and leap days', () => {
  const now = new Date('2026-01-01T16:30:00Z'); // Jan 2 in Manila.
  assert.equal(operationPeriod('week', now).buckets.at(-1).day, '2026-01-02');
  assert.equal(operationPeriod('week', now).buckets[0].day, '2025-12-27');
  assert.equal(operationPeriod('month', now).buckets.length, 30);
  const year = operationPeriod('year', now);
  assert.equal(year.buckets[0].day, '2025-02-01');
  assert.equal(year.buckets.at(-1).day, '2026-01-01');
  assert.equal(operationPeriod('week', new Date('2024-03-01T00:00:00+08:00')).buckets[5].day, '2024-02-29');
  assert.throws(() => operationPeriod('invalid', now));
});

test('Trip report counts completions on their Manila date and excludes unfinished, cancelled and future trips', () => {
  const rows = [
    { starts_at: '2025-12-20T08:00:00+08:00', completed_at: '2025-12-31T16:01:00Z', status: 'Delivered' }, // Jan 1 in Manila.
    { completed_at: '2026-01-02T03:00:00+08:00', status: 'Delivered' },
    { completed_at: '2026-01-02T05:00:00+08:00', status: 'Cancelled' },
    { completed_at: '2026-01-02T05:00:00+08:00', status: 'On the Way' },
    { completed_at: '2026-01-02T13:00:00+08:00', status: 'Delivered' },
    { completed_at: '2026-01-03T00:00:00+08:00', status: 'Delivered' },
    { completed_at: '2024-01-01T00:00:00+08:00', status: 'Delivered' },
    { completed_at: 'invalid', status: 'Delivered' },
  ];
  const now = new Date('2026-01-02T12:00:00+08:00');
  const weekly = aggregateOperations(rows, 'week', now).buckets;
  assert.equal(weekly.at(-2).trips, 1);
  assert.equal(weekly.at(-1).trips, 1);
  assert.equal(weekly.reduce((sum, row) => sum + row.trips, 0), 2);
  assert.equal(aggregateOperations(rows, 'year', now).buckets.at(-1).trips, 2);
});

test('Table headers sort numbers naturally without mutating source rows or making actions sortable', async () => {
  const document = dom();
  const target = document.querySelector('#test');
  const rows = [{ code: 'TRK-10', count: 2 }, { code: 'TRK-2', count: 12 }];
  renderTable(target, [{ label: 'Truck', key: 'code' }, { label: 'Count', key: 'count' }, { label: 'Actions', render: () => 'View' }], rows);
  assert.equal(target.querySelectorAll('[data-sort]').length, 2);
  target.querySelector('[data-sort="code"]').click();
  await tick();
  assert.equal(target.querySelector('td').textContent, 'TRK-2');
  assert.equal(target.querySelector('th').getAttribute('aria-sort'), 'ascending');
  target.querySelector('[data-sort="code"]').click();
  await tick();
  assert.equal(target.querySelector('td').textContent, 'TRK-10');
  target.querySelector('[data-sort="count"]').click();
  await tick();
  assert.equal(target.querySelector('td').textContent, 'TRK-10');
  assert.deepEqual(rows.map((row) => row.code), ['TRK-10', 'TRK-2']);
});

test('Paginated sorting reaches the backend with filters intact and resets to page one', async () => {
  const document = dom();
  const calls = [];
  const target = document.querySelector('#test');
  const table = dataTable(target, {
    table: 'truck_overview', pageSize: 1,
    columns: [{ label: 'Plate', sortKey: 'plate', render: (row) => row.plate }],
    options: () => ({ search: 'ABC', filters: [['is', 'archived_at', null]] }),
    loadRows: async (name, options) => { calls.push({ name, ...options }); return { rows: [{ plate: 'ABC-123' }], count: 3 }; },
  });
  await table.load();
  [...target.querySelectorAll('button')].find((node) => node.textContent === 'Next').click();
  await tick();
  assert.equal(calls.at(-1).page, 1);
  target.querySelector('[data-sort="plate"]').click();
  await tick();
  assert.equal(calls.at(-1).page, 0);
  assert.equal(calls.at(-1).order, 'plate');
  assert.equal(calls.at(-1).ascending, true);
  assert.equal(calls.at(-1).search, 'ABC');
  assert.deepEqual(calls.at(-1).filters, [['is', 'archived_at', null]]);
});

test('A stale failed table request cannot replace newer records or leave stale paging controls', async () => {
  const document = dom();
  let fail;
  let call = 0;
  const target = document.querySelector('#test');
  const table = dataTable(target, {
    table: 'trucks', columns: [{ label: 'Truck', key: 'code' }],
    loadRows: () => ++call === 1 ? new Promise((_, reject) => { fail = reject; }) : Promise.resolve({ rows: [{ code: 'Latest truck' }], count: 1 }),
  });
  const stale = table.load();
  await table.load(true);
  fail(new Error('Stale error'));
  await stale;
  assert.match(target.textContent, /Latest truck/);
  assert.doesNotMatch(target.textContent, /Stale error/);
  assert.equal(target.querySelector('[aria-busy]'), null);
});

test('Account disclosures close on outside click, selected link, focus exit and Escape', () => {
  const document = dom();
  const trigger = document.querySelector('#toggle');
  const panel = document.querySelector('#panel');
  disclosure(trigger, panel);
  assert.equal(panel.hidden, true);
  trigger.click();
  assert.equal(panel.hidden, false);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  document.querySelector('#outside').click();
  assert.equal(panel.hidden, true);
  trigger.click();
  panel.querySelector('a').click();
  assert.equal(panel.hidden, true);
  trigger.click();
  const escape = new window.Event('keydown', { bubbles: true });
  escape.key = 'Escape';
  document.dispatchEvent(escape);
  assert.equal(panel.hidden, true);
  trigger.click();
  document.querySelector('#outside').dispatchEvent(new window.Event('focusin', { bubbles: true }));
  assert.equal(panel.hidden, true);
});

test('On Route is a presentation label while persisted delivery status remains compatible', () => {
  dom();
  assert.equal(badge('On the Way').textContent, 'On Route');
  assert.equal(badge('On Delivery').classList.contains('green'), true);
});

test('Admin top navigation preserves all destinations and account actions without a sidebar', () => {
  const document = dom();
  document.body.dataset.role = 'admin';
  document.body.dataset.page = 'settings';
  document.body.dataset.title = 'Settings';
  const header = document.createElement('header');
  header.id = 'app-header';
  document.body.append(header);
  globalThis.location = { hash: '#drivers' };
  window.matchMedia = () => ({ matches: false, addEventListener() {} });
  mountLayout({ full_name: 'Test Admin', role: 'admin' }, {});
  const drivers = document.querySelector('[data-page="drivers"]');
  assert.equal(drivers.getAttribute('href'), '/admin/drivers.html');
  assert.equal(drivers.hasAttribute('aria-current'), false);
  assert.equal(document.querySelector('a[data-page="settings"]').getAttribute('aria-current'), 'page');
  const navigation = document.querySelector('#app-navigation');
  assert.equal(navigation.closest('header'), header);
  assert.deepEqual([...navigation.querySelectorAll('a')].map((link) => link.textContent),
    ['Dashboard', 'Trucks', 'Dispatch', 'Drivers', 'Maintenance', 'Attendance', 'Reports', 'Settings']);
  assert.equal(document.querySelector('.sidebar'), null);
  assert.equal(document.querySelector('#nav-drawer'), null);
  assert.ok(document.querySelector('[aria-label="Notifications"]'));
  const profile = document.querySelector('.profile-toggle');
  profile.click();
  assert.equal(document.querySelector('#profile-menu').hidden, false);
  assert.equal(document.querySelector('#profile-menu a').getAttribute('href'), '/admin/account.html#profile');
  assert.ok(document.querySelector('#profile-menu [data-theme-toggle]'));
  assert.ok([...document.querySelectorAll('#profile-menu button')].some((node) => node.textContent === 'Sign Out'));
  location.hash = '#account';
  window.dispatchEvent(new window.Event('hashchange'));
  assert.equal(drivers.hasAttribute('aria-current'), false);
  assert.equal(document.querySelector('a[data-page="settings"]').getAttribute('aria-current'), 'page');
});

test('Driver navigation exposes only the existing driver portal destinations', () => {
  const document = dom();
  document.body.dataset.role = 'driver';
  document.body.dataset.page = 'dashboard';
  const header = document.createElement('header');
  header.id = 'app-header';
  document.body.append(header);
  globalThis.location = { hash: '' };
  window.matchMedia = () => ({ matches: false, addEventListener() {} });
  mountLayout({ full_name: 'Test Driver', role: 'driver' }, { phone: '09171234567' });
  const routes = [...document.querySelectorAll('#app-header #app-navigation a')].map((link) => link.getAttribute('href'));
  assert.deepEqual(routes, ['/driver/dashboard.html', '/driver/attendance.html', '/driver/my-truck.html', '/driver/delivery-status.html', '/driver/maintenance.html']);
  assert.equal(document.querySelector('[data-page="drivers"]'), null);
  assert.equal(document.querySelector('#profile-menu .owner-contact').getAttribute('href'), 'tel:09171234567');
  assert.equal(document.querySelector('#profile-menu a[href="/driver/dashboard.html"]'), null);
  assert.ok(document.querySelector('#profile-menu a[href="/driver/account.html#profile"]'));
  assert.ok(document.querySelector('#profile-menu a[href="/driver/account.html#security"]'));
  assert.ok(document.querySelector('#profile-menu a[href="/driver/account.html#preferences"]'));
  assert.ok(document.querySelector('#profile-menu [data-theme-toggle]'));
  assert.equal(document.querySelector('#app-header .period-controls, #header-period'), null);
});

test('Operations controls update actual data and retain the last working chart on failure', async () => {
  const document = dom();
  document.querySelector('#test').innerHTML = '<section class="card"><div class="card-head"><h2>Operations</h2></div><div><canvas></canvas></div><p id="summary"></p></section>';
  const calls = [], draws = [];
  let error = false;
  const controller = operationsChart({
    canvas: document.querySelector('canvas'), summary: document.querySelector('#summary'),
    renderChart: (_canvas, labels, series) => draws.push({ labels, series }),
    loadRows: async (table, options) => {
      calls.push({ table, ...options });
      if (error) throw new Error('Connection unavailable');
      return [{ completed_at: '2026-01-01T01:00:00+08:00', status: 'Delivered' }, { completed_at: '2026-01-01T02:00:00+08:00', status: 'Delivered' }];
    },
  });
  await controller.refresh('2026-01-02T12:00:00+08:00');
  assert.equal(draws.at(-1).labels.length, 7);
  const controls = [...document.querySelectorAll('.period-button')];
  controls[1].click();
  await tick();
  assert.equal(draws.at(-1).labels.length, 30);
  assert.equal(draws.at(-1).series[0].data.reduce((a, b) => a + b), 2);
  assert.equal(controls[1].getAttribute('aria-pressed'), 'true');
  assert.deepEqual(calls.at(-1).filters.at(-1), ['eq', 'status', 'Delivered']);
  assert.equal(calls.at(-1).select, 'completed_at,status');
  error = true;
  controls[2].click();
  await tick();
  assert.equal(draws.at(-1).labels.length, 30);
  assert.equal(controls[1].getAttribute('aria-pressed'), 'true');
  assert.equal(controls[2].getAttribute('aria-pressed'), 'false');
  assert.match(document.querySelector('.chart-error').textContent, /Connection unavailable/);
  assert.match(document.querySelector('.chart-error').textContent, /unchanged/);
  assert.equal(document.querySelector('.trip-report-filters').hasAttribute('aria-busy'), false);
  error = false;
  controls[2].click();
  await tick();
  assert.equal(draws.at(-1).labels.length, 12);
  assert.equal(controls[2].getAttribute('aria-pressed'), 'true');
});
