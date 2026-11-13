import { el, details, button, badge } from './ui.js';
import { dateTime } from '../utils/format.js';
import { deliveryStatus } from '../utils/delivery.js';

export function renderDeliveryProgress(target, delivery) {
  if (!target) return;
  target.replaceChildren();
  target.hidden = !delivery;
  if (!delivery) return;
  const status = deliveryStatus(delivery.status);
  const index = ['Scheduled', 'On Route', 'Delivered'].indexOf(status);
  const list = el('ol', 'delivery-milestones');
  list.dataset.status = status;
  list.setAttribute('aria-label', `Delivery progress: ${status}`);
  [['Scheduled', delivery.created_at], ['On Route', delivery.departed_at], ['Delivered', delivery.status === 'Delivered' ? delivery.completed_at : null]].forEach(([label, timestamp], step) => {
    const item = el('li', step <= index ? 'done' : '');
    if (step === index) item.setAttribute('aria-current', 'step');
    const marker = el('span', 'milestone-marker', step <= index ? '✓' : String(step + 1));
    marker.setAttribute('aria-hidden', 'true');
    item.append(marker, el('strong', '', label), el('small', '', timestamp ? `${step === 0 ? 'Created · ' : ''}${dateTime(timestamp)}` : 'Awaiting confirmation'));
    list.append(item);
  });
  target.append(list);
  if (status === 'Cancelled') target.append(el('p', 'muted', 'Cancelled by the administrator. The delivery history is preserved.'));
  if (delivery.status === 'Not Yet Delivered') target.append(el('p', 'muted', 'A delivery exception was recorded. This trip remains On Route until completed or cancelled.'));
}

export function renderUpcomingTrips(target, rows, onView) {
  if (!target) return;
  target.replaceChildren();
  if (!rows.length) { target.append(el('p', 'muted', 'No additional scheduled trips.')); return; }
  rows.forEach(row => {
    const panel = el('details', 'upcoming-trip');
    const summary = el('summary');
    summary.append(el('strong', '', row.code), el('span', '', `${row.pickup} → ${row.destination}`), el('small', '', dateTime(row.starts_at)), badge('Scheduled'));
    const fields = el('div', 'details');
    details(fields, [['Pickup', row.pickup], ['Destination', row.destination], ['Truck', `${row.truck_code} · ${row.plate}`], ['Planned end', dateTime(row.ends_at)]]);
    panel.append(summary, fields);
    if (onView) panel.append(button('Select this schedule', () => onView(row)));
    target.append(panel);
  });
}

export function renderDeliverySchedules(target, rows, selected) {
  const options = rows.map(row => {
    const option = el('option', '', `${row.code} · ${dateTime(row.starts_at)} · ${row.pickup} → ${row.destination} · ${deliveryStatus(row.status)}`);
    option.value = row.id;
    return option;
  });
  if (!options.length) {
    const option = el('option', '', 'No assigned schedules');
    option.value = '';
    options.push(option);
  }
  target.replaceChildren(...options);
  (options.find(option => option.value === selected) || options[0]).selected = true;
  target.disabled = !rows.length;
}
