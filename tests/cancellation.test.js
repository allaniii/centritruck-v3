import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { parseHTML } from 'linkedom';
import * as ui from '../src/js/components/ui.js';
import { deliveryActions } from '../src/js/utils/delivery.js';

test('Pending cancellation blocks departure but allows an ongoing delivery to finish', () => {
  const now = new Date();
  const trip = { id: 'trip', status: 'Scheduled', starts_at: new Date(+now - 1000), ends_at: new Date(+now + 60000) };
  assert.equal(deliveryActions(trip, null, now, false).canStart, true);
  assert.equal(deliveryActions(trip, null, now, true).canStart, false);
  assert.equal(deliveryActions({ ...trip, status: 'On the Way' }, 'trip', now, true).canFinish, true);
});

test('Cancellation UI redirects only new maintenance reports, submits other reasons directly, and recovers from load failures', async () => {
  const { document, window } = parseHTML('<html><body><button id="trigger"></button><div id="target"></div><div id="decision"></div></body></html>');
  const writes = [], redirects = [], drafts = new Map(), preferences = new Map(), notices = [];
  let save, rows = [], fail = false, refreshed = 0;
  const decision = { id: 'approved', driver_id: 'driver-1', dispatch_id: 'other-trip', dispatch_code: 'DSP-2', status: 'Approved', decided_at: new Date().toISOString(), decision_note: 'Return to depot', reason: 'Maintenance / vehicle problem', explanation: 'Engine leaking', pickup: 'Cavite', destination: 'Manila', truck_code: 'TRK-2', plate: 'ABC 123' };
  let decisions = [decision], failDecision = false;
  Object.assign(globalThis, { document, window, Node: window.Node,
    Option: function(text, value) { const option = document.createElement('option'); option.textContent = text; option.value = value; return option; },
    location: { assign: url => redirects.push(url) }, sessionStorage: { getItem: key => drafts.get(key), setItem: (key, value) => drafts.set(key, value) },
    localStorage: { getItem: key => preferences.get(key), setItem: (key, value) => preferences.set(key, value) } });
  globalThis.__cancellationTest = {
    ui: { ...ui, showDialog: dialog => { dialog.open = true; }, toast: (...args) => notices.push(args),
      handleForm: (form, callback, after) => {
        save = async (...args) => { await callback(...args); await after?.(); };
        form.elements = Object.fromEntries([...form.querySelectorAll('[name]')].map(field => [field.name, field]));
        const reason = form.elements.reason;
        Object.defineProperty(reason, 'value', { writable: true, value: 'Maintenance / vehicle problem' });
        const report = form.elements.report_id;
        Object.defineProperty(report, 'value', { writable: true, value: '' });
        report.add = option => report.append(option);
        form.reset = () => { reason.value = 'Maintenance / vehicle problem'; report.value = ''; };
        form.closest('dialog').close = () => { form.closest('dialog').open = false; };
      } },
    api: { list: async (table, options) => {
      if (table === 'cancellation_requests' && options.order === 'decided_at') {
        assert.deepEqual(options.filters, [['in', 'status', ['Approved', 'Declined']]]);
        assert.equal(options.pageSize, 1);
        if (failDecision) throw new Error('Decision offline');
        return { rows: decisions };
      }
      if (fail) throw new Error('Offline');
      return { rows: table === 'cancellation_requests' ? rows : [{ id: 'report', code: 'MR-1', status: 'Open', category: 'Engine' }] };
    }, command: async (...args) => writes.push(args), exportRows: async (...args) => (await globalThis.__cancellationTest.api.list(...args)).rows },
  };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (result.url.endsWith('/components/ui.js') || result.url.endsWith('/services/api.js')) return { ...result, url: result.url + '?cancellation-test' };
      return result;
    },
    load(url, context, next) {
      if (url.endsWith('/components/ui.js?cancellation-test')) return { format: 'module', shortCircuit: true, source: 'export const {el,button,badge,showDialog,handleForm,confirmAction,toast}=globalThis.__cancellationTest.ui;' };
      if (url.endsWith('/services/api.js?cancellation-test')) return { format: 'module', shortCircuit: true, source: 'export const {list,command,exportRows}=globalThis.__cancellationTest.api;' };
      return next(url, context);
    },
  });
  let cancellationRequest;
  try { ({ cancellationRequest } = await import('../src/js/components/cancellation-request.js')); } finally { hooks.deregister(); }
  const trip = { id: 'trip', code: 'DSP-1', truck_id: 'truck', truck_code: 'TRK-1', status: 'Scheduled', pickup: 'Depot', destination: 'Manila' };
  const trigger = document.querySelector('#trigger'), target = document.querySelector('#target');
  const decisionTarget = document.querySelector('#decision');
  let focusReturned = false;
  const setup = () => cancellationRequest({ target, decisionTarget, trigger, getDelivery: () => trip, refresh: async () => { refreshed++; }, company: {}, returnFocus: { focus: () => { focusReturned = true; } } });
  const controller = setup();
  assert.equal(await controller.update(trip), false);
  assert.match(decisionTarget.textContent, /DSP-2 · Cancellation approved/);
  assert.match(decisionTarget.textContent, /You no longer need to complete this delivery/);
  const details = decisionTarget.querySelector('.decision-details');
  const expand = decisionTarget.querySelector('[aria-expanded]');
  assert.equal(details.hidden, true, 'confirmation details must not take space before requested');
  assert.equal(expand.getAttribute('aria-controls'), details.id);
  expand.click();
  assert.equal(details.hidden, false);
  assert.equal(expand.getAttribute('aria-expanded'), 'true');
  await controller.update(trip);
  assert.equal(decisionTarget.querySelector('[aria-expanded]'), expand, 'refresh must preserve controls and focus');
  assert.equal(details.hidden, false, 'refresh must not close details being read');
  expand.click();
  assert.equal(details.hidden, true);
  assert.match(decisionTarget.textContent, /Engine leaking/);
  assert.match(decisionTarget.textContent, /Cavite → Manila/);
  assert.equal(decisionTarget.classList.contains('cancellation-approved'), true);
  assert.deepEqual(notices[0], ['DSP-2: your cancellation request was approved.', false, 'success']);
  assert.match(decisionTarget.textContent, /Currently viewing DSP-1/);
  assert.match(decisionTarget.textContent, /Return to depot/);
  await trigger.onclick();
  await save({ reason: 'Maintenance / vehicle problem', report_id: '', explanation: 'Engine is leaking' }, 'key1');
  assert.deepEqual(redirects, ['maintenance.html?cancel_dispatch=trip']);
  assert.equal(JSON.parse(drafts.get('centritruck:draft:cancellation-request::trip')).explanation, 'Engine is leaking');
  assert.equal(writes.length, 0);
  await save({ reason: 'Blocked route', report_id: 'report', explanation: 'Road is closed' }, 'key2');
  assert.deepEqual(writes[0], ['cancellation_request', { dispatch_id: 'trip', expected_truck_id: 'truck', reason: 'Blocked route', explanation: 'Road is closed' }, 'key2']);
  assert.equal(refreshed, 1);
  await save({ reason: 'Maintenance / vehicle problem', report_id: 'report', explanation: 'Engine is leaking' }, 'key3');
  assert.equal(writes[1][1].report_id, 'report');
  assert.equal(redirects.length, 1);
  rows = [{ id: 'request', status: 'Pending', reason: 'Other', explanation: '<img onerror=alert(1)>', created_at: new Date().toISOString() }];
  assert.equal(await controller.update(trip), true);
  assert.equal(trigger.disabled, true);
  assert.equal(target.querySelector('img'), null);
  fail = true;
  assert.equal(await controller.update(trip), true);
  assert.match(target.textContent, /Offline/);
  assert.equal(trigger.disabled, true);
  fail = false; rows = [];
  assert.equal(await controller.update(trip), false);
  assert.equal(trigger.disabled, false);
  assert.equal(notices.length, 3, 'only one confirmation toast per decision across refreshes');
  // An approved trip leaves the queue; the remaining trip can have older withdrawn requests.
  rows = [{ id: 'withdrawn', status: 'Withdrawn', reason: 'Other', explanation: 'Older request', created_at: new Date().toISOString() }];
  await controller.update(trip);
  assert.match(target.textContent, /DSP-1 · Cancellation request · Withdrawn/);
  assert.match(decisionTarget.textContent, /DSP-2 · Cancellation approved/);
  await controller.update(undefined);
  assert.equal(target.textContent, '');
  assert.equal(trigger.disabled, true);
  assert.match(decisionTarget.textContent, /DSP-2 · Cancellation approved/);
  assert.doesNotMatch(decisionTarget.textContent, /Currently viewing/);
  failDecision = true;
  assert.equal(await controller.update(trip), false, 'a decision-summary outage must not block an eligible delivery');
  assert.match(decisionTarget.textContent, /Decision offline/);
  failDecision = false; decisions = [];
  await controller.update(trip);
  assert.equal(decisionTarget.hidden, true);
  assert.equal(decisionTarget.textContent, '');
  decisions = [decision];
  await controller.update(trip);
  decisionTarget.querySelector('[aria-label^="Dismiss"]').click();
  assert.equal(decisionTarget.hidden, true);
  assert.equal(focusReturned, true);
  assert.equal(preferences.size, 1);
  await controller.update(trip);
  assert.equal(decisionTarget.hidden, true, 'polling must not restore a dismissed confirmation');
  const reloaded = setup();
  await reloaded.update(trip);
  assert.equal(decisionTarget.hidden, true, 'dismissal survives a new page instance');
  decisions = [{ ...decision, id: 'next-request', status: 'Declined' }];
  await reloaded.update(trip);
  assert.equal(decisionTarget.hidden, false, 'a new decision must still be shown');
  assert.equal(decisionTarget.classList.contains('cancellation-approved'), false);
  assert.match(decisionTarget.textContent, /Cancellation declined/);
  assert.match(decisionTarget.textContent, /Review the admin note/);
  rows = [{ id: 'pending', status: 'Pending', reason: 'Other', explanation: 'Waiting for review', created_at: decision.decided_at }];
  decisionTarget.querySelector('[aria-label^="Dismiss"]').click();
  assert.equal(await reloaded.update(trip), true);
  assert.equal(decisionTarget.hidden, true);
  assert.match(target.textContent, /Awaiting admin review/, 'dismissing an old decision must not hide pending requests');
  globalThis.localStorage = { getItem: () => { throw new Error('Storage blocked'); }, setItem: () => { throw new Error('Storage blocked'); } };
  decisions = [{ ...decision, id: 'storage-blocked-request' }];
  await reloaded.update(trip);
  decisionTarget.querySelector('[aria-label^="Dismiss"]').click();
  await reloaded.update(trip);
  assert.equal(decisionTarget.hidden, true, 'blocked storage must still allow dismissal for this visit');
  assert.match(notices.at(-1)[0], /could not remember/);
});
