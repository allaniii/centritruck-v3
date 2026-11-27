import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import * as ui from '../src/js/components/ui.js';
import { reportPriority, renderFleetAttention } from '../src/js/components/maintenance-workflow.js';
const tick = () => new Promise(resolve => setTimeout(resolve, 5));
let instance = 0;

async function setup({ hash = '', search = '' } = {}) {
  const { document, window } = parseHTML(readFileSync('admin/maintenance.html', 'utf8'));
  const location = { hash, search };
  const confirmations = [];
  const submissions = [];
  Object.assign(globalThis, { document, window, Node: window.Node, location });
  window.scrollY = 0;
  window.scrollTo = ({ top }) => { window.scrollY = top; };
  window.history = { replaceState: (_state, _title, url) => { location.hash = url; } };
  window.HTMLElement.prototype.scrollIntoView = () => {};
  for (const form of document.querySelectorAll('form')) {
    const fields = [...form.querySelectorAll('input,select,textarea,button')];
    for (const field of fields) {
      if (field.name) fields[field.name] = field;
      if (field.tagName === 'SELECT') {
        let value = '';
        Object.defineProperty(field, 'value', { get: () => value, set: next => { value = next; }, configurable: true });
        Object.defineProperty(field, 'selectedOptions', {
          get: () => [...field.querySelectorAll('option')].filter(option => option.value === value),
        });
      }
    }
    form.elements = fields;
    form.reportValidity = () => true;
    form.requestSubmit = submitter => {
      const event = new window.Event('submit', { cancelable: true });
      Object.defineProperty(event, 'submitter', { value: submitter });
      form.dispatchEvent(event);
    };
    form.reset = () => {
      if (!form.dispatchEvent(new window.Event('reset', { cancelable: true }))) return;
      fields.forEach(field => { if (field.name) field.value = ''; });
    };
  }
  const trucks = [
    { id: 'due', code: 'TRK-DUE', plate: 'DUE', maintenance_status: 'Overdue', next_maintenance: '2026-11-12', status: 'Available' },
    { id: 'reports', code: 'TRK-REPORTS', plate: 'RPT', status: 'Available' },
    { id: 'service', code: 'TRK-SERVICE', plate: 'SVC', status: 'Under Maintenance', next_maintenance: '2026-11-20' },
    { id: 'unavailable', code: 'TRK-OUT', plate: 'OUT', status: 'Out of Service', base_status: 'Out of Service' },
  ];
  const reports = Array.from({ length: 12 }, (_, i) => ({ id: `report-${i}`, code: `MR-${i}`, truck_id: 'reports', truck_code: 'TRK-REPORTS', plate: 'RPT', category: 'Engine', description: `Engine problem ${i}`, driver_name: 'Driver', status: 'Open', priority: i ? 'High' : 'Urgent', created_at: '2026-11-12T00:00:00Z' }));
  reports.push({ ...reports[0], id: 'reviewed', status: 'Reviewed', priority: 'High', truck_id: 'service' });
  const services = Array.from({ length: 22 }, (_, i) => ({ id: `service-${i}`, code: `MS-${i}`, truck_id: 'service', truck_code: 'TRK-SERVICE', service_type: 'Engine service', starts_at: '2099-11-12T00:00:00Z', ends_at: '2099-11-13T00:00:00Z', priority: i ? 'Medium' : 'Urgent', status: 'Scheduled' }));
  services.push({ ...services[0], id: 'running', status: 'In Progress', priority: 'Low' }, { ...services[0], id: 'done', status: 'Completed' }, { ...services[0], id: 'cancelled', status: 'Cancelled' });
  const data = { truck_overview: trucks, report_overview: reports, service_overview: services, dispatch_overview: [{ id: 'trip', truck_id: 'reports', status: 'Scheduled' }] };
  const reads = [];
  let refresh, failReports = false;
  const load = (table, options = {}) => {
    reads.push({ table, options });
    if (failReports && table === 'report_overview' && options.filters?.some(([method]) => method === 'eq')) throw new Error('Reports offline');
    return (data[table] || []).filter(row => (options.filters || []).every(([method, key, value]) => {
      if (method === 'eq') return row[key] === value;
      if (method === 'neq') return row[key] !== value;
      if (method === 'in') return value.includes(row[key]);
      if (method === 'is') return row[key] == null;
      if (method === 'gte') return Date.parse(row[key]) >= Date.parse(value);
      if (method === 'lt') return Date.parse(row[key]) < Date.parse(value);
      return true;
    }) && (!options.search || options.searchColumns.some(key => String(row[key] || '').toLowerCase().includes(options.search.toLowerCase()))));
  };
  const id = ++instance, key = `__maintenanceTabs${id}`;
  globalThis[key] = {
    app: { startPage: async () => ({}) },
    ui: {
      ...ui,
      confirmAction: (title, message, label, { dismissLabel } = {}) => new Promise(resolve => {
        confirmations.push({ title, message, label, dismissLabel, resolve });
      }),
      handleForm: form => form.addEventListener('submit', () => {
        if (form.id === 'service-dialog-form') submissions.push({ status: form.elements.status.value, key: form.dataset.requestId });
      }),
      options: (select, rows, label) => {
        select.replaceChildren(...rows.map(row => {
          const option = ui.el('option', '', label(row));
          option.value = row.id;
          return option;
        }));
      },
      showDialog: dialog => { dialog.open = true; },
    },
    api: {
      exportRows: async (table, options) => load(table, options),
      list: async (table, options) => { const rows = load(table, options); const start = (options.page || 0) * options.pageSize; return { rows: rows.slice(start, start + options.pageSize), count: rows.length }; },
      command: async () => {}, one: async (table, _key, value) => data[table].find(row => row.id === value),
    },
    maintenance: { maintenanceSummary: async () => ({ scheduled_services: 22, in_progress_services: 1, urgent_maintenance: 2 }), pendingReportStatuses: ['Open', 'Reviewed'] },
    client: { requireClient: () => ({}) },
    workflow: { reportPriority, renderFleetAttention, viewMaintenancePhoto: () => {} },
    realtime: { liveUpdates: async (_tables, fn) => { refresh = fn; await fn(); } },
  };
  const replacements = {
    '/app.js': ['app', 'startPage'],
    '/components/ui.js': ['ui', '$,el,button,badge,fillForm,showDialog,closeDialog,confirmAction,handleForm,options,tabs,setText,toast,empty,icon'],
    '/services/api.js': ['api', 'list,command,exportRows,one'],
    '/services/maintenance.js': ['maintenance', 'maintenanceSummary,pendingReportStatuses'],
    '/lib/supabase-client.js': ['client', 'requireClient'],
    '/components/maintenance-workflow.js': ['workflow', 'reportPriority,renderFleetAttention,viewMaintenancePhoto'],
    '/services/realtime.js': ['realtime', 'liveUpdates'],
  };
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      if ([...Object.keys(replacements), '/components/table.js', '/components/maintenance-inbox.js'].some(suffix => result.url.endsWith(suffix))) return { ...result, url: result.url + `?maintenance-tabs-${id}` };
      return result;
    },
    load(url, context, nextLoad) {
      const match = Object.entries(replacements).find(([suffix]) => url.split('?')[0].endsWith(suffix));
      if (!match) return nextLoad(url, context);
      const [, [part, names]] = match;
      return { format: 'module', shortCircuit: true, source: `export const {${names}} = globalThis.${key}.${part};` };
    },
  });
  try { await import(`../src/js/pages/admin/maintenance.js?tabs-${id}`); }
  finally { hooks.deregister(); }
  const filters = document.querySelector('#filters');
  return {
    document, window, reads, filters, data, confirmations, submissions, refresh: () => refresh(), failReports: value => { failReports = value; },
    select: value => document.querySelector(`[data-tab="${value}"]`).click(),
    filter: async values => { for (const [name, value] of Object.entries(values)) filters.elements[name].value = value; filters.dispatchEvent(new window.Event('change')); await tick(); },
  };
}

