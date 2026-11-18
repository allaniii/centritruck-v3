import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { parseHTML } from 'linkedom';

test('Operational Records pages and sorts the filtered dataset while exporting the full selection', async t => {
  const { document, window } = parseHTML(readFileSync('admin/reports.html', 'utf8'));
  Object.assign(globalThis, { document, window, Node: window.Node });
  const filters = document.querySelector('#filters');
  filters.elements = { from: document.querySelector('#from'), to: document.querySelector('#to') };
  const reportType = document.querySelector('#report-type');
  Object.defineProperty(reportType, 'value', { value: '', writable: true });
  const rows = Array.from({ length: 23 }, (_, index) => ({
    code: `DSP-${String(index + 1).padStart(2, '0')}`,
    starts_at: new Date(Date.UTC(2026, 10, index + 1)).toISOString(),
  }));
  const queries = [];
  const exports = [];
  let downloaded;
  globalThis.operationalRecordsTest = {
    rpc: async (_name, { p_from, p_to }) => ({
      period_from: p_from, period_to: p_to, fleet: 0, available: 0, dispatches: 0, delivered: 0,
      cancelled: 0, on_time: 0, repairs_by_truck: [], categories: [], monthly: [], costs: [],
    }),
    list: async (table, options) => {
      queries.push({ table, options });
      const sorted = [...rows].sort((a, b) => a[options.order].localeCompare(b[options.order]));
      if (!options.ascending) sorted.reverse();
      const offset = options.page * options.pageSize;
      return { rows: sorted.slice(offset, offset + options.pageSize), count: sorted.length };
    },
    exportSnapshot: async (table, options) => {
      exports.push({ table, options });
      return { rows };
    },
    downloadCSV: (_name, _columns, records) => { downloaded = records; },
  };
  t.after(() => { delete globalThis.operationalRecordsTest; });
  const mocks = {
    '/app.js': 'export const startPage = async () => ({});',
    '/components/charts.js': 'export const chart = () => {};',
    '/services/api.js': 'export const { rpc, list, exportSnapshot } = globalThis.operationalRecordsTest;',
  };
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      if (Object.keys(mocks).some(suffix => result.url.endsWith(suffix)) ||
          (context.parentURL?.endsWith('/pages/admin/reports.js') && result.url.endsWith('/utils/format.js'))) {
        return { ...result, url: result.url + '?operational-records-mock' };
      }
      return result;
    },
    load(url, context, nextLoad) {
      if (!url.endsWith('?operational-records-mock')) return nextLoad(url, context);
      const sourceUrl = url.split('?')[0];
      const match = Object.keys(mocks).find(suffix => sourceUrl.endsWith(suffix));
      const source = match ? mocks[match] : `
        export * from "${sourceUrl}";
        export const { downloadCSV } = globalThis.operationalRecordsTest;
      `;
      return { format: 'module', shortCircuit: true, source };
    },
  });
  try {
    await import('../src/js/pages/admin/reports.js');
  } finally {
    hooks.deregister();
  }

  const records = document.querySelector('#report-records');
  const visibleRows = () => [...records.querySelectorAll('tbody tr')];
  const range = () => records.querySelector('.pager span').textContent;
  const click = async selector => {
    records.querySelector(selector).click();
    await new Promise(setImmediate);
  };
  assert.equal(visibleRows().length, 10);
  assert.equal(range(), '1–10 of 23');
  assert.equal(records.querySelector('.pager button:first-of-type').disabled, true);
  await click('.pager button:last-child');
  assert.equal(range(), '11–20 of 23');
  await click('.pager button:last-child');
  assert.equal(visibleRows().length, 3);
  assert.equal(range(), '21–23 of 23');
  assert.equal(records.querySelector('.pager button:last-child').disabled, true);
  await click('.pager button:first-of-type');
  assert.equal(range(), '11–20 of 23');
  await click('[data-sort="code"]');
  assert.equal(range(), '1–10 of 23');
  assert.equal(visibleRows()[0].firstElementChild.textContent, 'DSP-01');
  assert.equal(queries.at(-1).options.order, 'code');
  assert.equal(queries.at(-1).options.pageSize, 10);

  await click('.pager button:last-child');
  assert.equal(visibleRows()[0].firstElementChild.textContent, 'DSP-11');
  const exportButton = document.querySelector('#export-records');
  await exportButton.onclick({ target: exportButton });
  assert.deepEqual(downloaded, rows);
  assert.equal(exports[0].table, 'dispatch_overview');
  assert.deepEqual(exports[0].options.filters, queries.at(-1).options.filters);
  assert.equal('page' in exports[0].options, false);
  assert.equal('pageSize' in exports[0].options, false);
});
