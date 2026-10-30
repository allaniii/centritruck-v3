import { startPage } from '../../app.js';
import { $, details, setText, badge } from '../../components/ui.js';
import { renderTable } from '../../components/table.js';
import { operationsChart } from '../../components/operations-chart.js';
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
  const operations = operationsChart({ canvas: $('#weekly-chart'), summary: $('#weekly-summary'), label: 'Your Trips' });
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
    await operations.refresh(summary.weekly, summary.server_time);
    renderTable(
      $('#recent-attendance'),
      [
        { label: 'Date', sortKey: 'local_date', render: (r) => date(r.local_date) },
        { label: 'Time In', sortKey: 'time_in', render: (r) => time(r.time_in) },
        { label: 'Time Out', sortKey: 'time_out', render: (r) => time(r.time_out) },
        { label: 'Status', sortKey: 'status', render: (r) => badge(r.status) },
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
