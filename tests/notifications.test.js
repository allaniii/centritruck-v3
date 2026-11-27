import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { parseHTML } from 'linkedom';
import { parseNotification } from '../src/js/utils/notifications.js';
import { renderNotification, renderNotificationList } from '../src/js/components/notification.js';
import { fetchNotifications, createNotificationLoader } from '../src/js/services/notifications.js';
import { watchInbox } from '../src/js/services/inbox.js';

const id = '00000000-0000-4000-8000-000000000001';
const recordId = '00000000-0000-4000-8000-000000000002';
const profile = { id, role: 'admin' };
const row = { id, record_id: recordId, kind: 'dispatch', title: 'Delivery completed', body: 'Cavite to Manila',
  background_context: 'Scheduled delivery for TRK-00001.', tidbit: 'DSP-000001 · Delivered',
  type: 'success', created_at: '2026-10-31T08:00:00Z', read_at: null };
const tick = () => new Promise(setImmediate);
function dom() {
  const { window } = parseHTML('<html><body><div id="list"></div></body></html>');
  globalThis.document = window.document;
  globalThis.window = window;
  return document.querySelector('#list');
}

test('notification parsing normalizes legacy rows and rejects malformed identities', () => {
  assert.deepEqual(parseNotification(row), { id, recordId, kind: 'dispatch', title: row.title,
    body: row.body, backgroundContext: row.background_context, tidbit: row.tidbit,
    type: 'success', timestamp: '2026-10-31T08:00:00.000Z', unread: true });
  const legacy = parseNotification({ id, title: 'Old event', kind: 'attendance', created_at: 'invalid', type: 'unknown', record_id: 'javascript:alert(1)' });
  assert.equal(legacy.timestamp, null);
  assert.equal(legacy.type, 'info');
  assert.equal(legacy.tidbit, 'Attendance');
  assert.equal(legacy.backgroundContext, '');
  assert.equal(legacy.recordId, null);
  assert.equal(parseNotification({ ...row, backgroundContext: 'Camel case', read_at: row.created_at }).unread, false);
  assert.equal(parseNotification({ ...row, backgroundContext: 'Camel case' }).backgroundContext, 'Camel case');
  assert.equal(parseNotification({ ...row, title: 'x'.repeat(500) }).title.length, 240);
  assert.throws(() => parseNotification(null), /Invalid notification/);
  assert.throws(() => parseNotification({ id: 'invalid' }), /Invalid notification ID/);
});

test('notification cards expose all event layers as safe text and use role-specific record links', () => {
  const target = dom();
  const attack = '<img src=x onerror=alert(1)>';
  const notification = parseNotification({ ...row, title: attack, body: attack, background_context: attack, tidbit: attack });
  const card = renderNotification(notification, profile, async () => {});
  target.append(card);
  assert.equal(card.querySelector('.notification-title').textContent, attack);
  assert.equal(card.querySelector('.notification-body').textContent, attack);
  assert.equal(card.querySelector('details p').textContent, attack);
  assert.equal(card.querySelector('.notification-tidbit').textContent, attack);
  assert.equal(card.querySelector('img'), null);
  assert.equal(card.dataset.type, 'success');
  assert.equal(card.querySelector('.notification-type').textContent, 'Success');
  assert.equal(card.querySelector('time').getAttribute('datetime'), notification.timestamp);
  assert.match(card.querySelector('time').textContent, /4:00/); // Manila time.
  assert.match(card.querySelector('a').href, /\/admin\/dispatch\.html\?record=/);
  const driverCard = renderNotification(notification, { ...profile, role: 'driver' }, async () => {});
  assert.match(driverCard.querySelector('a').href, /\/driver\/delivery-status\.html\?record=/);
  const legacy = renderNotification(parseNotification({ id }), profile, async () => {});
  assert.equal(legacy.querySelector('a'), null);
  assert.equal(legacy.querySelector('time').textContent, 'Time unavailable');
});

test('read actions block duplicates, preserve unread state on failure, and recover on retry', async () => {
  const target = dom();
  let calls = 0;
  let finish;
  let failure = true;
  const card = renderNotification(parseNotification(row), profile, async () => {
    calls++;
    if (failure) throw new Error('Offline');
    await new Promise(resolve => { finish = resolve; });
  });
  target.append(card);
  const action = card.querySelector('a');
  action.click();
  await tick();
  assert.equal(card.classList.contains('unread'), true);
  assert.equal(card.querySelector('.notification-error').getAttribute('role'), 'alert');
  failure = false;
  action.click();
  action.click();
  assert.equal(calls, 2);
  assert.equal(action.getAttribute('aria-busy'), 'true');
  finish();
  await tick();
  assert.equal(card.classList.contains('unread'), false);
  assert.equal(card.querySelector('.notification-unread'), null);
  assert.equal(card.querySelector('.notification-error'), null);
  assert.equal(action.hasAttribute('aria-busy'), false);
});

