import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { enhanceTouchControls, setTouchSuggestions, steppedValue, touchDateRange, validMileage } from '../src/js/components/touch-controls.js';
import { fillForm } from '../src/js/components/ui.js';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function setup(t, markup, now = () => new Date('2026-11-17T18:00:00Z')) {
  const { document, window } = parseHTML(`<html><body>${markup}</body></html>`);
  Object.assign(globalThis, { document, window, Node: window.Node });
  for (const field of document.querySelectorAll('input,select,textarea')) {
    Object.defineProperty(field, 'form', { value: field.closest('form'), configurable: true });
    for (const name of ['min', 'max', 'step', 'type']) if (field[name] === undefined) field[name] = field.getAttribute(name) || '';
    for (const name of ['required', 'readOnly']) if (field[name] === undefined) field[name] = field.hasAttribute(name.toLowerCase());
    if (field.tagName === 'SELECT') {
      let value = field.querySelector('option[selected]')?.value ?? field.querySelector('option')?.value ?? '';
      Object.defineProperty(field, 'value', { get: () => value, set: next => { value = next; }, configurable: true });
    }
  }
  for (const form of document.querySelectorAll('form')) {
    form.elements = [...form.querySelectorAll('input,select,textarea')];
    const idField = form.querySelector('[name="id"]');
    if (idField) Object.defineProperty(form, 'id', { get: () => idField });
    form.reset = () => { form.elements.forEach(field => { field.value = ''; }); form.dispatchEvent(new window.Event('reset', { bubbles: true })); };
  }
  const api = enhanceTouchControls(document, { now });
  t.after(() => api.disconnect());
  const click = (group, text) => [...group.querySelectorAll('button')].find(button => button.textContent === text).click();
  return { document, window, api, click };
}

test('Touch presets use Manila dates and bounded numeric changes preserve decimals', () => {
  const now = new Date('2026-11-30T20:00:00Z');
  assert.deepEqual(touchDateRange('today', now), ['2026-12-01', '2026-12-01']);
  assert.deepEqual(touchDateRange('week', now), ['2026-11-25', '2026-12-01']);
  assert.deepEqual(touchDateRange('month', now), ['2026-12-01', '2026-12-01']);
  assert.equal(steppedValue('0.1', .2), '0.3');
  assert.equal(steppedValue('50', -100, { min: '0' }), '0');
  assert.equal(steppedValue('2200', 1, { max: '2200' }), '2200');
  assert.equal(steppedValue('', 1, { min: '1' }), '2');
});

test('Today and Tomorrow are labeled icon shortcuts inside each scheduling date field', t => {
  const { document, api } = setup(t, `<form>
    <label>Date<input id="dispatch-date" type="date" /></label>
    <label>Scheduled date<input id="scheduled_date" name="scheduled_date" type="date" /></label>
  </form>`);
  for (const id of ['dispatch-date', 'scheduled_date']) {
    const field = document.getElementById(id);
    const label = document.querySelector(`label[for="${id}"]`);
    const frame = field.closest('.touch-date-inline');
    assert.ok(label);
    const icons = [...frame.querySelectorAll('button')];
    assert.deepEqual(icons.map(button => button.getAttribute('aria-label')), ['Today', 'Tomorrow']);
    assert.ok(icons.every(button => button.type === 'button' && button.querySelector('svg') && !button.textContent));
    assert.equal(field.type, 'date');
    icons[1].click();
    assert.equal(field.value, '2026-11-19');
    assert.equal(icons[1].getAttribute('aria-pressed'), 'true');
    icons[0].click();
    assert.equal(field.value, '2026-11-18');
    assert.equal(icons[1].getAttribute('aria-pressed'), 'false');
    field.disabled = true;
    api.sync();
    assert.ok(icons.every(button => button.disabled));
  }
});

