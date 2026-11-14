import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { liveUpdates } from '../src/js/services/realtime.js';
const tick = () => new Promise(setImmediate);

test('sync feedback survives offline, failed reads and back/forward restoration without duplicate subscriptions', async t => {
  const { document, window } = parseHTML('<html><body><main id="main"><div class="page-header"></div></main></body></html>');
  Object.assign(globalThis, { document, window });
  let online = true, requests = 0, channels = 0, removed = 0, fail = false, subscribed;
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const client = { channel: () => {
    channels++;
    const channel = { on: () => channel, subscribe: callback => { subscribed = callback; return channel; } };
    return channel;
  }, removeChannel: () => { removed++; } };
  const stop = await liveUpdates(['trucks'], async () => { requests++; if (fail) throw new Error('Connection interrupted'); }, { client });
  try {
    assert.match(document.querySelector('#sync-status').textContent, /Last synced/);
    subscribed('CHANNEL_ERROR'); assert.match(document.querySelector('#sync-status').textContent, /30 seconds/);
    online = false; window.dispatchEvent(new window.Event('offline'));
    assert.match(document.querySelector('#sync-status').textContent, /Offline/);
    const offlineCount = requests; t.mock.timers.tick(30000); await tick(); assert.equal(requests, offlineCount);
    online = true; fail = true; window.dispatchEvent(new window.Event('online')); await tick();
    assert.match(document.querySelector('#sync-status').textContent, /Refresh failed/); assert.ok(document.querySelector('#live-error button'));
    fail = false; document.querySelector('#live-error button').click(); await tick(); assert.equal(document.querySelector('#live-error'), null);
    const hide = new window.Event('pagehide'); hide.persisted = true; window.dispatchEvent(hide); assert.equal(removed, 1);
    const pausedCount = requests; t.mock.timers.tick(30000); await tick(); assert.equal(requests, pausedCount);
    const show = new window.Event('pageshow'); show.persisted = true; window.dispatchEvent(show); await tick();
    assert.equal(channels, 2); assert.ok(requests > pausedCount);
    stop(); stop(); assert.equal(removed, 2);
    const stoppedCount = requests; t.mock.timers.tick(30000); await tick(); assert.equal(requests, stoppedCount);
  } finally { stop(); delete navigator.onLine; }
});
