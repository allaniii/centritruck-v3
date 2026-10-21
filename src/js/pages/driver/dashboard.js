import { startPage } from '../../app.js';
import { $, details, setText, badge } from '../../components/ui.js';
import { renderTable } from '../../components/table.js';
import { chart } from '../../components/charts.js';
import {
  driverState,
  renderTruck,
  renderDelivery,
  renderCoding,
  attendanceControls,
} from '../../services/driver.js';
import { rpc, list } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { date, time } from '../../utils/format.js';
const context = await startPage();
if (context) {
  let state;
  const renderAttendance = attendanceControls(() => state, refresh);
  setText('h1', `Welcome, ${context.profile.full_name}`);
  async function refresh() {
    const [next, summary, attendance] = await Promise.all([
      driverState(),
      rpc('dashboard_summary'),
      list('attendance_overview', { order: 'time_in', pageSize: 3 }),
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
    renderTruck($('#assigned-truck'), state.truck);
    renderDelivery($('#current-delivery'), state.delivery);
    renderAttendance(state);
    await renderCoding(state.truck, context.company, state.delivery);
    chart(
      $('#weekly-chart'),
      summary.weekly.map((r) => date(r.day)),
      [{ label: 'Your Trips', data: summary.weekly.map((r) => r.trips) }],
    );
    setText(
      '#weekly-summary',
      `${summary.weekly.reduce((n, r) => n + Number(r.trips), 0)} trips scheduled over the last seven Manila calendar days.`,
    );
    renderTable(
      $('#recent-attendance'),
      [
        { label: 'Date', render: (r) => date(r.local_date) },
        { label: 'Time In', render: (r) => time(r.time_in) },
        { label: 'Time Out', render: (r) => time(r.time_out) },
        { label: 'Status', render: (r) => badge(r.status) },
      ],
      attendance.rows,
    );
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