test('Maintenance has four exclusive views, global counts and consolidated truck entries', async () => {
  const { document, select, filters, window } = await setup();
  assert.deepEqual([...document.querySelectorAll('[data-tab]')].map(node => node.dataset.tab), ['alerts', 'reports', 'schedule', 'history']);
  assert.deepEqual([...document.querySelectorAll('[data-panel]')].filter(node => !node.hidden).map(node => node.id), ['alerts']);
  assert.equal(document.querySelector('#fleet-attention'), null);
  assert.equal(document.querySelector('#alerts-count').textContent, '4');
  assert.equal(document.querySelector('#reports-count').textContent, '12');
  assert.equal(document.querySelectorAll('#maintenance-alerts .fleet-attention-item').length, 4);
  const due = document.querySelector('[data-record-id="due"]');
  assert.match(due.textContent, /Overdue.*Next service:/);
  assert.ok([...due.querySelectorAll('button')].some(node => node.textContent.includes('Schedule Maintenance')));
  const truck = document.querySelector('[data-record-id="reports"]');
  assert.equal(truck.querySelector('a').getAttribute('href'), 'dispatch.html?truck=reports');
  assert.equal(truck.querySelectorAll('.attention-issue').length, 12);
  select('reports');
  assert.equal(document.querySelector('#driver-reports').hidden, false);
  assert.equal(document.querySelector('#alerts').hidden, true);
  assert.equal(document.querySelector('#maintenance-from-label').textContent, 'Reported from');
  assert.equal(filters.getAttribute('aria-label'), 'Filter Driver Reports');
  const event = new window.Event('keydown'); event.key = 'ArrowRight';
  document.querySelector('#reports-tab').dispatchEvent(event);
  assert.equal(document.querySelector('#schedule-tab').getAttribute('aria-selected'), 'true');
  assert.equal(document.querySelector('#schedule').hidden, false);
});

