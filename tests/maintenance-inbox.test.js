import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { maintenanceInbox, prioritizeReports } from '../src/js/components/maintenance-inbox.js';
const tick = () => new Promise(resolve => setImmediate(resolve));

test('reports prioritize urgency before age and paginate without hiding later records', async () => {
  const { document, window } = parseHTML('<div id="inbox"></div><span id="count"></span>');
  Object.assign(globalThis, { document, window, Node: window.Node });
  const rows = Array.from({ length: 12 }, (_, i) => ({ id: String(i), priority: i === 11 ? 'Urgent' : 'Low', created_at: String(i).padStart(2, '0') }));
  const sorted = prioritizeReports(rows);
  assert.equal(sorted[0].id, '11');
  let loads = 0;
  const target = document.querySelector('#inbox');
  const inbox = maintenanceInbox(target, {
    loadRows: async () => { loads++; return sorted; }, countTarget: document.querySelector('#count'),
    renderRow: row => { const item = document.createElement('article'); item.textContent = row.id; return item; },
  });
  await inbox.load();
  assert.equal(target.querySelectorAll('article').length, 5);
  assert.equal(target.querySelector('article').textContent, '11');
  target.querySelector('.pager button:last-child').click(); await tick();
  target.querySelector('.pager button:last-child').click(); await tick();
  assert.equal(target.querySelectorAll('article').length, 2);
  assert.equal(loads, 1);
  assert.equal(document.querySelector('#count').textContent, '12');
});
test('inbox ignores stale filter responses and offers retry on failure', async () => {
  const { document, window } = parseHTML('<div></div><span></span>');
  Object.assign(globalThis, { document, window, Node: window.Node });
  let resolveOld, fail = false, calls = 0;
  const target = document.querySelector('div');
  const inbox = maintenanceInbox(target, {
    loadRows: () => { if (fail) throw new Error('Offline'); if (!calls++) return new Promise(resolve => { resolveOld = resolve; }); return [{ id: 'new' }]; },
    countTarget: document.querySelector('span'),
    renderRow: row => { const item = document.createElement('article'); item.textContent = row.id; return item; },
  });
  const old = inbox.load();
  await inbox.load(true);
  resolveOld([{ id: 'old' }]); await old;
  assert.equal(target.querySelector('article').textContent, 'new');
  fail = true; await inbox.load();
  assert.match(target.textContent, /Offline/);
  fail = false; target.querySelector('button').click(); await tick();
  assert.equal(target.querySelector('article').textContent, 'new');
});
