import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { readFileSync } from 'node:fs';
import { selectDriverDeliveries, configureDeliveryForm, deliveryActions } from '../src/js/utils/delivery.js';
import { weeklyCodingRules } from '../src/js/utils/coding-schedule.js';
import { renderDeliveryProgress, renderUpcomingTrips, renderDeliverySchedules } from '../src/js/components/delivery-progress.js';
import { renderTruckBookings } from '../src/js/components/dispatch-bookings.js';
import { reportPriority, renderFleetAttention } from '../src/js/components/maintenance-workflow.js';

function dom(markup = '<div id="target"></div>') {
  const { document, window } = parseHTML(`<html><body>${markup}</body></html>`);
  Object.assign(globalThis, { document, window, Node: window.Node });
  return document;
}
const rows = [
  { id: 'next', code: 'DSP-2', status: 'Scheduled', starts_at: '2026-11-06T10:00:00+08:00', pickup: 'A', destination: 'B' },
  { id: 'later', code: 'DSP-3', status: 'Scheduled', starts_at: '2026-11-07T10:00:00+08:00', pickup: '<img onerror=alert(1)>', destination: 'C' },
  { id: 'active', code: 'DSP-1', status: 'On the Way', starts_at: '2026-11-06T11:00:00+08:00', departed_at: '2026-11-06T11:00:00+08:00' },
];

test('Ongoing trips take precedence over earlier scheduled records and queued trips cannot update the current dispatch', () => {
  const state = selectDriverDeliveries(rows);
  assert.equal(state.delivery.id, 'active');
  assert.deepEqual(state.upcoming.map(row => row.id), ['next', 'later']);
  assert.equal(selectDriverDeliveries(rows.slice(0, 2)).delivery.id, 'next');
  const document = dom(readFileSync('driver/delivery-status.html', 'utf8'));
  const form = document.querySelector('#delivery-form');
  form.elements = [...form.querySelectorAll('input,button')];
  const radios = [...form.querySelectorAll('[name="status"]')];
  configureDeliveryForm(form, undefined, undefined);
  assert.ok(radios.every(radio => radio.disabled));
  configureDeliveryForm(form, rows[0], 'active', new Date('2026-11-06T12:00:00+08:00'));
  assert.ok(radios.every(radio => radio.disabled));
  configureDeliveryForm(form, rows[2], 'active');
  assert.deepEqual(radios.map(radio => radio.disabled), [true, false]);
  configureDeliveryForm(form, rows[1], 'later', new Date('2026-11-06T12:00:00+08:00'));
  assert.ok(radios.every(radio => radio.disabled));
});

test('Drivers can choose a due schedule without starting missed or future trips or a second ongoing trip', () => {
  const now = new Date('2026-11-06T13:00:00+08:00');
  const choices = [
    { ...rows[0], id: 'missed', starts_at: '2026-11-06T08:00:00+08:00', ends_at: '2026-11-06T10:00:00+08:00' },
    { ...rows[0], id: 'chosen', starts_at: '2026-11-06T12:00:00+08:00', ends_at: '2026-11-06T14:00:00+08:00' },
    { ...rows[1], id: 'future', starts_at: '2026-11-06T15:00:00+08:00', ends_at: '2026-11-06T17:00:00+08:00' },
  ];
  assert.equal(selectDriverDeliveries(choices, now).delivery.id, 'chosen');
  assert.equal(deliveryActions(choices[1], undefined, now).canStart, true);
  assert.match(deliveryActions(choices[0], undefined, now).reason, /window has ended/);
  assert.equal(deliveryActions(choices[2], undefined, now).canStart, false);
  assert.equal(deliveryActions(choices[1], 'another-running-trip', now).canStart, false);
  const document = dom('<select id="choices"></select>');
  const select = document.querySelector('select');
  renderDeliverySchedules(select, choices, 'chosen');
  assert.equal(select.value, 'chosen');
  assert.equal(select.querySelectorAll('option').length, 3);
  assert.equal(select.querySelector('img'), null);
});

