import { el, badge } from './ui.js';
import { dateTime } from '../utils/format.js';

export function renderTruckBookings(target, truck, rows, start, end, exclude, now = new Date()) {
  target.replaceChildren();
  if (!truck) { target.append(el('p', 'muted', 'Select a truck to see its other schedules.')); return; }
  const bookings = rows.filter(row => row.truck_id === truck.id && row.id !== exclude && !['Delivered', 'Cancelled'].includes(row.status));
  target.append(el('strong', '', `${truck.code} · Existing schedules`), el('p', 'muted', 'You can schedule this truck again outside these time windows. Check the Planned End of the new trip.'));
  if (!bookings.length) { target.append(el('p', 'muted', 'No other open schedules for this truck.')); return; }
  const list = el('ul', 'truck-booking-list');
  const from = Date.parse(start), to = Date.parse(end);
  bookings.forEach(row => {
    const running = ['On the Way', 'Not Yet Delivered'].includes(row.status);
    const rowEnd = running ? Math.max(Date.parse(row.ends_at), now.getTime() + 60000) : Date.parse(row.ends_at);
    const overlap = Date.parse(row.starts_at) < to && rowEnd > from;
    const item = el('li', overlap ? 'booking-overlap' : '');
    item.append(el('strong', '', row.code), badge(row.status), el('span', '', `${dateTime(row.starts_at)} → ${dateTime(row.ends_at)}`));
    if (overlap) item.append(el('small', '', 'Overlaps your selected trip'));
    else if (!running && Date.parse(row.ends_at) <= now.getTime()) item.append(el('small', '', 'Past scheduled window · does not block a later booking'));
    list.append(item);
  });
  target.append(list);
}
