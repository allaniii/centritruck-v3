import { list, rpc, command, exportRows, one } from './api.js';
import { requireClient } from '../lib/supabase-client.js';
import { $, details, badge, empty, setText, confirmAction, toast } from '../components/ui.js';
import { dateTime, errorMessage, hours } from '../utils/format.js';
import { selectDriverDeliveries } from '../utils/delivery.js';
import { renderDeliveryProgress } from '../components/delivery-progress.js';
export async function driverState() {
  const { data: { user } } = await requireClient().auth.getUser();
  if (!user) throw new Error('Sign in again to load your deliveries.');
  const [assignments, deliveries, shifts, driver] = await Promise.all([
    list('truck_overview', { filters: [['is', 'archived_at', null], ['eq', 'driver_id', user.id]], pageSize: 1 }),
    exportRows('dispatch_overview', {
      filters: [['in', 'status', ['Scheduled', 'On the Way', 'Not Yet Delivered']]],
      order: 'starts_at',
      ascending: true,
    }),
    list('attendance_overview', {
      filters: [['is', 'time_out', null]],
      order: 'time_in',
      pageSize: 1,
    }),
    one('drivers', 'id', user.id),
  ]);
  const truck = assignments.rows.find((t) => t.driver_id === user?.id);
  return { truck, driver, ...selectDriverDeliveries(deliveries), shift: shifts.rows[0] };
}
export function renderTruck(target, truck, extraFields = []) {
  if (!target) return;
  if (!truck) {
    empty(target, 'No truck assigned', 'Contact your administrator for an assignment.');
    return;
  }
  details(target, [
    ['Assigned Vehicle', `${truck.make} ${truck.model}`],
    ['Truck ID', truck.code],
    ['Plate Number', truck.plate],
    ['Status', badge(truck.status)],
    ...extraFields,
  ]);
}
export function renderDelivery(target, delivery, { compact = false } = {}) {
  if (!target) return;
  renderDeliveryProgress(target.parentElement?.querySelector('[data-delivery-progress]'), delivery);
  if (!delivery) {
    empty(target, 'No current delivery', 'Your next assigned dispatch will appear here.', 'clock');
    return;
  }
  if (compact) {
    details(target, [
      ['Dispatch', delivery.code],
      ['Planned departure', dateTime(delivery.starts_at)],
      ['Pickup', delivery.pickup],
      ['Destination', delivery.destination],
    ]);
    target.prepend(badge(delivery.status));
    return;
  }
  details(target, [
    ['Dispatch ID', delivery.code],
    ['Assigned Truck', `${delivery.truck_code} · ${delivery.plate}`],
    ['Schedule', dateTime(delivery.starts_at)],
    ['Pickup Location', delivery.pickup],
    ['Delivery Location', delivery.destination],
    ['Client / Delivery', delivery.client],
    ['Current Status', badge(delivery.status)],
    ['Last Updated', dateTime(delivery.updated_at)],
  ]);
}
export async function renderCoding(truck, company, delivery, { includeTruckDetails = false, isCurrent = () => true } = {}) {
  const target = $('#coding-details');
  if (!target) return;
  setText('#coding-context', '');
  if (includeTruckDetails) renderTruck(target, truck);
  if (!truck) {
    if (!includeTruckDetails) empty(target, 'No assigned truck', 'Coding status will appear after assignment.');
    return;
  }
  if (delivery && ['Delivered', 'Cancelled'].includes(delivery.status)) {
    details(target, [['Trip truck', truck.code], ['Plate', truck.plate], ['Coding', 'Historical trip']]);
    setText('#coding-context', 'This trip is closed. Check My Truck for current vehicle readiness and coding.');
    return;
  }
  const area = delivery?.area || company.default_area;
  const now = new Date().toISOString();
  const result = await rpc('truck_eligibility', {
    p_truck: truck.id,
    p_area: area,
    p_start: now,
    p_end: new Date(Date.now() + 60000).toISOString(),
  });
  if (!isCurrent()) return;
  const codingFields = [['Coding Now', badge(result.coding)]];
  if (includeTruckDetails) renderTruck(target, truck, codingFields);
  else details(target, [
    ['Truck ID', truck.code],
    ['Plate Number', truck.plate],
    ...codingFields,
  ]);
  setText(
    '#coding-context',
    `Evaluated ${dateTime(now)} · ${area || 'No area configured'} · Asia/Manila. `,
  );
}
export function attendanceControls(getState, refresh) {
  const buttons = [$('#time-in'), $('#time-out')];
  let busy = false;
  buttons.forEach((btn, i) => {
    if (!btn) return;
    btn.onclick = async () => {
      if (busy) return;
      const mode = i ? 'out' : 'in';
      if (
        !(await confirmAction(
          i ? 'Time out?' : 'Time in?',
          i
            ? 'Close your current shift using the server time.'
            : 'Start your shift using the server time.',
        ))
      )
        return;
      busy = true;
      buttons.forEach((b) => {
        if (b) b.disabled = true;
      });
      // Keep a request key across a recoverable retry, but generate a new one after success.
      btn.dataset.requestId ||= crypto.randomUUID();
      try {
        await command('attendance', { mode }, btn.dataset.requestId);
        delete btn.dataset.requestId;
        toast(i ? 'Time out recorded' : 'Time in recorded');
        await refresh();
      } catch (error) {
        toast(errorMessage(error), true);
      } finally {
        busy = false;
        render(getState());
      }
    };
  });
  function render(state) {
    if (!state) return;
    const shift = state.shift;
    if (buttons[0]) buttons[0].disabled = busy || Boolean(shift);
    if (buttons[1]) buttons[1].disabled = busy || !shift;
    const active = $('#active-shift');
    if (active) {
      active.hidden = !shift;
      active.textContent = shift
        ? `Active shift · started ${dateTime(shift.time_in)} · ${hours(shift.hours)} as of last server refresh`
        : '';
    }
  }
  return render;
}