test('Existing bookings show real interval overlaps and distinguish missed reservations', () => {
  const document = dom();
  const target = document.querySelector('#target');
  const truck = { id: 'truck', code: 'TRK-1' };
  renderTruckBookings(target, truck, [
    { id: 'old', truck_id: 'truck', code: 'OLD', status: 'Scheduled', starts_at: '2026-11-06T08:00:00+08:00', ends_at: '2026-11-06T10:00:00+08:00' },
    { id: 'other', truck_id: 'truck', code: 'FUTURE', status: 'Scheduled', starts_at: '2026-11-06T14:00:00+08:00', ends_at: '2026-11-06T16:00:00+08:00' },
  ], '2026-11-06T13:00:00+08:00', '2026-11-06T15:00:00+08:00', null, new Date('2026-11-06T12:00:00+08:00'));
  assert.equal(target.querySelectorAll('.booking-overlap').length, 1);
  assert.match(target.querySelector('.booking-overlap').textContent, /FUTURE/);
  assert.match(target.textContent, /Past scheduled window/);
});

test('Milestones use recorded timestamps, preserve cancellation, and queue details are safe to tap', () => {
  const document = dom();
  const target = document.querySelector('#target');
  renderDeliveryProgress(target, rows[2]);
  assert.equal(target.querySelectorAll('.done').length, 2);
  assert.equal(target.querySelector('[aria-current="step"] strong').textContent, 'On Route');
  renderDeliveryProgress(target, { ...rows[2], status: 'Delivered', completed_at: '2026-11-06T12:00:00+08:00' });
  assert.equal(target.querySelectorAll('.done').length, 3);
  renderDeliveryProgress(target, { ...rows[2], status: 'Cancelled' });
  assert.equal(target.querySelectorAll('.done').length, 0);
  assert.match(target.textContent, /Cancelled by the administrator/);
  renderDeliveryProgress(target, null);
  assert.equal(target.hidden, true);
  let selected;
  renderUpcomingTrips(target, rows.slice(0, 2), row => { selected = row.id; });
  assert.equal(target.querySelectorAll('details').length, 2);
  assert.equal(target.querySelector('img'), null);
  target.querySelector('button').click();
  assert.equal(selected, 'next');
});

test('Weekly setup produces both time windows, supports weekends and rejects incomplete schedules', () => {
  const data = { digits_1: '1,2,2', digits_6: '7', start_time: '07:00', end_time: '10:00', second_start: '17:00', second_end: '20:00' };
  const rules = weeklyCodingRules(data);
  assert.equal(rules.length, 4);
  assert.deepEqual(rules[0], { weekday: 1, digits: '12', start_time: '07:00', end_time: '10:00' });
  assert.equal(rules[3].weekday, 6);
  assert.throws(() => weeklyCodingRules({ ...data, second_end: '' }), /both times/);
  assert.throws(() => weeklyCodingRules({ ...data, digits_1: 'Z' }), /digits only/);
  assert.throws(() => weeklyCodingRules({ ...data, end_time: '07:00' }), /different start/);
  assert.throws(() => weeklyCodingRules({ start_time: '07:00', end_time: '10:00' }), /at least one/);
});

test('Unreviewed suggestions stay distinct from final priorities and fleet attention includes every affected truck', () => {
  const document = dom();
  assert.match(reportPriority({ priority: 'High', suggested_priority: 'High' }).textContent, /Needs review.*Suggested: High/);
  assert.equal(reportPriority({ priority: 'Urgent', priority_reviewed_at: '2026-11-06' }).textContent, 'Urgent');
  const trucks = [{ id: 'one', code: 'TRK-1', plate: 'A1', status: 'Out of Service', base_status: 'Out of Service' }, { id: 'two', code: 'TRK-2', plate: 'A2', status: 'Available', base_status: 'Available' }];
  const reports = [{ truck_id: 'two', code: 'MR-1', category: 'Engine', description: 'Evidence required', priority: 'High' }];
  renderFleetAttention(document.querySelector('#target'), trucks, reports, [{ truck_id: 'one', status: 'Scheduled' }], () => {});
  assert.equal(document.querySelectorAll('.fleet-attention-item').length, 2);
  assert.equal(document.querySelector('a').getAttribute('href'), 'dispatch.html?truck=one');
  assert.match(document.body.textContent, /Mark unavailable/);
  assert.match(document.body.textContent, /Return to service/);
});
