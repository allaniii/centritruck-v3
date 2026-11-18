import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { el, badge, details, tabs, fillForm, handleForm } from '../src/js/components/ui.js';
import { renderTable } from '../src/js/components/table.js';
import { renderTruckChoices, truckTone, truckStatus, updateTruckChoices, assignedDriverId } from '../src/js/components/truck-choices.js';
function dom(html = '<html><body><main id="test"></main></body></html>') {
  const { window } = parseHTML(html);
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.Node = window.Node;
  return window.document;
}

test('Truck editor preserves saved choices on edit and prompts for choices on the next add', async t => {
  const document = dom(readFileSync('admin/trucks.html', 'utf8'));
  const dialog = document.querySelector('#truck-dialog');
  const form = dialog.querySelector('form');
  assert.equal(form.querySelector('[name="engine_number"]'), null);
  const fields = [...form.querySelectorAll('input, select, textarea')];
  for (const field of fields) {
    fields[field.name] = field;
    if (field.tagName !== 'SELECT') continue;
    Object.defineProperty(field, 'value', {
      get() { return [...this.options].find(option => option.selected)?.value ?? ''; },
      set(value) {
        const option = [...this.options].find(option => option.value === value);
        if (option) option.selected = true;
      },
    });
  }
  form.elements = fields;
  form.reset = () => {
    for (const field of fields) field.value = field.getAttribute('value') ?? '';
  };
  dialog.showModal = () => { dialog.open = true; };
  const originalCustomEvent = globalThis.CustomEvent;
  globalThis.CustomEvent = document.defaultView.CustomEvent;
  t.after(() => { globalThis.CustomEvent = originalCustomEvent; });
  globalThis.location = { search: '?edit=truck' };
  const mocks = {
    '/app.js': 'export const startPage = async () => ({});',
    '/api.js': `export const one = async () => ({
      id: 'truck', type: 'Legacy flatbed', condition: 'Needs inspection', base_status: 'Out of Service',
    }); export const list = null, rpc = null, command = null, exportRows = null;`,
    '/realtime.js': 'export const liveUpdates = async () => {};',
  };
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      const match = Object.keys(mocks).find(suffix => result.url.endsWith(suffix));
      return match && context.parentURL?.endsWith('/trucks.js?truck-editor-test')
        ? { ...result, url: result.url + '?truck-editor-mock' }
        : result;
    },
    load(url, context, nextLoad) {
      if (!url.endsWith('?truck-editor-mock')) return nextLoad(url, context);
      const match = Object.keys(mocks).find(suffix => url.endsWith(suffix + '?truck-editor-mock'));
      return { format: 'module', shortCircuit: true, source: mocks[match] };
    },
  });
  try {
    await import('../src/js/pages/admin/trucks.js?truck-editor-test');
  } finally {
    hooks.deregister();
    delete globalThis.location;
  }

  assert.equal(dialog.open, true);
  assert.equal(fields.type.value, 'Legacy flatbed');
  assert.equal(fields.condition.value, 'Needs inspection');
  assert.equal(fields.base_status.value, 'Out of Service');

  document.querySelector('#new-truck').onclick();
  for (const name of ['type', 'condition', 'base_status']) assert.equal(fields[name].value, '');
  assert.equal(fields.type.hasAttribute('required'), true);
  assert.equal(fields.base_status.hasAttribute('required'), true);
  assert.equal(fields.condition.hasAttribute('required'), false);
  assert.equal(fields.type.querySelector('[data-saved-value]'), null);
  assert.equal(fields.mileage.value, '0');
});

