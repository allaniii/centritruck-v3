import { startPage } from '../../app.js';
import { $, el, badge, details, setText, empty } from '../../components/ui.js';
import { renderTable } from '../../components/table.js';
import { chart } from '../../components/charts.js';
import { list, rpc } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { dateTime, time, date } from '../../utils/format.js';
const context = await startPage();
if (context)
  await liveUpdates(
    [
      'trucks',
      'driver_truck_assignments',
      'dispatches',
      'attendance',
      'maintenance_reports',
      'maintenance_schedules',
      'coding_rules',
    ],
    async () => {
      const [summary, trucks, dispatch, alerts, attendance, reports] = await Promise.all([
        rpc('dashboard_summary'),
        list('truck_overview', { pageSize: 1, filters: [['is', 'archived_at', null]] }),
        list('dispatch_overview', { pageSize: 6, order: 'updated_at' }),
        list('truck_overview', {
          pageSize: 6,
          filters: [
            ['is', 'archived_at', null],
            ['in', 'maintenance_status', ['Due Soon', 'Overdue']],
          ],
        }),
        list('attendance_overview', {
          pageSize: 8,
          order: 'time_in',
          filters: [
            [
              'eq',
              'local_date',
              new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date()),
            ],
          ],
        }),
        list('report_overview', { pageSize: 8, filters: [['neq', 'status', 'Resolved']] }),
      ]);
      setText('#total-trucks', summary.total_trucks);
      setText('#active-dispatches', summary.active_dispatches);
      setText('#maintenance-alerts', summary.maintenance_alerts);
      const truck = trucks.rows[0];
      if (truck)
        details($('#truck-info'), [
          ['Truck ID', truck.code],
          ['Plate Number', truck.plate],
          ['Truck Status', badge(truck.status)],
        ]);
      else empty($('#truck-info'), 'No trucks yet', 'Add your first truck in Truck Management.');
      chart(
        $('#weekly-chart'),
        summary.weekly.map((r) => date(r.day)),
        [{ label: 'Trips', data: summary.weekly.map((r) => r.trips) }],
      );
      setText(
        '#weekly-summary',
        `${summary.weekly.reduce((n, r) => n + Number(r.trips), 0)} non-cancelled dispatches scheduled in the last seven days.`,
      );
      const dispatchColumns = [
        { label: 'Delivery ID', key: 'code' },
        { label: 'Route', render: (r) => `${r.pickup} → ${r.destination}` },
        { label: 'Status', render: (r) => badge(r.status) },
      ];
      renderTable($('#recent-dispatch'), dispatchColumns, dispatch.rows.slice(0, 3));
      renderTable(
        $('#maintenance-alert-list'),
        [
          { label: 'Truck', key: 'code' },
          { label: 'Maintenance', render: (r) => badge(r.maintenance_status) },
          { label: 'Due', render: (r) => date(r.next_maintenance) },
        ],
        alerts.rows,
      );
      renderTable(
        $('#attendance-monitor'),
        [
          { label: 'Driver Name', key: 'driver_name' },
          { label: 'Date', render: (r) => date(r.local_date) },
          { label: 'Time In', render: (r) => time(r.time_in) },
          { label: 'Time Out', render: (r) => time(r.time_out) },
          { label: 'Status', render: (r) => badge(r.status) },
        ],
        attendance.rows,
      );
      renderTable(
        $('#delivery-monitor'),
        [
          { label: 'Driver', key: 'driver_name' },
          { label: 'Assigned Truck', key: 'truck_code' },
          { label: 'Route', render: (r) => `${r.pickup} → ${r.destination}` },
          { label: 'Delivery Status', render: (r) => badge(r.status) },
          { label: 'Last Updated', render: (r) => dateTime(r.updated_at) },
        ],
        dispatch.rows,
      );
      renderTable(
        $('#maintenance-queue'),
        [
          { label: 'Report ID', key: 'code' },
          { label: 'Driver', key: 'driver_name' },
          { label: 'Truck', key: 'truck_code' },
          { label: 'Issue', key: 'category' },
          { label: 'Priority', render: (r) => badge(r.priority) },
          { label: 'Status', render: (r) => badge(r.status) },
        ],
        reports.rows,
      );
    },
  );
