import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { handleForm } from '../src/js/components/ui.js';
import { formDraft, clearFormDrafts } from '../src/js/services/form-draft.js';
import { money } from '../src/js/utils/format.js';
import { renderTruckChoices } from '../src/js/components/truck-choices.js';
import { fetchNotifications } from '../src/js/services/notifications.js';
import { departureBlockReason, deliveryActions } from '../src/js/utils/delivery.js';
const tick = () => new Promise(setImmediate);
function dom() {
  const { document, window } = parseHTML('<html><body><main id="main"><form><input name="description" value="Engine needs checking" /><p class="form-message"></p><button type="submit">Save</button></form><div id="choices"></div></main></body></html>');
  Object.assign(globalThis, { document, window, Node: window.Node, CustomEvent: window.CustomEvent,
    FormData: class { constructor(form) { this.form = form; } *[Symbol.iterator]() { for (const field of this.form.elements) if (field.name && !field.disabled) yield [field.name, field.value]; } },
  });
  const form = document.querySelector('form');
  form.elements = [...form.querySelectorAll('input,button')];
  form.elements.description = form.querySelector('[name="description"]');
  form.reportValidity = () => true;
  return { document, window, form };
}

test('Leave warning tracks unsaved record fields in open dialogs and clears on dismissal', async () => {
  const { handleForm } = await import('../src/js/components/ui.js?leave-warning-test');
  const { form, window, document } = dom();
  const dialog = document.createElement('dialog');
  document.querySelector('#main').append(dialog);
  dialog.append(form);
  dialog.open = true;
  handleForm(form, async () => {}, undefined, { notifySuccess: false });

  const search = document.createElement('input');
  search.type = 'search';
  form.append(search);
  const edit = (field, value) => {
    field.value = value;
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  const warnsOnLeave = () => {
    const event = new window.Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  const requestId = form.dataset.requestId;
  edit(search, 'truck');
  assert.equal(warnsOnLeave(), false);
  assert.equal(form.dataset.requestId, requestId);
  edit(form.elements.description, 'New maintenance note');
  assert.equal(warnsOnLeave(), true);

  dialog.open = false;
  assert.equal(warnsOnLeave(), false);
  dialog.dispatchEvent(new window.Event('close'));
  dialog.open = true;
  assert.equal(warnsOnLeave(), false);

  edit(form.elements.description, 'Another maintenance note');
  assert.equal(warnsOnLeave(), true);
  form.dispatchEvent(new window.Event('submit', { cancelable: true }));
  await tick();
  assert.equal(warnsOnLeave(), false);
});

test('a committed save retries only refresh; a lost save response reuses the operation key', async () => {
  const { form, window, document } = dom();
  const keys = [];
  let failRefresh = true, failSave = false, refreshes = 0;
  handleForm(form, async (_data, key) => { keys.push(key); if (failSave) throw new Error('Response lost'); }, async () => { refreshes++; if (failRefresh) throw new Error('Refresh unavailable'); }, { notifySuccess: false });
  const submit = async () => { form.dispatchEvent(new window.Event('submit', { cancelable: true })); await tick(); };
  await submit();
  assert.match(form.querySelector('.form-message').textContent, /Saved successfully/);
  assert.ok(document.querySelector('#saved-refresh-error button'));
  failRefresh = false; await submit();
  assert.equal(keys.length, 1); assert.equal(refreshes, 2);
  const input = form.elements.description;
  input.value = 'Different issue to submit'; input.dispatchEvent(new window.Event('input', { bubbles: true }));
  failSave = true; await submit(); const retryKey = keys.at(-1);
  failSave = false; await submit();
  assert.equal(keys.at(-1), retryKey); assert.equal(keys.length, 3);
});

test('in-flight form input is locked and repeated submit does not issue another mutation', async () => {
  const { form, window } = dom();
  let finish, calls = 0;
  handleForm(form, async () => { calls++; await new Promise(resolve => { finish = resolve; }); }, async () => {}, { notifySuccess: false });
  form.dispatchEvent(new window.Event('submit', { cancelable: true }));
  assert.equal(form.elements.description.disabled, true);
  form.dispatchEvent(new window.Event('submit', { cancelable: true })); assert.equal(calls, 1);
  finish(); await tick();
  assert.equal(form.elements.description.disabled, false); assert.equal(form.dataset.pending, 'false');
});

test('draft recovery is explicit, owner-scoped, expires and clears on save/logout', async () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key), get length() { return values.size; }, key: index => [...values.keys()][index] };
  let state = dom(); state.form.dataset.requestId = 'stable-retry-key';
  const draft = formDraft(state.form, { owner: 'driver-a', scope: 'maintenance', fields: ['description'] }, storage);
  draft.save({ imagePath: 'driver-a/photo.jpg' });
  state = dom(); let restored;
  formDraft(state.form, { owner: 'driver-a', scope: 'maintenance', fields: ['description'], restored: data => { restored = data; } }, storage);
  assert.equal(state.form.dataset.draftPending, 'true');
  state.form.querySelector('.draft-notice button').click(); await tick();
  assert.equal(state.form.dataset.requestId, 'stable-retry-key'); assert.equal(restored.imagePath, 'driver-a/photo.jpg');
  assert.equal(state.form.dataset.draftPending, undefined);
  state.form.dispatchEvent(new state.window.CustomEvent('form-saved')); assert.equal(values.size, 0);
  draft.save(); const unrelated = dom();
  formDraft(unrelated.form, { owner: 'driver-b', scope: 'maintenance', fields: ['description'] }, storage);
  assert.equal(unrelated.form.querySelector('.draft-notice'), null);
  const key = [...values.keys()][0]; const record = JSON.parse(values.get(key)); record.savedAt = Date.now() - 86400001; values.set(key, JSON.stringify(record));
  const expired = dom(); formDraft(expired.form, { owner: 'driver-a', scope: 'maintenance', fields: ['description'] }, storage);
  assert.equal(expired.form.querySelector('.draft-notice'), null);
  draft.save(); values.set('unrelated', 'keep'); clearFormDrafts(storage);
  assert.equal(values.size, 1); assert.equal(values.get('unrelated'), 'keep');
});