test('Dispatch Date filter puts Today and All Dates inside the field', t => {
  const { document, click } = setup(t, '<form id="filters" class="dispatch-filters"><label>Date<input id="date" name="date" type="date" /></label></form>');
  const field = document.getElementById('date');
  const frame = field.closest('.touch-date-inline');
  const buttons = [...frame.querySelectorAll('button')];
  const changes = [];
  field.addEventListener('change', () => changes.push(field.value));

  assert.deepEqual(buttons.map(button => button.textContent), ['Today', 'All Dates']);
  assert.equal(document.querySelector('label').getAttribute('for'), 'date');
  assert.equal(buttons[1].getAttribute('aria-pressed'), 'true');
  click(frame, 'Today');
  assert.equal(field.value, '2026-11-18');
  assert.equal(buttons[0].getAttribute('aria-pressed'), 'true');
  click(frame, 'All Dates');
  assert.equal(field.value, '');
  assert.equal(buttons[1].getAttribute('aria-pressed'), 'true');
  assert.deepEqual(changes, ['2026-11-18', '']);
});

test('Choice buttons edit native fields, signal changes, restore form values and obey disabled state', async t => {
  const { document, api, click, window } = setup(t, '<dialog><form><label>Priority<select name="priority" required><option value="Low">Low</option><option value="High">High</option></select></label></form></dialog>');
  const field = document.querySelector('select'), form = field.form;
  let inputs = 0, changes = 0;
  field.addEventListener('input', () => inputs++); field.addEventListener('change', () => changes++);
  click(form, 'High');
  assert.equal(field.value, 'High');
  assert.equal(inputs, 1); assert.equal(changes, 1);
  assert.equal(form.querySelector('[aria-pressed="true"]').textContent, 'High');
  fillForm(form, { priority: 'Low' });
  assert.equal(form.querySelector('[aria-pressed="true"]').textContent, 'Low');
  field.disabled = true; await tick();
  assert.ok([...form.querySelectorAll('button')].every(button => button.disabled));
  click(form, 'High'); assert.equal(field.value, 'Low');
  field.disabled = false; api.sync();
  field.dispatchEvent(new window.Event('invalid', { cancelable: true }));
  assert.equal(form.querySelector('.touch-error').hidden, false);
  click(form, 'High'); assert.equal(form.querySelector('.touch-error').hidden, true);
  assert.equal(form.querySelectorAll('.touch-field').length, 1);
});

test('Date ranges change both bounds atomically and preserve required custom inputs', t => {
  const { document, click } = setup(t, '<form><label>From<input name="from" type="date" required /></label><label>To<input name="to" type="date" required /></label></form>');
  const form = document.querySelector('form'), from = form.querySelector('[name="from"]'), to = form.querySelector('[name="to"]');
  const changes = [];
  form.addEventListener('change', () => changes.push([from.value, to.value]));
  click(form, 'Last 7 days');
  assert.deepEqual(changes, [['2026-11-12', '2026-11-18']]);
  assert.equal(form.querySelector('[data-preset="all"]'), null);
  assert.equal(from.getAttribute('type'), 'date');
  assert.equal(form.querySelectorAll('[name="from"]').length, 1);
});

test('Next Maintenance shortcuts use calendar months from the Manila date and allow manual edits', t => {
  let instant = new Date('2027-01-30T17:00:00Z'); // January 31 in Manila.
  const { document, window, click } = setup(t,
    '<form><label>Next Maintenance<input name="next_maintenance" type="date" data-touch-date="maintenance" /></label></form>',
    () => instant);
  const field = document.querySelector('input');
  const form = field.form;
  assert.equal(field.value, '');
  for (const [label, day] of [
    ['+1 month', '2027-02-28'],
    ['+2 months', '2027-03-31'],
    ['+3 months', '2027-04-30'],
  ]) {
    click(form, label);
    assert.equal(field.value, day);
    assert.equal(form.querySelector('[aria-pressed="true"]').textContent, label);
  }
  field.value = '2027-05-19';
  field.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(field.value, '2027-05-19');
  assert.equal(form.querySelector('[aria-pressed="true"]'), null);

  instant = new Date('2028-01-30T17:00:00Z');
  click(form, '+1 month');
  assert.equal(field.value, '2028-02-29');
  instant = new Date('2028-11-29T17:00:00Z');
  click(form, '+2 months');
  assert.equal(field.value, '2029-01-30');
});

