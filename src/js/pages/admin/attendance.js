import { startPage } from '../../app.js';
import { $, badge, options, setText, toast, button, el } from '../../components/ui.js';
import { correctAttendance } from '../../components/attendance-correction.js';
import { showRecordAudit } from '../../components/record-audit.js';
import { dataTable, filterEvents } from '../../components/table.js';
import { one, exportRows, exportSnapshot, rpc } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { date, time, hours, downloadCSV, errorMessage } from '../../utils/format.js';
if (await startPage()) {
  const filters = $('#filters');
  const columns = [
    { label: 'Driver Name', key: 'driver_name' },
    { label: 'Date', sortKey: 'local_date', render: (r) => date(r.local_date) },
    { label: 'Time In', sortKey: 'time_in', render: (r) => time(r.time_in) },
    { label: 'Time Out', sortKey: 'time_out', render: (r) => time(r.time_out) },
    { label: 'Shift Duration', sortKey: 'hours', render: (r) => hours(r.hours) },
    { label: 'Status', sortKey: 'status', render: (r) => badge(r.status) },
    { label: 'Actions', render: row => { const actions = el('div', 'actions'); actions.append(button('Correct times', () => correctAttendance(row, refresh)), button('History', () => showRecordAudit(row.id))); return actions; } },
  ];
  const opts = () => ({
    order: 'time_in',
    filters: [
      ...(filters.elements.date.value ? [['eq', 'local_date', filters.elements.date.value]] : []),
      ...(filters.elements.driver_id.value
        ? [['eq', 'driver_id', filters.elements.driver_id.value]]
        : []),
    ],
  });
  const table = dataTable($('#attendance-table'), {
    table: 'attendance_overview',
    columns,
    options: opts,
    onRows: (rows, count) => {
      setText('#total-records', count);
      setText('#showing', rows.length);
    },
  });
  const drivers = await exportRows('driver_overview', {
    order: 'full_name',
    ascending: true,
  });
  options(filters.elements.driver_id, drivers, 'full_name', 'All drivers');
  filterEvents(filters, () => refresh(true));
  $('#export').onclick = async (e) => {
    e.target.disabled = true;
    try {
      const { rows } = await exportSnapshot('attendance_overview', opts());
      downloadCSV(
        'centritruck-attendance.csv',
        [
          { label: 'Driver', key: 'driver_name' },
          { label: 'Date', key: 'local_date' },
          { label: 'Time In', key: 'time_in' },
          { label: 'Time Out', key: 'time_out' },
          { label: 'Hours', key: 'hours' },
          { label: 'Status', key: 'status' },
        ],
        rows,
      );
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      e.target.disabled = false;
    }
  };
  async function refresh(reset = false) {
    const [, totals] = await Promise.all([
      table.load(reset),
      rpc('attendance_summary', {
        p_day: filters.elements.date.value || null,
        p_driver: filters.elements.driver_id.value || null,
      }),
    ]);
    setText('#drivers-tracked', totals.drivers);
  }
  await liveUpdates(['attendance'], () => refresh());
  const correctionId = new URLSearchParams(location.search).get('correct');
  if (correctionId) { const record = await one('attendance_overview', 'id', correctionId); if (record) correctAttendance(record, refresh); }
}