test('large truck choices stay bounded while search reaches the last truck and retains selection', () => {
  const { document, window } = dom(); const target = document.querySelector('#choices');
  const trucks = Array.from({ length: 2000 }, (_, index) => ({ id: `truck-${index}`, code: `TRK-${index}`, plate: `TEST ${index}`, type: 'Truck', status: 'Available' }));
  let selected;
  renderTruckChoices(target, trucks, 'truck-0', truck => { selected = truck.id; });
  assert.equal(target.querySelectorAll('.truck-choice').length, 20);
  const search = target.querySelector('[type="search"]'); search.value = 'TRK-1999'; search.dispatchEvent(new window.Event('input'));
  assert.equal(target.querySelectorAll('.truck-choice').length, 2);
  const last = target.querySelector('[value="truck-1999"]'); last.dispatchEvent(new window.Event('change'));
  assert.equal(selected, 'truck-1999');
});

test('notification paging and unread filtering preserve recipient scoping and global unread count', async () => {
  const reads = [];
  const feed = await fetchNotifications({ id: 'driver-a', role: 'driver' }, async (_table, options) => {
    reads.push(options); return { rows: [], count: options.select === 'id' ? 80 : 120 };
  }, { page: 2, unreadOnly: true });
  assert.equal(reads[0].page, 2); assert.ok(reads[0].filters.some(filter => filter[1] === 'read_at'));
  assert.ok(reads.every(options => options.filters.some(filter => filter[1] === 'recipient_id' && filter[2] === 'driver-a')));
  assert.equal(feed.page, 2); assert.equal(feed.total, 120); assert.equal(feed.unreadCount, 80);
});

test('currency preserves stored centavos and whole-peso readability', () => {
  assert.equal(money(100.5), '₱100.50'); assert.equal(money(100.01), '₱100.01'); assert.equal(money(100), '₱100');
});

test('departure controls explain recorded readiness blocks while a running delivery can still finish', () => {
  const now = new Date('2026-11-14T10:00:00+08:00');
  const trip = { id: 'trip', truck_id: 'truck', status: 'Scheduled', starts_at: '2026-11-14T09:00:00+08:00', ends_at: '2026-11-14T12:00:00+08:00' };
  const truck = { id: 'truck', status: 'Out of Service', registration_expiry: '2099-01-01' };
  const reason = departureBlockReason(trip, truck, {}, now);
  assert.match(reason, /out of service/); assert.equal(deliveryActions(trip, null, now, false, reason).canStart, false);
  assert.match(departureBlockReason(trip, { ...truck, status: 'Available' }, { license_expiry: '2026-11-13' }, now), /licence expires/);
  assert.equal(departureBlockReason(trip, { ...truck, status: 'Available' }, { license_expiry: null }, now), '');
  assert.equal(deliveryActions({ ...trip, status: 'On the Way' }, trip.id, now, false, reason).canFinish, true);
});