test('Table records and detail fields render untrusted values as text', () => {
  const document = dom();
  const target = document.querySelector('#test');
  const attack = '<img src=x onerror=alert(1)>';
  renderTable(
    target,
    [
      { label: 'Driver', key: 'name' },
      { label: 'State', render: (r) => badge(r.status) },
    ],
    [{ name: attack, status: 'Available' }],
  );
  assert.equal(target.querySelector('td').textContent, attack);
  assert.equal(target.querySelector('img'), null);
  assert.equal(target.querySelector('.table-wrap').getAttribute('tabindex'), '0');
  assert.equal(target.querySelector('.table-wrap').getAttribute('role'), 'region');
  details(target, [['Name', attack]]);
  assert.equal(target.querySelector('strong').textContent, attack);
  assert.equal(target.querySelector('img'), null);
});
test('Empty records have a visible, non-fabricated state', () => {
  const document = dom();
  const target = document.querySelector('#test');
  renderTable(target, [{ label: 'ID', key: 'id' }], []);
  assert.match(target.textContent, /No records yet/);
  assert.equal(target.querySelectorAll('tbody tr').length, 0);
});
test('Settings tab selection changes panel visibility and selected state', () => {
  const document = dom(readFileSync('admin/settings.html', 'utf8'));
  tabs();
  document.querySelector('[data-tab="coding"]').click();
  assert.equal(document.querySelector('[data-tab="coding"]').getAttribute('aria-selected'), 'true');
  assert.equal(
    document.querySelector('[data-tab="account"]').getAttribute('aria-selected'),
    'false',
  );
  assert.equal(document.querySelector('[data-panel="coding"]').hidden, false);
  assert.equal(document.querySelector('[data-panel="account"]').hidden, true);
});
test('Driver accounts open inside Settings and preserve the audit tab', () => {
  const document = dom(readFileSync('admin/settings.html', 'utf8'));
  tabs();
  document.querySelector('[data-tab="drivers"]').click();
  const panel = document.querySelector('[data-panel="drivers"]');
  assert.equal(panel.hidden, false);
  assert.equal(document.querySelector('[data-panel="account"]').hidden, true);
  assert.ok(panel.querySelector('#driver-create-form'));
  assert.ok(panel.querySelector('#drivers-table'));
  assert.equal(panel.querySelector('[name="password"]').getAttribute('minlength'), '12');
  assert.equal(panel.querySelector('#driver-create-plate').hasAttribute('readonly'), true);
  document.querySelector('[data-tab="audit"]').click();
  assert.equal(panel.hidden, true);
  assert.equal(document.querySelector('[data-panel="audit"]').hidden, false);
  const directory = dom(readFileSync('admin/drivers.html', 'utf8'));
  assert.ok(directory.querySelector('#drivers-table'));
  assert.ok(directory.querySelector('#driver-filters'));
  assert.equal(directory.querySelector('#driver-create-form'), null);
  assert.doesNotMatch(directory.body.textContent, /Create Driver Account/);
  assert.equal(directory.querySelector('meta[http-equiv="refresh"]'), null);
});

test('Settings driver forms bind successfully before the registered drivers load', () => {
  const document = dom(readFileSync('admin/settings.html', 'utf8'));
  for (const id of ['driver-create-form', 'driver-edit-form']) {
    const form = document.getElementById(id);
    assert.ok(form, `Missing ${id} prevents driver initialization`);
    assert.doesNotThrow(() => handleForm(form, async () => {}));
    assert.ok(form.dataset.requestId);
  }
  const edit = document.getElementById('driver-edit-form');
  assert.equal(edit.closest('dialog').id, 'driver-edit');
  for (const name of ['id', 'full_name', 'phone', 'license_number', 'license_expiry', 'active']) {
    assert.ok(edit.querySelector(`[name="${name}"]`), `Missing edit field ${name}`);
  }
});

test('All supplied reference screenshots are packaged as source-only assets', () => {
  const manifest = readFileSync('docs/SCREENSHOT_MAP.md', 'utf8');
  for (let i = 1; i <= 25; i++)
    assert.ok(manifest.includes(`${String(i).padStart(2, '0')}-`), `Missing reference ${i}`);
});

test('Starting a new coding rule clears the previous hidden record ID', () => {
  // Hidden inputs retain their assigned value across native form.reset().
  const id = { name: 'id', type: 'hidden', value: '', defaultValue: '' };
  const weekday = { name: 'weekday', type: 'select-one', value: '0' };
  const form = {
    elements: [id, weekday], dataset: {}, querySelector: () => null,
    reset() { weekday.value = '0'; },
  };
  fillForm(form, { id: 'monday-rule', weekday: '1' });
  assert.equal(id.value, 'monday-rule');
  fillForm(form, { active: true });
  assert.equal(id.value, '');
  fillForm(form, { weekday: '2' });
  assert.equal(id.value, '');
  assert.equal(weekday.value, '2');
});