test('Maintenance forms keep the revision they opened with and clear it for standalone bookings', async () => {
  const { document, data, refresh, select } = await setup();
  const [report] = data.report_overview;
  report.revision = 3;
  data.service_overview.forEach(service => { service.revision = 6; });
  await refresh();
  select('reports');
  const clickReportAction = label => {
    [...document.querySelectorAll('.maintenance-report-row button')].find(control => control.textContent === label).click();
  };
  const review = document.querySelector('#review-dialog-form');
  const service = document.querySelector('#service-dialog-form');

  clickReportAction('Review report');
  assert.equal(review.elements.expected_report_revision.value, '3');
  report.revision = 4;
  await refresh();
  assert.equal(review.elements.expected_report_revision.value, '3');
  document.querySelector('#review-dialog').open = false;

  clickReportAction('Schedule service');
  await tick();
  assert.equal(service.elements.expected_report_revision.value, '4');
  assert.equal(service.elements.expected_service_revision.value, '');
  document.querySelector('#service-dialog').open = false;

  select('schedule');
  document.querySelector('#maintenance-table tbody button').click();
  await tick();
  assert.equal(service.elements.expected_report_revision.value, '');
  assert.equal(service.elements.expected_service_revision.value, '6');
  document.querySelector('#service-dialog').open = false;

  document.querySelector('#new-service').click();
  await tick();
  assert.equal(service.elements.expected_report_revision.value, '');
  assert.equal(service.elements.expected_service_revision.value, '');
});

test('Tab filters, pagination and scroll survive switching and realtime refresh', async () => {
  const { document, select, filter, filters, window, reads, refresh } = await setup();
  select('reports');
  await filter({ search: 'Engine', from: '2026-11-12', to: '2026-11-12' });
  document.querySelector('#maintenance-reports .pager button:last-child').click(); await tick();
  const page = document.querySelector('#maintenance-reports .pager span').textContent;
  assert.match(page, /^6–10/);
  window.scrollY = 420;
  select('schedule');
  assert.equal(filters.elements.search.value, '');
  document.querySelector('#maintenance-table .pager button:last-child').click(); await tick();
  assert.match(document.querySelector('#maintenance-table .pager span').textContent, /^21–23/);
  select('history'); await filter({ scope: 'Completed' });
  assert.equal(document.querySelectorAll('#maintenance-history-table tbody tr').length, 1);
  select('reports');
  assert.equal(window.scrollY, 420);
  assert.equal(filters.elements.search.value, 'Engine');
  assert.equal(filters.elements.from.value, '2026-11-12');
  assert.equal(document.querySelector('#maintenance-reports .pager span').textContent, page);
  await refresh();
  assert.equal(document.querySelector('#maintenance-reports .pager span').textContent, page);
  select('schedule');
  assert.match(document.querySelector('#maintenance-table .pager span').textContent, /^21–23/);
  select('history'); assert.equal(filters.elements.scope.value, 'Completed');
  reads.length = 0;
  await filter({ from: '2026-11-14', to: '2026-11-12' });
  assert.equal(reads.length, 0);
  assert.match(document.querySelector('#maintenance-filter-error').textContent, /From date/);
  select('reports'); assert.equal(document.querySelector('#maintenance-filter-error').hidden, true);
  select('history'); assert.equal(document.querySelector('#maintenance-filter-error').hidden, false);
  filters.dispatchEvent(new window.Event('reset', { cancelable: true })); await tick();
  assert.equal(document.querySelector('#maintenance-filter-error').hidden, true);
  assert.equal(document.querySelectorAll('#maintenance-history-table tbody tr').length, 2);
});

