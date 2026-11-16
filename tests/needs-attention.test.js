import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { needsAttention } from '../src/js/components/needs-attention.js';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function setup(loadRows) {
  const { document, window } = parseHTML('<html><body><section id="attention"></section></body></html>');
  Object.assign(globalThis, { document, window, Node: window.Node, CustomEvent: window.CustomEvent });
  const target = document.querySelector('#attention');
  const attention = needsAttention(target, { loadRows });
  const dialog = document.querySelector('dialog');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new window.Event('close')); };
  return { attention, target, dialog };
}
const records = Array.from({ length: 12 }, (_, index) => ({
  id: `cancel-${index}`, record_id: `request-${index}`, kind: 'cancellation',
  category: 'Cancellation request', title: `Trip ${index}`, detail: 'Review the driver request.',
  created_at: '2026-11-16T00:00:00Z', priority: 1, page: 'dispatch.html',
}));

test('Attention preview stays at three issues while the dialog supports all records, paging and search', async () => {
  const queries = [];
  const { attention, target, dialog } = setup(async (table, options) => {
    queries.push({ table, ...options });
    const matching = options.search ? records.filter(row => row.title === options.search) : records;
    const start = (options.page || 0) * options.pageSize;
    return { rows: matching.slice(start, start + options.pageSize), count: matching.length };
  });
  await attention.load();
  assert.equal(target.querySelectorAll('.attention-row').length, 3);
  assert.equal(target.querySelector('.attention-count').textContent, '12 issues');
  assert.equal(target.querySelector('form, table, .pager'), null);
  assert.equal(queries[0].order, 'priority');
  assert.equal(queries[0].ascending, true);
  assert.equal(target.querySelector('.attention-row a').getAttribute('href'), 'dispatch.html?review_cancel=request-0');
  target.querySelector('button').click(); await tick();
  assert.equal(dialog.open, true);
  assert.equal(dialog.querySelectorAll('tbody tr').length, 10);
  [...dialog.querySelectorAll('.pager button')].find(node => node.textContent === 'Next').click(); await tick();
  assert.equal(dialog.querySelectorAll('tbody tr').length, 2);
  const search = dialog.querySelector('[name="search"]');
  search.value = 'Trip 11';
  search.dispatchEvent(new window.Event('change', { bubbles: true })); await tick();
  assert.equal(dialog.querySelectorAll('tbody tr').length, 1);
  assert.equal(queries.at(-1).page, 0);
  assert.equal(queries.at(-1).search, 'Trip 11');
  await attention.load();
  assert.equal(queries.at(-1).search, 'Trip 11', 'Realtime refresh keeps the dialog search');
  assert.equal(target.querySelector('.attention-count').textContent, '12 issues', 'Preview count remains unfiltered');
  dialog.querySelector('.dialog-head button').click(); await tick();
  assert.equal(dialog.open, false);
  assert.equal(document.body.classList.contains('locked'), false);
});

test('Attention failures are visible and retry can recover to a compact empty state', async () => {
  let fail = true;
  const { attention, target } = setup(async () => {
    if (fail) throw new Error('Connection lost');
    return { rows: [], count: 0 };
  });
  await assert.rejects(attention.load(), /Connection lost/);
  assert.equal(target.querySelector('.attention-count').textContent, 'Unavailable');
  assert.match(target.querySelector('[role="alert"]').textContent, /Connection lost/);
  fail = false;
  target.querySelector('[role="alert"] button').click(); await tick();
  assert.equal(target.querySelector('.attention-count').textContent, '0 issues');
  assert.equal(target.querySelector('.attention-empty').textContent, 'No outstanding issues');
  assert.equal(target.querySelector('.attention-list, .pager'), null);
});

test('A slower attention request cannot overwrite newer results', async () => {
  const pending = [];
  const { attention, target } = setup(() => new Promise(resolve => pending.push(resolve)));
  const old = attention.load();
  const latest = attention.load();
  pending[1]({ rows: [], count: 0 }); await latest;
  pending[0]({ rows: records.slice(0, 3), count: 12 }); await old;
  assert.equal(target.querySelector('.attention-count').textContent, '0 issues');
  assert.equal(target.querySelectorAll('.attention-row').length, 0);
});