test('Dispatch truck picker shows real truck details, selection, and availability states', () => {
  const document = dom();
  const target = document.querySelector('#test');
  const trucks = [
    { id: 'one', code: 'TRK-001', plate: 'DEF 5678', type: 'Closed Van', status: 'Available', coding_today: 'Allowed', driver_name: '<img src=x>' },
    { id: 'two', code: 'TRK-002', plate: 'GHI 9012', type: 'Cargo Truck', status: 'Under Maintenance', coding_today: 'Allowed' },
    { id: 'three', code: 'TRK-003', plate: 'JKL 3456', type: 'Van', status: 'Available', coding_today: 'Coding Restriction' },
    { id: 'four', code: 'TRK-004', plate: 'MNO 7890', type: 'Truck', status: 'Out of Service', coding_today: 'Allowed' },
  ];
  let selected;
  renderTruckChoices(target, trucks, 'two', (truck) => { selected = truck.id; });
  assert.equal(target.querySelectorAll('input[type=radio]').length, 4);
  assert.equal(target.querySelector('input[value="two"]').checked, true);
  assert.equal(target.querySelector('img'), null);
  assert.match(target.textContent, /<img src=x>/);
  assert.deepEqual(trucks.map(truckTone), ['available', 'maintenance', 'restricted', 'unavailable']);
  target.querySelector('input[value="one"]').dispatchEvent(new window.Event('change'));
  assert.equal(selected, 'one');
  renderTruckChoices(target, [], '', () => {});
  assert.match(target.textContent, /No active trucks found/);
});

test('Dispatch modal keeps the checked travel interval visible and route tools in disclosure', () => {
  const document = dom(readFileSync('admin/dispatch.html', 'utf8'));
  const dialog = document.querySelector('#dispatch-dialog');
  assert.match(dialog.textContent, /Add New Dispatch/);
  assert.match(dialog.textContent, /Create Dispatch/);
  assert.equal(dialog.querySelector('[name="truck_id"]').hidden, true);
  assert.ok(dialog.querySelector('.dispatch-fields > label [name="ends_at"][required]'));
  assert.equal(dialog.querySelector('.dispatch-route-options [name="ends_at"]'), null);
  for (const name of ['area', 'starts_at', 'pickup', 'destination'])
    assert.ok(dialog.querySelector('[name="' + name + '"][required]'), name);
  assert.equal(dialog.querySelector('#dispatch-initial-status').value, 'Scheduled');
});

