import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { parseHTML } from 'linkedom';
import * as ui from '../src/js/components/ui.js';

test('notification details show the exact cancellation request and retain approval context for older dispatch links', async () => {
  const { document, window } = parseHTML('<html><body data-role="admin"></body></html>');
  const id = '00000000-0000-4000-8000-000000000020';
  const request = { id, dispatch_code: 'DSP-20', status: 'Approved', reason: 'Maintenance / vehicle problem', explanation: '<img src=x> Engine failed', decision_note: 'Return to depot', pickup: 'Cavite', destination: 'Manila', decided_at: '2026-11-14T04:33:00Z' };
  const reads = [], errors = [];
  Object.assign(globalThis, { document, window, Node: window.Node, location: { search: `?kind=cancellation&record=${id}` } });
  globalThis.__cancellationLinkTest = {
    api: {
      one: async (table, column, value) => { reads.push([table, column, value]); return table === 'cancellation_requests' ? request : { id, code: 'DSP-20', status: 'Cancelled' }; },
      list: async (table, options) => { assert.equal(table, 'cancellation_requests'); assert.deepEqual(options.filters, [['eq', 'dispatch_id', id], ['eq', 'status', 'Approved']]); return { rows: [request] }; },
    },
    ui: { ...ui, showDialog: (_dialog, options) => { assert.equal(options.dismissOnBackdrop, true); }, toast: message => errors.push(message) },
  };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (result.url.endsWith('/components/ui.js') || result.url.endsWith('/services/api.js')) return { ...result, url: result.url + '?cancellation-links-test' };
      return result;
    },
    load(url, context, next) {
      if (url.endsWith('/components/ui.js?cancellation-links-test')) return { format: 'module', shortCircuit: true, source: 'export const {el,button,details,showDialog,toast}=globalThis.__cancellationLinkTest.ui;' };
      if (url.endsWith('/services/api.js?cancellation-links-test')) return { format: 'module', shortCircuit: true, source: 'export const {one,list}=globalThis.__cancellationLinkTest.api;' };
      return next(url, context);
    },
  });
  let openLinkedRecord;
  try { ({ openLinkedRecord } = await import('../src/js/services/linked-record.js')); } finally { hooks.deregister(); }
  await openLinkedRecord();
  assert.deepEqual(reads[0], ['cancellation_requests', 'id', id]);
  assert.match(document.body.textContent, /Cancellation request DSP-20/);
  assert.match(document.body.textContent, /Approved/);
  assert.match(document.body.textContent, /Engine failed/);
  assert.match(document.body.textContent, /Return to depot/);
  assert.equal(document.querySelector('img'), null);
  const header = document.querySelector('.record-summary-head');
  assert.equal(header.querySelector('h2').textContent, 'Cancellation request DSP-20');
  assert.ok(header.querySelector('.record-summary-close'));
  assert.ok(header.querySelector('.record-summary-history'));
  assert.deepEqual(
    [...document.querySelectorAll('.record-summary-field-wide small')].map(node => node.textContent),
    ['Driver explanation', 'Admin / outcome note'],
  );
  document.body.replaceChildren();
  document.body.dataset.role = 'driver';
  location.search = `?kind=dispatch&record=${id}`;
  await openLinkedRecord();
  assert.match(document.body.textContent, /Cancellation request approved · DSP-20/);
  assert.match(document.body.textContent, /Return to depot/);
  assert.equal(document.querySelector('.record-summary-history'), null);
  assert.deepEqual(errors, []);
});
