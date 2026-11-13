import { startPage } from '../../app.js';
import { $, el, details, badge } from '../../components/ui.js';
import { operationsChart } from '../../components/operations-chart.js';
import { drivingActivity } from '../../components/driving-activity.js';
import { renderUpcomingTrips } from '../../components/delivery-progress.js';
import {
  driverState,
  renderDelivery,
  renderCoding,
  attendanceControls,
} from '../../services/driver.js';
import { rpc, list } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { date, time } from '../../utils/format.js';
const context = await startPage();
if (context) {
  const operations = operationsChart({ canvas: $('#weekly-chart'), summary: $('#weekly-summary') });
  const activity = drivingActivity($('#activity-heatmap'));
  let state;
  const renderAttendance = attendanceControls(() => state, refresh);
  async function refresh() {
    const [next, summary, attendance] = await Promise.all([
      driverState(),
      rpc('dashboard_summary'),
      list('attendance_overview', { order: 'time_in', pageSize: 1 }),
    ]);
    state = next;
    details($('#driver-info'), [
      ['Driver Name', context.profile.full_name],
      ['Assigned Truck', state.truck ? `${state.truck.code} · ${state.truck.plate}` : 'Unassigned'],
      [
        'Current Route',
        state.delivery
          ? `${state.delivery.pickup} → ${state.delivery.destination}`
          : 'No current route',
      ],
    ]);
    renderDelivery($('#current-delivery'), state.delivery, { compact: true });
    renderUpcomingTrips($('#upcoming-trips'), state.upcoming);
    renderAttendance(state);
    await renderCoding(state.truck, context.company, state.delivery, { includeTruckDetails: true });
    const latest = attendance.rows[0];
    const recent = $('#recent-attendance');
    if (latest) {
      const heading = el('div', 'attendance-latest');
      heading.append(el('span', 'muted', `Latest · ${date(latest.local_date)}`), badge(latest.status));
      recent.replaceChildren(heading, el('p', 'attendance-times', `In ${time(latest.time_in)} · Out ${latest.time_out ? time(latest.time_out) : '—'}`));
    } else recent.replaceChildren(el('p', 'muted', 'No attendance recorded yet.'));
    await Promise.all([
      operations.refresh(summary.server_time),
      activity.refresh(summary.server_time),
    ]);
  }
  await liveUpdates(
    [
      'dispatches',
      'attendance',
      'trucks',
      'driver_truck_assignments',
      'maintenance_schedules',
      'coding_rules',
    ],
    refresh,
  );
}
