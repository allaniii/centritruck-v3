import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import * as ui from '../src/js/components/ui.js';
import { renderDelivery } from '../src/js/services/driver.js';
import { selectDriverDeliveries } from '../src/js/utils/delivery.js';

const tick = () => new Promise(resolve => setImmediate(resolve));

test('Delivery Status selects the requested trip, updates its map/form/history, and submits that dispatch ID', { timeout: 5000 }, async () => {
  const { document, window } = parseHTML(readFileSync('driver/delivery-status.html', 'utf8'));
  Object.assign(globalThis, { document, window, Node: window.Node });
  const now = Date.now();
  const trips = [
    { id: 'past', code: 'DSP-PAST', status: 'Scheduled', starts_at: new Date(now - 3 * 3600000).toISOString(), ends_at: new Date(now - 2 * 3600000).toISOString() },
    { id: 'ready', code: 'DSP-READY', status: 'Scheduled', starts_at: new Date(now - 600000).toISOString(), ends_at: new Date(now + 3600000).toISOString() },
    { id: 'later', code: 'DSP-LATER', status: 'Scheduled', starts_at: new Date(now + 2 * 3600000).toISOString(), ends_at: new Date(now + 3 * 3600000).toISOString() },
  ].map(row => ({ ...row, pickup: `Pickup ${row.id}`, destination: `Destination ${row.id}`, updated_at: row.starts_at, truck_code: 'TRK-1', plate: 'TEST 12' }));
  const form = document.querySelector('#delivery-form');
  const fields = [...form.querySelectorAll('input,button')];
  fields.id = form.querySelector('[name="id"]');
  form.elements = fields;
  form.reset = () => { fields.forEach(field => { if (field.type === 'radio') field.checked = false; }); };
  const maps = [], history = [], writes = [];
  const notices = [];
  let failSave = false;
  let stateLoads = 0;
  let holdRoute = true, releaseRoute;
  let submit, afterSave, refreshPage;
  globalThis.__driverScheduleTest = {
    app: { startPage: async () => ({ company: {}, profile: { role: 'driver' } }) },
    ui: {
      ...ui,
      handleForm: (_form, save, after, options) => { submit = save; afterSave = after; assert.equal(options.notifySuccess, false); },
      confirmAction: async () => true,
      toast: (...args) => notices.push(args),
    },
    driver: {
      driverState: async () => { stateLoads++; return { ...selectDriverDeliveries(trips), truck: null }; },
      renderDelivery,
      renderCoding: async () => {},
    },
    api: {
      list: async (table, options) => {
        if (table === 'delivery_status_logs') { history.push(options.filters[0][2]); return { rows: [] }; }
        const id = options.filters?.find(filter => filter[1] === 'id')?.[2];
        const statuses = options.filters?.find(filter => filter[0] === 'in' && filter[1] === 'status')?.[2];
        return { rows: trips.filter(row => (!id || row.id === id) && (!statuses || statuses.includes(row.status))) };
      },
      command: async (action, payload, key) => {
        if (failSave) throw new Error('Connection lost');
        writes.push({ action, payload, key });
        const row = trips.find(trip => trip.id === payload.id);
        row.status = payload.status;
        row.departed_at = new Date().toISOString();
      },
    },
    map: { routeMap: () => async row => { maps.push(row?.id); if (holdRoute) await new Promise(resolve => { releaseRoute = resolve; }); } },
    realtime: { liveUpdates: async (_tables, refresh) => { refreshPage = refresh; await refresh(); } },
    cancellation: { cancellationRequest: () => ({ update: async () => false }) },
  };
  const replacements = {
    '/app.js': ['app', 'startPage'], '/components/ui.js': ['ui', '$,badge,handleForm,confirmAction,toast,el,details,button,empty,showDialog'],
    '/services/driver.js': ['driver', 'driverState,renderDelivery,renderCoding'],
    '/services/api.js': ['api', 'command,list,one,exportRows'],
    '/components/route-map.js': ['map', 'routeMap'], '/services/realtime.js': ['realtime', 'liveUpdates'],
    '/components/cancellation-request.js': ['cancellation', 'cancellationRequest'],
  };
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      if (Object.keys(replacements).some(suffix => result.url.endsWith(suffix))) return { ...result, url: result.url + '?driver-schedule-test' };
      return result;
    },
    load(url, context, nextLoad) {
      const match = Object.entries(replacements).find(([suffix]) => url.split('?')[0].endsWith(suffix));
      if (!match) return nextLoad(url, context);
      const [, [key, exports]] = match;
      return { format: 'module', shortCircuit: true, source: `export const {${exports}} = globalThis.__driverScheduleTest.${key};` };
    },
  });
  try { await import('../src/js/pages/driver/delivery-status.js'); }
  finally { hooks.deregister(); }
  assert.equal(typeof releaseRoute, 'function', 'a slow provider is still pending while the core page finishes initialization');
  holdRoute = false; releaseRoute(); await tick();
  const stack = document.querySelector('#delivery-stack');
  const queue = stack.querySelector('.delivery-queue');
  queue.open = true;
  queue.dispatchEvent(new window.Event('toggle'));
  const choose = async id => {
    stack.querySelector(`.delivery-queue-item[data-delivery-id="${id}"]`).click(); await tick();
  };
  const start = form.querySelector('[value="On the Way"]');
  assert.equal(stack.querySelector('.delivery-stack-front').dataset.deliveryId, 'ready');
  assert.equal(start.disabled, false);
  await choose('later');
  assert.equal(fields.id.value, 'later');
  assert.equal(maps.at(-1), 'later');
  assert.equal(history.at(-1), 'later');
  assert.equal(start.disabled, true);
  const oldKey = form.dataset.requestId;
  await choose('ready');
  assert.equal(start.disabled, false);
  assert.notEqual(form.dataset.requestId, oldKey);
  assert.match(document.querySelector('#delivery-action-context').textContent, /DSP-READY/);
  await submit({ id: fields.id.value, status: 'On the Way' }, form.dataset.requestId);
  await afterSave();
  assert.equal(writes[0].payload.id, 'ready');
  assert.equal(form.querySelector('[value="Delivered"]').disabled, false);
  await choose('later');
  assert.equal(start.disabled, true);
  assert.match(document.querySelector('#delivery-action-context').textContent, /Another trip is On Route/);
  await refreshPage();
  assert.equal(stack.querySelector('.delivery-stack-front').dataset.deliveryId, 'later');
  assert.equal(fields.id.value, 'later');
  assert.equal(writes.length, 1);
  assert.equal(stateLoads, 3, 'browsing cards must not reload all assignments');
  const mapCount = maps.length;
  await refreshPage();
  assert.equal(maps.length, mapCount, 'unchanged realtime refresh must not redraw the map');
  trips.find(row => row.id === 'later').status = 'Cancelled';
  await refreshPage();
  assert.equal(fields.id.value, 'ready');
  assert.match(document.querySelector('#delivery-selection-notice').textContent, /DSP-LATER was cancelled\. Now showing DSP-READY/);
  const completionNotice = document.querySelector('#delivery-selection-notice');
  assert.equal(completionNotice.classList.contains('delivery-completed'), false);
  failSave = true;
  const beforeFailedSave = notices.length;
  await assert.rejects(submit({ id: 'ready', status: 'Delivered' }, form.dataset.requestId), /Connection lost/);
  assert.equal(notices.length, beforeFailedSave, 'failed saves must not announce completion');
  assert.equal(completionNotice.classList.contains('delivery-completed'), false);
  failSave = false;
  await submit({ id: 'ready', status: 'Delivered' }, form.dataset.requestId);
  assert.deepEqual(notices.at(-1), ['Delivery DSP-READY completed successfully.', false, 'success']);
  await afterSave();
  assert.equal(completionNotice.hidden, false);
  assert.equal(completionNotice.classList.contains('delivery-completed'), true);
  assert.match(completionNotice.textContent, /DSP-READY completed successfully/);
  assert.doesNotMatch(completionNotice.textContent, /cancelled|reassigned|may have/);
  await refreshPage();
  assert.match(completionNotice.textContent, /DSP-READY completed successfully/);
  document.querySelector('#show-current-trip').click(); await tick();
  assert.equal(completionNotice.hidden, true);
  assert.equal(completionNotice.classList.contains('delivery-completed'), false);
  trips.forEach(row => { row.status = 'Delivered'; });
  await refreshPage();
  assert.equal(document.querySelector('#recent-delivery').hidden, false);
  assert.match(document.querySelector('#current-delivery').textContent, /Delivered/);
  assert.equal(form.querySelector('[type="submit"]').disabled, true);
  assert.match(stack.textContent, /No outstanding deliveries/);
});