test('Steppers and plate digits retain editable values without submitting forms', t => {
  const { document, click, api } = setup(t, '<form id="rule-form"><label>Digits<input name="digits" value="1,2" required /></label><label>Threshold<input name="due_soon_days" type="number" value="2" min="1" max="3" /></label></form>');
  const form = document.querySelector('form'), digits = form.querySelector('[name="digits"]'), number = form.querySelector('[type="number"]');
  let submits = 0; form.addEventListener('submit', () => submits++);
  click(form.querySelector('.touch-digits'), '3'); assert.equal(digits.value, '1,2,3');
  click(form.querySelector('.touch-digits'), '1'); assert.equal(digits.value, '2,3');
  click(form.querySelector('.touch-stepper'), '+1'); assert.equal(number.value, '3');
  assert.equal(form.querySelector('.touch-stepper button:last-child').disabled, true);
  form.dataset.pending = 'true'; api.sync();
  click(form.querySelector('.touch-stepper'), '−1'); assert.equal(number.value, '3');
  assert.equal(submits, 0);
});

test('Symptom suggestions append without overwriting details and follow the selected category', async t => {
  const { document, click, api } = setup(t, '<form id="report-form"><label>Category<select name="category"><option value="Engine">Engine</option><option value="Tires">Tires</option></select></label><label>Description<textarea name="description">Started after pickup.</textarea></label></form>');
  const form = document.querySelector('form'), description = form.querySelector('textarea');
  click(description.closest('.touch-field'), 'Unusual engine noise.');
  assert.equal(description.value, 'Started after pickup.\nUnusual engine noise.');
  click(description.closest('.touch-field'), 'Unusual engine noise.');
  assert.equal(description.value.split('Unusual engine noise.').length, 2);
  click(form.querySelector('select').closest('.touch-field'), 'Tires'); await tick();
  assert.match(description.closest('.touch-field').textContent, /Flat tire/);
  assert.equal(description.value, 'Started after pickup.\nUnusual engine noise.');
  setTouchSuggestions(description, ['A <script> tag is text.']); api.sync();
  assert.equal(form.querySelector('script'), null);
});

test('Dispatch shows the current-time button and keeps departure and duration selections', async t => {
  const { document, window, api } = setup(t, '<form id="dispatch-dialog-form"><input name="id" type="hidden" /><label>Start<input id="starts_at" name="starts_at" type="datetime-local" value="2026-11-18T22:00" /></label><label>End<input id="ends_at" name="ends_at" type="datetime-local" /></label></form>');
  const start = document.querySelector('[name="starts_at"]');
  const end = document.querySelector('[name="ends_at"]');
  const time = start.closest('.touch-field').querySelector('select');
  const duration = end.closest('.touch-field').querySelector('select');
  for (const field of [start, end]) {
    const frame = field.closest('.touch-date-inline');
    assert.equal(frame.previousElementSibling.getAttribute('for'), field.id);
    assert.ok(frame.nextElementSibling.querySelector('select'));
  }
  const currentTime = start.closest('.touch-date-inline').querySelector('button');
  assert.equal(currentTime.getAttribute('aria-label'), 'Use current date and time (Manila)');
  assert.equal(currentTime.type, 'button');
  assert.ok(currentTime.querySelector('svg'));
  function choose(select, value) {
    [...select.options].find(option => option.value === value).selected = true;
    select.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal(select.value, value);
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  }
  assert.equal(time.firstElementChild.textContent, 'Choose departure time…');
  assert.equal(duration.value, '');
  choose(duration, '4');
  assert.equal(end.value, '2026-11-19T02:00');
  choose(time, '17:00');
  assert.equal(start.value, '2026-11-18T17:00');
  assert.equal(time.value, '17:00');
  choose(duration, '12');
  assert.equal(end.value, '2026-11-19T05:00');

  end.value = '2026-11-19T04:30';
  end.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(duration.value, '');
  const events = [];
  start.addEventListener('input', () => events.push('input'));
  start.addEventListener('change', () => events.push('change'));
  currentTime.click();
  assert.equal(start.value, '2026-11-18T02:00');
  assert.deepEqual(events, ['input', 'change']);
  assert.equal(time.value, '');
  assert.equal(end.value, '2026-11-19T04:30');
  start.disabled = true;
  api.sync();
  assert.equal(currentTime.disabled, true);

  const label = document.createElement('label');
  label.innerHTML = 'Choice<select data-touch-choice name="choice"><option value="a">A</option></select>';
  document.querySelector('form').append(label); await tick();
  const field = label.querySelector('select');
  field.innerHTML = '<option value="b">B</option><option value="c">C</option>'; await tick(); api.sync();
  assert.equal(field.closest('.touch-field').querySelectorAll('button').length, 2);
  assert.equal(field.closest('.touch-field').querySelectorAll('.touch-choices').length, 1);
});