test('Summary metrics open matching scopes and report errors can be retried', async () => {
  const { document, filter, filters, failReports } = await setup();
  document.querySelector('[data-maintenance-view="schedule"]').click(); await tick();
  assert.equal(document.querySelector('#schedule').hidden, false);
  assert.equal(filters.elements.scope.value, 'Scheduled');
  assert.match(document.querySelector('#maintenance-table .pager span').textContent, /of 22$/);
  document.querySelector('[data-scope="urgent"]').click(); await tick();
  assert.equal(document.querySelector('#alerts').hidden, false);
  assert.equal(document.querySelector('#alerts-match-count').textContent, '2');
  assert.equal(document.querySelector('#alerts-count').textContent, '4');
  document.querySelector('[data-scope="In Progress"]').click(); await tick();
  assert.equal(document.querySelector('#schedule').hidden, false);
  assert.equal(filters.elements.scope.value, 'In Progress');
  assert.equal(document.querySelectorAll('#maintenance-table tbody tr').length, 1);
  document.querySelector('#reports-tab').click();
  failReports(true); await filter({ search: 'Engine' });
  assert.match(document.querySelector('#maintenance-reports').textContent, /Reports offline/);
  failReports(false); document.querySelector('#maintenance-reports button').click(); await tick();
  assert.equal(document.querySelectorAll('.maintenance-report-row').length, 5);
});

test('Booking a routine repair clears its report and truck from Alerts until the booking is cancelled', async () => {
  const { document, data, refresh } = await setup();
  const report = { ...data.report_overview[0], id: 'new-report', code: 'MR-BOOKING', truck_id: 'booked', priority: 'High' };
  data.truck_overview.push({ id: 'booked', code: 'TRK-BOOKED', plate: 'BKD', status: 'Available' });
  data.report_overview.push(report);
  const alert = () => document.querySelector('#maintenance-alerts [data-record-id="booked"]');
  await refresh();
  assert.match(alert().textContent, /1 unscheduled report/);

  const service = { ...data.service_overview[0], id: 'new-service', code: 'MS-BOOKING', truck_id: 'booked', report_id: report.id, priority: 'High' };
  report.status = 'Scheduled';
  data.service_overview.push(service);
  await refresh();
  assert.equal(alert(), null);
  assert.equal(document.querySelector('#reports-count').textContent, '12');
  assert.match(document.querySelector('#maintenance-table .pager').textContent, /of 24/);

  service.status = 'Cancelled';
  report.status = 'Open';
  await refresh();
  assert.match(alert().textContent, /MR-BOOKING/);
});

test('Report anchors and record links select the right view before opening dialogs', async () => {
  let context = await setup({ hash: '#driver-reports' });
  assert.equal(context.document.querySelector('#driver-reports').hidden, false);
  context = await setup({ search: '?review=report-0' }); await tick();
  assert.equal(context.document.querySelector('#driver-reports').hidden, false);
  assert.equal(context.document.querySelector('#review-dialog').open, true, context.document.querySelector('#toasts')?.textContent);
  context = await setup({ search: '?service=done' });
  assert.equal(context.document.querySelector('#history').hidden, false);
  assert.equal(context.document.querySelector('#service-dialog').open, true);
  assert.equal(context.document.querySelector('#save-service').disabled, true);
});