test('New dispatches start without a planned end and existing dispatches keep their saved end', async () => {
  const document = dom(readFileSync('admin/dispatch.html', 'utf8'));
  const form = document.querySelector('#dispatch-dialog-form');
  const fields = [...form.querySelectorAll('input, select, textarea')];
  for (const field of fields) {
    if (field.name) fields[field.name] = field;
    if (field.tagName === 'SELECT') Object.defineProperty(field, 'value', { value: '', writable: true });
  }
  form.elements = fields;
  form.reset = () => { for (const field of fields) field.value = ''; };
  globalThis.location = { search: '?edit=existing' };
  const mocks = {
    '/app.js': 'export const startPage = async () => ({ company: { default_area: "Manila" } });',
    '/services/api.js': `
      export const one = async () => ({
        id: 'existing', status: 'Scheduled', starts_at: '2026-11-18T04:00:00Z', ends_at: '2026-11-18T09:30:00Z',
      });
      export const exportRows = async () => [], rpc = async () => [], list = null, command = null;
    `,
    '/components/route-map.js': 'export const routeMap = () => {}, suggestPlaces = () => [];',
    '/components/cancellation-review.js': 'export const cancellationReview = () => ({});',
    '/services/realtime.js': 'export const liveUpdates = async () => {};',
  };
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      return context.parentURL?.endsWith('/dispatch.js?planned-end-test') &&
        (result.url.endsWith('/components/ui.js') || Object.keys(mocks).some(suffix => result.url.endsWith(suffix)))
        ? { ...result, url: result.url + '?planned-end-mock' } : result;
    },
    load(url, context, nextLoad) {
      if (url.endsWith('/components/ui.js?planned-end-mock')) {
        return { format: 'module', shortCircuit: true, source: `
          export * from "${url.split('?')[0]}";
          export const options = () => {}, showDialog = () => {};
        ` };
      }
      const match = Object.keys(mocks).find(suffix => url.endsWith(suffix + '?planned-end-mock'));
      return match ? { format: 'module', shortCircuit: true, source: mocks[match] } : nextLoad(url, context);
    },
  });
  try {
    await import('../src/js/pages/admin/dispatch.js?planned-end-test');
  } finally {
    hooks.deregister();
    delete globalThis.location;
  }
  const start = fields.starts_at;
  const end = fields.ends_at;
  const date = document.querySelector('#dispatch-date');
  function update(field, value) {
    field.value = value;
    field.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    field.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
  }
  assert.equal(end.value, '2026-11-18T17:30');
  update(start, '2026-11-18T13:00');
  assert.equal(end.value, '2026-11-18T17:30');

  await document.querySelector('#new-dispatch').onclick();
  assert.equal(end.value, '');
  update(start, '2026-11-18T22:00');
  assert.equal(end.value, '');
  update(date, '2026-11-19');
  assert.equal(end.value, '');
  update(end, '2026-11-20T02:00');
  update(start, '2026-11-19T23:00');
  assert.equal(end.value, '2026-11-20T02:00');
});

test('Dispatch distinguishes an unknown policy from restrictions and follows selected-trip results', () => {
  const document = dom();
  const target = document.querySelector('#test');
  const truck = { id: 'one', code: 'TRK-001', plate: 'ABC 1235', type: 'Van', status: 'Available', coding_today: 'Policy not configured' };
  renderTruckChoices(target, [truck], 'one', () => {});
  assert.equal(truckTone(truck), 'unavailable');
  assert.equal(truckStatus(truck), 'Policy not configured');
  assert.equal(target.querySelector('.truck-status').textContent, 'Policy not configured');
  const radio = target.querySelector('input');
  truck.eligibility_status = 'Available';
  updateTruckChoices(target, [truck]);
  assert.equal(target.querySelector('.truck-status').textContent, 'Available');
  assert.equal(truckTone(truck), 'available');
  assert.equal(target.querySelector('input'), radio);
  assert.equal(radio.checked, true);
  truck.eligibility_status = 'Coding Restriction';
  updateTruckChoices(target, [truck]);
  assert.equal(truckTone(truck), 'restricted');
  assert.equal(target.querySelector('.truck-status').textContent, 'Coding Restriction');
});

test('Dispatch uses the selected truck assignment and requires a driver assignment', () => {
  const trucks = [{ id: 'one', driver_id: 'driver-one' }, { id: 'two', driver_id: 'driver-two' }, { id: 'three', driver_id: null }];
  assert.equal(assignedDriverId(trucks, 'one'), 'driver-one');
  assert.equal(assignedDriverId(trucks, 'two'), 'driver-two');
  assert.throws(() => assignedDriverId(trucks, 'three'), /Assign a driver/);
  assert.throws(() => assignedDriverId(trucks, 'missing'), /Assign a driver/);
  const document = dom(readFileSync('admin/dispatch.html', 'utf8'));
  const form = document.querySelector('#dispatch-dialog-form');
  assert.equal(form.querySelector('[name="driver_id"]'), null);
  assert.equal(document.querySelector('.dispatch-heading p'), null);
  const labels = [...form.querySelector('.dispatch-fields').children];
  const schedule = labels.findIndex((node) => node.querySelector('#starts_at'));
  const plannedEnd = labels.findIndex((node) => node.querySelector('#ends_at'));
  const truckSelection = labels.findIndex((node) => node.classList.contains('dispatch-trucks'));
  assert.equal(plannedEnd, schedule + 1);
  assert.equal(truckSelection, plannedEnd + 1);
  assert.equal(labels[schedule].classList.contains('full'), false);
  assert.equal(labels[plannedEnd].classList.contains('full'), false);
});