test('cancellation notifications expose the admin note and link to the exact request in either portal', () => {
  dom();
  const notification = parseNotification({ ...row, kind: 'cancellation', title: 'DSP-20 · Cancellation request approved', background_context: 'Admin note: Return to depot.' });
  for (const role of ['driver', 'admin']) {
    const card = renderNotification(notification, { ...profile, role }, async () => {});
    assert.equal(card.querySelector('details').open, true);
    assert.match(card.textContent, /Admin note: Return to depot/);
    assert.match(card.querySelector('a').href, new RegExp(`/${role}/${role === 'driver' ? 'delivery-status' : 'dispatch'}\\.html\\?record=${recordId}&kind=cancellation`));
    assert.equal(card.querySelector('a').textContent, 'View cancellation request');
  }
});

test('realtime reconciliation keeps expanded context and shows an honest empty state', () => {
  const target = dom();
  const notification = parseNotification(row);
  renderNotificationList(target, [notification], profile, async () => {});
  target.querySelector('details').setAttribute('open', '');
  renderNotificationList(target, [{ ...notification, title: 'Updated event' }], profile, async () => {});
  assert.equal(target.querySelector('details').hasAttribute('open'), true);
  assert.equal(target.querySelector('.notification-title').textContent, 'Updated event');
  renderNotificationList(target, [], profile, async () => {});
  assert.match(target.textContent, /no notifications/);
});

test('reconciliation restores keyboard focus and falls back when the focused event leaves the list', () => {
  const target = dom();
  const notification = parseNotification(row);
  renderNotificationList(target, [notification], profile, async () => {});
  let focused = target.querySelector('summary');
  Object.defineProperty(document, 'activeElement', { configurable: true, get: () => focused });
  const focus = window.HTMLElement.prototype.focus;
  window.HTMLElement.prototype.focus = function () { focused = this; };
  try {
    renderNotificationList(target, [notification], profile, async () => {});
    assert.equal(focused, target.querySelector('summary'));
    renderNotificationList(target, [], profile, async () => {});
    assert.equal(focused, target);
  } finally {
    window.HTMLElement.prototype.focus = focus;
    delete document.activeElement;
  }
});

test('inbox fetch counts all unread items with two bounded, recipient-scoped requests', async () => {
  const calls = [];
  const feed = await fetchNotifications(profile, async (table, options) => {
    calls.push({ table, ...options });
    return options.select === 'id' ? { rows: [{ id }], count: 87 } : { rows: [row], count: 200 };
  });
  assert.equal(feed.unreadCount, 87);
  assert.equal(feed.items.length, 1);
  assert.deepEqual(calls.map(call => call.pageSize), [10, 1]);
  assert.ok(calls.every(call => call.filters.some(filter => filter[1] === 'recipient_id' && filter[2] === profile.id)));
  assert.deepEqual(calls[1].filters.at(-1), ['is', 'read_at', null]);
  await assert.rejects(fetchNotifications(null), /Sign in/);
  await assert.rejects(fetchNotifications(profile, async () => { throw new Error('Offline'); }), /Offline/);
  await assert.rejects(fetchNotifications(profile, async () => ({ rows: [], count: null })), /Could not load/);
});