test('Autocomplete stays hidden until typing, filters values, supports keyboard selection and closes on blur', t => {
  const { document, window, api } = setup(t, '<form><label>Make<input name="make" /></label></form>');
  const field = document.querySelector('input');
  setTouchSuggestions(field, ['Isuzu', 'Hino', 'Fuso']); api.sync();
  const list = document.querySelector('[role="listbox"]');
  assert.equal(list.hidden, true);
  field.value = 'is'; field.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(list.hidden, false); assert.equal(list.children.length, 1);
  const key = name => { const event = new window.Event('keydown', { cancelable: true }); event.key = name; field.dispatchEvent(event); };
  key('ArrowDown'); key('Enter');
  assert.equal(field.value, 'Isuzu'); assert.equal(list.hidden, true);
  field.value = 'o'; field.dispatchEvent(new window.Event('input', { bubbles: true }));
  field.dispatchEvent(new window.Event('blur')); assert.equal(list.hidden, true);
  assert.equal(document.querySelectorAll('.touch-autocomplete').length, 1);
});

test('Mileage rejects exponents, signs, nonnumbers and values above ten million', () => {
  for (const value of ['0', '10000000', '120.5']) assert.equal(validMileage(value), true);
  for (const value of ['1e5', '-1', '10000000.1', 'Infinity', '12km', '']) assert.equal(validMileage(value), false);
});

test('Service dropdown keeps native input and change selections and preserves custom entries', async t => {
  const { document, window, api } = setup(t, '<form id="service-dialog-form"><label>Service<input name="service_type" value="Custom inspection" required /></label></form>');
  const field = document.querySelector('input'), select = document.querySelector('select');
  assert.equal(field.hidden, false); assert.equal(field.value, 'Custom inspection');
  let changes = 0;
  field.addEventListener('change', () => changes++);
  const choose = value => {
    [...select.options].find(option => option.value === value).selected = true;
    select.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal(select.value, value);
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  choose('Oil change'); assert.equal(field.value, 'Oil change'); assert.equal(field.hidden, true);
  choose('__custom'); assert.equal(field.hidden, false); assert.equal(field.value, '');
  assert.equal(changes, 2);
  field.value = 'Engine'; field.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(field.hidden, false);
  assert.equal(select.value, '__custom');
  field.value = 'Engine overhaul'; field.dispatchEvent(new window.Event('input', { bubbles: true }));
  api.sync(); assert.equal(field.value, 'Engine overhaul');
  fillForm(field.form, { service_type: 'Inspection' });
  assert.equal(select.value, 'Inspection'); assert.equal(field.hidden, true);
  choose('__custom');
  field.form.reset(); await tick();
  assert.equal(select.value, ''); assert.equal(field.hidden, true);
  choose('Brake service');
  assert.equal(field.value, 'Brake service');
  assert.equal(field.hidden, true);
});
