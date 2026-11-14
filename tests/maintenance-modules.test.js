import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import * as ui from '../src/js/components/ui.js';
const tick = () => new Promise(resolve => setImmediate(resolve));

test('one maintenance filter strip updates alerts, reports, services and fleet context together', async () => {
  const { document, window } = parseHTML(readFileSync('admin/maintenance.html', 'utf8'));
  Object.assign(globalThis, { document, window, Node: window.Node, location: { search: '' } });
  for (const form of document.querySelectorAll('form')) {
    const fields = [...form.querySelectorAll('input,select,textarea,button')];
    for (const field of fields) {
      if (field.name) fields[field.name] = field;
      if (field.tagName === 'SELECT') {
        let value = field.querySelector('option')?.getAttribute('value') ?? field.querySelector('option')?.textContent ?? '';
        Object.defineProperty(field, 'value', { get: () => value, set: next => { value = next; }, configurable: true });
      }
    }
    form.elements = fields;
  }
  const reads = [];
  const pendingStatuses = ['Open', 'Reviewed'];
  const load = async (table, options) => { reads.push({ table, options }); return []; };
  globalThis.__maintenanceModules = {
    app: { startPage: async () => ({}) },
    ui: { ...ui, handleForm: () => {}, options: () => {} },
    api: { exportRows: load, list: async (table, options) => ({ rows: await load(table, options), count: 0 }), command: async () => {} },
    maintenance: { maintenanceSummary: async () => ({ scheduled_services: 0, open_repairs: 0, urgent_maintenance: 0 }), pendingReportStatuses: pendingStatuses },
    client: { requireClient: () => ({}) },
    workflow: { reportPriority: () => document.createElement('span'), renderFleetAttention: () => {}, viewMaintenancePhoto: () => {} },
    realtime: { liveUpdates: async (_tables, refresh) => refresh() },
  };
  const replacements = {
    '/app.js': ['app', 'startPage'],
    '/components/ui.js': ['ui', '$,el,button,badge,fillForm,showDialog,closeDialog,handleForm,options,tabs,setText,toast,empty'],
    '/services/api.js': ['api', 'list,command,exportRows,one'],
    '/services/maintenance.js': ['maintenance', 'maintenanceSummary,pendingReportStatuses'],
    '/lib/supabase-client.js': ['client', 'requireClient'],
    '/components/maintenance-workflow.js': ['workflow', 'reportPriority,renderFleetAttention,viewMaintenancePhoto'],
    '/services/realtime.js': ['realtime', 'liveUpdates'],
  };
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      if (Object.keys(replacements).some(suffix => result.url.endsWith(suffix))) return { ...result, url: result.url + '?maintenance-modules' };
      return result;
    },
    load(url, context, nextLoad) {
      const match = Object.entries(replacements).find(([suffix]) => url.split('?')[0].endsWith(suffix));
      if (!match) return nextLoad(url, context);
      const [, [key, names]] = match;
      return { format: 'module', shortCircuit: true, source: `export const {${names}} = globalThis.__maintenanceModules.${key};` };
    },
  });
  try { await import('../src/js/pages/admin/maintenance.js'); }
  finally { hooks.deregister(); }
  assert.deepEqual([...document.querySelectorAll('.maintenance-records [data-tab]')].map(node => node.dataset.tab), ['schedule', 'history']);
  assert.equal(document.querySelector('#report-status-tabs'), null);
  assert.ok(reads.some(read => read.table === 'report_overview' && read.options.filters.some(filter => filter[0] === 'eq' && filter[1] === 'status' && filter[2] === 'Open')));
  assert.ok(reads.some(read => read.table === 'truck_overview' && read.options.order === 'next_maintenance'));
  assert.equal(document.querySelectorAll('main form').length, 1);
  const filters = document.querySelector('#filters');
  assert.equal(filters.closest('.maintenance-inbox'), null);
  reads.length = 0;
  filters.elements.truck_id.value = 'truck-2';
  filters.elements.search.value = 'Engine';
  filters.elements.from.value = '2026-11-12';
  filters.elements.to.value = '2026-11-13';
  filters.dispatchEvent(new window.Event('change')); await tick();
  for (const table of ['truck_overview', 'report_overview', 'service_overview']) {
    const query = reads.find(read => read.table === table).options;
    assert.equal(query.search, 'Engine');
    assert.ok(query.searchColumns.length > 1);
    assert.ok(query.filters.some(filter => filter[0] === 'eq' && filter[1] === (table === 'truck_overview' ? 'id' : 'truck_id') && filter[2] === 'truck-2'));
    assert.ok(query.filters.some(filter => filter[0] === 'gte' && filter[1] === (table === 'truck_overview' ? 'next_maintenance' : table === 'report_overview' ? 'created_at' : 'starts_at')));
  }
  reads.length = 0;
  document.querySelector('[data-tab="history"]').click(); await tick();
  assert.equal(reads.length, 1);
  assert.equal(reads[0].table, 'service_overview');
  assert.equal(reads[0].options.search, 'Engine');
  assert.deepEqual(reads[0].options.filters.find(filter => filter[1] === 'status')[2], ['Completed', 'Cancelled']);
  reads.length = 0;
  filters.elements.from.value = '2026-11-14';
  filters.dispatchEvent(new window.Event('change')); await tick();
  assert.equal(reads.length, 0);
  assert.equal(document.querySelector('#maintenance-filter-error').hidden, false);
  assert.match(document.querySelector('#maintenance-filter-error').textContent, /From date/);
  filters.elements.from.value = '';
  filters.elements.to.value = '';
  filters.elements.search.value = '';
  filters.elements.truck_id.value = '';
  filters.dispatchEvent(new window.Event('change')); await tick();
  assert.equal(document.querySelector('#maintenance-filter-error').hidden, true);
  assert.ok(reads.every(read => !read.options.filters.some(filter => ['gte','lt'].includes(filter[0]) || (filter[0] === 'eq' && filter[1] !== 'status'))));
  assert.ok(reads.some(read => read.table === 'report_overview' && read.options.filters.some(filter => filter[0] === 'eq' && filter[1] === 'status' && filter[2] === 'Open')));
  reads.length = 0;
  filters.elements.search.value = 'Tires';
  filters.dispatchEvent(new window.Event('change')); await tick();
  assert.ok(reads.some(read => read.table === 'report_overview' && read.options.filters.some(filter => filter[1] === 'status' && filter[2] === 'Open')));
});