test('the inbox displays the current range and filtered total while retaining the full unread badge', async () => {
  const { document, window } = parseHTML('<html><body data-role="admin"><header id="app-header"></header><main></main></body></html>');
  Object.assign(globalThis, { document, window, Node: window.Node, location: new URL('https://example.test/admin/dashboard.html') });
  const rows = Array.from({ length: 59 }, (_, index) => ({ ...row,
    id: crypto.randomUUID(), read_at: index < 2 ? null : row.created_at,
  }));
  const commands = [];
  let failWrite = false, failRefresh = false;
  globalThis.notificationPageTestList = async (_table, options) => {
    if (failRefresh) throw new Error('Offline');
    const matching = options.filters.some(filter => filter[1] === 'read_at') ? rows.filter(item => !item.read_at) : rows;
    const start = (options.page || 0) * options.pageSize;
    return { rows: matching.slice(start, start + options.pageSize), count: matching.length };
  };
  globalThis.notificationPageTestCommand = async (...args) => {
    commands.push(args);
    if (failWrite) throw new Error('Offline');
    rows.forEach(item => { item.read_at ||= item.created_at; });
  };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (context.parentURL?.endsWith('/components/layout.js?inbox-pages-test') && result.url.endsWith('/services/api.js')) {
        return {
          url: 'data:text/javascript,' + encodeURIComponent('export const list = globalThis.notificationPageTestList; export const command = globalThis.notificationPageTestCommand;'),
          shortCircuit: true,
        };
      }
      return result;
    },
  });
  try {
    const { mountLayout, notifications } = await import('../src/js/components/layout.js?inbox-pages-test');
    mountLayout(profile, { name: 'CentriTruck' });
    await notifications(profile);
    const page = document.querySelector('#notification-page');
    const previous = document.querySelector('#notification-previous');
    const next = document.querySelector('#notification-next');
    assert.equal(page.textContent, '1–10 of 59');
    assert.equal(previous.disabled, true);
    assert.equal(next.disabled, false);
    assert.equal(document.querySelector('#notification-count').textContent, '2');

    next.click();
    await tick();
    assert.equal(page.textContent, '11–20 of 59');
    for (let index = 0; index < 4; index++) {
      next.click();
      await tick();
    }
    assert.equal(page.textContent, '51–59 of 59');
    assert.equal(next.disabled, true);
    previous.click();
    await tick();
    assert.equal(page.textContent, '41–50 of 59');
    assert.equal(next.disabled, false);

    const unread = document.querySelector('.notification-tools input');
    unread.checked = true;
    await unread.onchange();
    assert.equal(page.textContent, '1–2 of 2');
    assert.equal(previous.disabled, true);
    assert.equal(next.disabled, true);
    rows.slice(0, 23).forEach(item => { item.read_at = null; });
    await notifications(profile);
    assert.equal(page.textContent, '1–10 of 23');
    next.click();
    await tick();
    assert.equal(page.textContent, '11–20 of 23');

    const markAll = document.querySelector('#notification-read-all');
    failWrite = true;
    markAll.click();
    markAll.click();
    await tick();
    assert.equal(commands.length, 1);
    assert.equal(document.querySelector('#notification-count').textContent, '23');
    assert.match(document.querySelector('.notification-read-status').textContent, /Could not mark/);

    failWrite = false;
    failRefresh = true;
    markAll.click();
    await tick();
    assert.deepEqual(commands[1], ['notification_read_all', {}, commands[0][2]]);
    assert.equal(markAll.textContent, 'Retry refresh');

    failRefresh = false;
    markAll.click();
    await tick();
    assert.equal(commands.length, 2);
    assert.equal(page.textContent, '0 notifications');
    assert.equal(document.querySelector('#notification-count').hidden, true);
    assert.equal(markAll.disabled, true);
    assert.ok(rows.every(item => item.read_at));
  } finally {
    hooks.deregister();
    delete globalThis.notificationPageTestList;
    delete globalThis.notificationPageTestCommand;
  }
});

test('newer inbox responses win and failed refreshes preserve the last working feed', async () => {
  const pending = [];
  const commits = [];
  const load = createNotificationLoader(() => new Promise((resolve, reject) => pending.push({ resolve, reject })), feed => commits.push(feed));
  const first = load(profile);
  const second = load(profile);
  const latest = { items: [parseNotification(row)], unreadCount: 1 };
  pending[1].resolve(latest);
  await second;
  pending[0].resolve({ items: [], unreadCount: 0 });
  await first;
  assert.deepEqual(commits, [latest]);
  const third = load(profile);
  pending[2].reject(new Error('Offline'));
  await assert.rejects(third, /Offline/);
  assert.deepEqual(commits, [latest]);
  const stale = load(profile);
  const current = load(profile);
  pending[4].resolve(latest);
  await current;
  pending[3].reject(new Error('Stale failure'));
  await stale;
});

test('realtime events during an in-flight inbox request trigger a fresh read and stop cleanly', async (t) => {
  dom();
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let change;
  let subscribed;
  let release;
  let requests = 0;
  let removed = 0;
  const channel = {
    on: (_event, options, callback) => { assert.equal(options.filter, `recipient_id=eq.${id}`); change = callback; return channel; },
    subscribe: callback => { subscribed = callback; return channel; },
  };
  const stop = watchInbox(profile, {
    client: { channel: () => channel, removeChannel: () => { removed++; } },
    loadProfile: async () => ({ ...profile, active: true }),
    loadNotifications: async () => { if (++requests === 1) await new Promise(resolve => { release = resolve; }); },
  });
  subscribed('SUBSCRIBED');
  t.mock.timers.tick(300);
  await tick();
  assert.equal(requests, 1);
  change();
  t.mock.timers.tick(300);
  release();
  await tick();
  t.mock.timers.tick(300);
  await tick();
  assert.equal(requests, 2);
  window.dispatchEvent(new window.Event('pagehide'));
  stop();
  change();
  t.mock.timers.tick(30000);
  await tick();
  assert.equal(requests, 2);
  assert.equal(removed, 1);
});
