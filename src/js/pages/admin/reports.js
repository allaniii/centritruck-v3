import { startPage } from '../../app.js';
import { $, details, setText, toast, el } from '../../components/ui.js';
import { renderTable, dataTable } from '../../components/table.js';
import { chart } from '../../components/charts.js';
import { rpc, exportSnapshot } from '../../services/api.js';
import {
  date,
  dateTime,
  localDay,
  hours,
  money,
  percent,
  downloadCSV,
  errorMessage,
} from '../../utils/format.js';
if (await startPage()) {
  $('.page-header').after(el('p', 'muted', 'Trip outcomes and the monthly chart use scheduled departure dates. “Completed in period” uses actual completion time. Attendance counts completed-session hours within the selected Manila dates; open sessions are excluded. Fleet availability is a current snapshot.'));
  const appliedRange = el('p', 'callout', 'No report has loaded yet.'); appliedRange.setAttribute('role', 'status');
  $('.page-header').after(appliedRange);
  const recordsRange = el('p', 'muted'); $('#report-records').before(recordsRange);
  const filters = $('#filters');
  const now = localDay();
  filters.elements.to.value = now;
  filters.elements.from.value = now.slice(0, 8) + '01';
  let summary = null;
  let recordConfig = null;
  const range = () => ({ p_from: filters.elements.from.value, p_to: filters.elements.to.value });
  async function refresh() {
    summary = await rpc('report_summary', range());
    appliedRange.textContent = `Loaded summaries: ${summary.period_from} through ${summary.period_to} (Manila). Fleet snapshot: ${dateTime(summary.fleet_snapshot_at)}. These dates remain in force if a later refresh fails.`;
    setText('#utilization', percent(summary.fleet - summary.available, summary.fleet));
    setText('#on-time', percent(summary.on_time, summary.delivered));
    setText('#attendance-hours', hours(summary.attendance_hours));
    details($('#dispatch-summary'), [
      ['Trips scheduled in period', String(summary.dispatches)],
      ['Completion rate · scheduled cohort', percent(summary.delivered, summary.dispatches - summary.cancelled)],
      ['Average duration · scheduled cohort', hours(summary.avg_trip_hours)],
      ['Delivered · scheduled cohort', String(summary.delivered)],
      ['Deliveries completed in period', String(summary.completed_in_period)],
      ['Cancellations recorded in period', String(summary.cancelled_in_period)],
    ]);
    details($('#maintenance-summary'), [
      ['Completed Services', String(summary.repairs)],
      ['Maintenance Cost', money(summary.maintenance_cost)],
      ['Average Cost', summary.repairs ? money(summary.maintenance_cost / summary.repairs) : '—'],
      ['Available Trucks', String(summary.available)],
    ]);
    renderTable(
      $('#repairs-table'),
      [
        { label: 'Truck', key: 'code' },
        { label: 'Plate', key: 'plate' },
        { label: 'Repairs', key: 'repairs' },
      ],
      summary.repairs_by_truck,
    );
    chart(
      $('#categories-chart'),
      summary.categories.map((r) => r.category),
      [{ label: 'Reports', data: summary.categories.map((r) => r.count) }],
      'bar',
    );
    setText(
      '#category-summary',
      summary.categories.map((r) => `${r.category}: ${r.count}`).join(' · ') ||
        'No reports in this range.',
    );
    chart(
      $('#deliveries-chart'),
      summary.monthly.map((r) => date(r.month)),
      [
        { label: 'Delivered', color: '#a3e635', data: summary.monthly.map((r) => r.delivered) },
        { label: 'Cancelled', color: '#f87171', data: summary.monthly.map((r) => r.cancelled) },
      ],
      'bar',
    );
    chart(
      $('#costs-chart'),
      summary.costs.map((r) => date(r.month)),
      [{ label: 'PHP', data: summary.costs.map((r) => r.cost) }],
    );
    await loadRecords();
  }
  function selectedConfig() {
    const type = $('#report-type').value;
    const { p_from, p_to } = range();
    const end = new Date(new Date(`${p_to}T00:00:00+08:00`).getTime() + 86400000).toISOString();
    const dates = (column) => [
      ['gte', column, `${p_from}T00:00:00+08:00`],
      ['lt', column, end],
    ];
    if (type === 'Truck availability')
      return {
        table: 'truck_overview',
        options: { filters: [['is', 'archived_at', null]] },
        columns: [
          { label: 'Truck', key: 'code' },
          { label: 'Plate', key: 'plate' },
          { label: 'Status', key: 'status' },
          { label: 'Maintenance', key: 'maintenance_status' },
        ],
      };
    if (type === 'Attendance')
      return {
        table: 'attendance_in_period',
        options: {
          order: 'time_in',
          rpcParams: { p_from, p_to },
        },
        columns: [
          { label: 'Driver', key: 'driver_name' },
          { label: 'Date', key: 'local_date' },
          { label: 'Time In', key: 'time_in' },
          { label: 'Time Out', key: 'time_out' },
          { label: 'Completed hours within period', key: 'hours' },
        ],
      };
    if (type === 'Maintenance')
      return {
        table: 'service_overview',
        options: { filters: dates('completed_at') },
        columns: [
          { label: 'Service', key: 'code' },
          { label: 'Truck', key: 'truck_code' },
          { label: 'Type', key: 'service_type' },
          { label: 'Completed', key: 'completed_at' },
          { label: 'Cost (PHP)', key: 'cost' },
          { label: 'Status', key: 'status' },
        ],
      };
    return {
      table: 'dispatch_overview',
      options: {
        order: 'starts_at',
        filters: [
          ...dates(type === 'Deliveries' ? 'completed_at' : 'starts_at'),
          ...(type === 'Deliveries' ? [['eq', 'status', 'Delivered']] : []),
        ],
      },
      columns: [
        { label: 'Dispatch', key: 'code' },
        { label: 'Driver', key: 'driver_name' },
        { label: 'Plate', key: 'plate' },
        { label: 'Pickup', key: 'pickup' },
        { label: 'Destination', key: 'destination' },
        { label: 'Departure', key: 'starts_at' },
        { label: 'Completion recorded', key: 'completed_at' },
        { label: 'Status', key: 'status' },
      ],
    };
  }
  async function loadRecords() {
    recordConfig = selectedConfig();
    const table = dataTable($('#report-records'), {
      table: recordConfig.table,
      columns: recordConfig.columns,
      options: () => recordConfig.options,
    });
    await table.load();
    recordsRange.textContent = $('#report-type').value === 'Truck availability' ? 'Records: current fleet snapshot.' : `Records: ${$('#report-type').value} · ${filters.elements.from.value} through ${filters.elements.to.value} (Manila).`;
  }
  async function run(button, work) {
    button.disabled = true;
    try {
      await work();
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      button.disabled = false;
    }
  }
  filters.onsubmit = (e) => {
    e.preventDefault();
    run(filters.querySelector('[type=submit]'), refresh);
  };
  $('#report-type').value = 'Dispatches';
  $('#report-type').onchange = (e) => run(e.target, loadRecords);
  $('#export').onclick = () => {
    if (!summary) return;
    const rows = Object.entries(summary)
      .filter(([, v]) => !Array.isArray(v))
      .map(([metric, value]) => ({ metric, value }));
    downloadCSV(
      'centritruck-summary.csv',
      [
        { label: 'Metric', key: 'metric' },
        { label: 'Value', key: 'value' },
      ],
      rows,
    );
  };
  $('#export-records').onclick = (e) =>
    run(e.target, async () => {
      const { rows } = await exportSnapshot(recordConfig.table, recordConfig.options);
      downloadCSV('centritruck-records.csv', recordConfig.columns, rows);
    });
  $('#print').onclick = () => window.print();
  await run(filters.querySelector('[type=submit]'), refresh);
}
