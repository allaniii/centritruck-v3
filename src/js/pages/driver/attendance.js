import { startPage } from '../../app.js';
import { $, badge } from '../../components/ui.js';
import { dataTable } from '../../components/table.js';
import { driverState, attendanceControls } from '../../services/driver.js';
import { liveUpdates } from '../../services/realtime.js';
import { date, time, hours } from '../../utils/format.js';
if (await startPage()) {
  let state;
  const render = attendanceControls(() => state, refresh);
  const table = dataTable($('#attendance-table'), {
    table: 'attendance_overview',
    options: () => ({ order: 'time_in' }),
    columns: [
      { label: 'Date', render: (r) => date(r.local_date) },
      { label: 'Time In', render: (r) => time(r.time_in) },
      { label: 'Time Out', render: (r) => time(r.time_out) },
      { label: 'Duration', render: (r) => hours(r.hours) },
      { label: 'Status', render: (r) => badge(r.status) },
    ],
  });
  async function refresh() {
    state = await driverState();
    render(state);
    await table.load();
  }
  await liveUpdates(['attendance'], refresh);
}