test('Completing a service requires confirmation and saving details keeps the stored status', async () => {
  const { document, select, filter, confirmations, submissions } = await setup();
  select('schedule');
  assert.equal(document.querySelector('#schedule-tab').textContent, 'Active Services');
  await filter({ scope: 'In Progress' });
  const action = document.querySelector('#maintenance-table tbody button');
  assert.equal(action.textContent, 'Complete service');
  action.click();
  await tick();

  const dialog = document.querySelector('#service-dialog');
  const form = dialog.querySelector('form');
  const complete = dialog.querySelector('[data-service-status="Completed"]');
  const save = dialog.querySelector('#save-service');
  assert.equal(dialog.open, true);
  assert.equal(form.elements.status.value, 'In Progress');
  const originalKey = form.dataset.requestId;
  form.elements.notes.value = 'Inspection recorded';
  form.requestSubmit(complete);
  form.requestSubmit(complete);
  assert.equal(confirmations.length, 1, 'repeated clicks must share one confirmation');
  assert.equal(confirmations[0].label, 'Confirm completion');
  assert.match(confirmations[0].message, /Engine service.*TRK-SERVICE.*History/);
  assert.equal(form.elements.status.value, 'In Progress');
  assert.deepEqual(submissions, []);
  confirmations[0].resolve(false);
  await tick();
  assert.equal(dialog.open, true);
  assert.equal(form.elements.notes.value, 'Inspection recorded');
  assert.equal(form.dataset.requestId, originalKey);

  form.requestSubmit(complete);
  confirmations[1].resolve(true);
  await tick();
  assert.equal(form.elements.status.value, 'Completed');
  const attemptedKey = form.dataset.requestId;
  assert.deepEqual(submissions, [{ status: 'Completed', key: attemptedKey }]);
  form.requestSubmit(complete);
  confirmations[2].resolve(true);
  await tick();
  assert.equal(form.dataset.requestId, attemptedKey);
  form.requestSubmit(save);
  assert.equal(form.elements.status.value, 'In Progress');
  assert.notEqual(form.dataset.requestId, attemptedKey);
  assert.equal(confirmations.length, 3, 'saving details does not require confirmation');
});

test('Scheduling and starting a service require a valid form and separate confirmation', async () => {
  const { document, window, confirmations, submissions } = await setup();
  document.querySelector('#new-service').click();
  await tick();
  const form = document.querySelector('#service-dialog-form');
  const schedule = document.querySelector('#save-service');
  const start = document.querySelector('[data-service-status="In Progress"]');
  form.reportValidity = () => Boolean(form.elements.scheduled_date.value);
  form.requestSubmit(schedule);
  assert.deepEqual(confirmations, []);
  assert.deepEqual(submissions, []);

  form.elements.truck_id.value = 'service';
  form.elements.service_type.value = 'Engine service';
  form.elements.scheduled_date.value = '2025-01-03';
  form.elements.scheduled_date.dispatchEvent(new window.Event('input'));
  form.requestSubmit(schedule);
  assert.equal(confirmations[0].label, 'Confirm schedule');
  assert.match(confirmations[0].message, /Engine service.*TRK-SERVICE.*Jan 3, 2025/);
  assert.deepEqual(submissions, []);
  confirmations[0].resolve(true);
  await tick();
  assert.deepEqual(submissions.map(item => item.status), ['Scheduled']);

  form.requestSubmit(start);
  assert.equal(confirmations[1].label, 'Confirm start');
  assert.deepEqual(submissions.map(item => item.status), ['Scheduled']);
  confirmations[1].resolve(true);
  await tick();
  assert.deepEqual(submissions.map(item => item.status), ['Scheduled', 'In Progress']);
});

test('Cancelling a service requires confirmation and keeping it preserves the form', async () => {
  const { document, data, refresh, select, confirmations, submissions } = await setup();
  data.service_overview[0].report_id = 'report-0';
  await refresh();
  select('schedule');
  document.querySelector('#maintenance-table tbody button').click();
  await tick();

  const dialog = document.querySelector('#service-dialog');
  const form = dialog.querySelector('form');
  const cancel = dialog.querySelector('[data-service-status="Cancelled"]');
  form.elements.notes.value = 'Retain this note';
  form.requestSubmit(cancel);
  assert.equal(confirmations[0].title, 'Cancel service?');
  assert.equal(confirmations[0].label, 'Confirm cancellation');
  assert.equal(confirmations[0].dismissLabel, 'Keep service');
  assert.match(confirmations[0].message, /History.*report will reopen/);
  assert.deepEqual(submissions, []);

  confirmations[0].resolve(false);
  await tick();
  assert.equal(dialog.open, true);
  assert.equal(form.elements.status.value, 'Scheduled');
  assert.equal(form.elements.notes.value, 'Retain this note');
  assert.deepEqual(submissions, []);

  form.requestSubmit(cancel);
  confirmations[1].resolve(true);
  await tick();
  assert.deepEqual(submissions.map(item => item.status), ['Cancelled']);
});
