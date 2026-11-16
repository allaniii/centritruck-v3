import { startPage } from '../../app.js';
import { $, el, badge, details, setText, empty, icon } from '../../components/ui.js';
import { renderTable } from '../../components/table.js';
import { chart } from '../../components/charts.js';
import { operationsChart } from '../../components/operations-chart.js';
import { drivingActivity } from '../../components/driving-activity.js';
import { disclosure } from '../../components/disclosure.js';
import { list, rpc } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { dateTime, time, date } from '../../utils/format.js';
import { needsAttention } from '../../components/needs-attention.js';
const context = await startPage();
if (context) {
  const attention = needsAttention($('#needs-attention'));
  const operations = operationsChart({ canvas: $('#weekly-chart'), summary: $('#weekly-summary') });
  const activity = drivingActivity($('#activity-heatmap'), { driverSelect: $('#activity-driver') });
  const quick = el('div', 'quick-action-menu');
  const trigger = el('button', 'button primary', 'Quick Actions');
  trigger.type = 'button';
  trigger.prepend(icon('plus'));
  const menu = el('nav', 'profile-menu quick-actions');
  menu.id = 'quick-actions';
  menu.setAttribute('aria-label', 'Quick actions');
  const actions = [
    ['Add Truck', 'trucks.html?action=new', 'truck'],
    ['Add Driver', 'settings.html#drivers', 'user'],
    ['Record Attendance', 'attendance.html', 'attendance'],
    ['Create Dispatch', 'dispatch.html?action=new', 'dispatch'],
    ['Maintenance Log', 'maintenance.html?action=new', 'maintenance'],
    ['Generate Report', 'reports.html', 'reports'],
  ];
  actions.forEach(([label, href, name]) => {
    const link = el('a', 'button', label);
    link.href = href;
    link.prepend(icon(name));
    menu.append(link);
  });
  disclosure(trigger, menu);
  quick.append(trigger, menu);
  const totalDrivers = el('a', 'button', 'Total Drivers: —');
  totalDrivers.href = 'settings.html#drivers';
  totalDrivers.prepend(icon('user'));
  $('.page-actions').append(totalDrivers, quick);
  await liveUpdates(
    [
      'trucks',
      'driver_truck_assignments',
      'dispatches',
      'attendance',
      'maintenance_reports',
      'maintenance_schedules',
      'coding_rules',
      'profiles',
      'drivers',
      'cancellation_requests',
    ],
    async () => {
      const [summary, trucks, dispatch, alerts, attendance, reports, drivers, available, running, servicing, cancellations, onRoute] = await Promise.all([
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
        list('report_overview', { pageSize: 8, filters: [['eq', 'status', 'Open']] }),
        list('driver_overview', { pageSize: 1, select: 'id', order: 'full_name' }),
        list('truck_overview', { pageSize: 1, select: 'id', filters: [['is', 'archived_at', null], ['eq', 'status', 'Available']] }),
        list('truck_overview', { pageSize: 1, select: 'id', filters: [['is', 'archived_at', null], ['eq', 'status', 'On Delivery']] }),
        list('truck_overview', { pageSize: 1, select: 'id', filters: [['is', 'archived_at', null], ['eq', 'status', 'Under Maintenance']] }),
        list('cancellation_requests', { pageSize: 1, select: 'id', filters: [['eq', 'status', 'Pending']] }),
        list('dispatch_overview', { pageSize: 1, select: 'id', filters: [['in', 'status', ['On the Way', 'Not Yet Delivered']]] }),
      ]);
      await attention.load();
      setText('#total-trucks', summary.total_trucks);
      setText('#active-dispatches', summary.active_dispatches);
      setText('#on-route-count', onRoute.count);
      setText('#maintenance-alerts', summary.maintenance_alerts);
      setText('#open-report-count', reports.count);
      setText('#cancellation-request-count', cancellations.count);
      const truck = trucks.rows[0];
      if (truck)
        details($('#truck-info'), [
          ['Truck ID', truck.code],
          ['Plate Number', truck.plate],
          ['Truck Status', badge(truck.status)],
        ]);
      else empty($('#truck-info'), 'No trucks yet', 'Add your first truck in Truck Management.');
      totalDrivers.replaceChildren(icon('user'), document.createTextNode(`Total Drivers: ${drivers.count}`));
      chart($('#truck-status-chart'), ['Available', 'On Route', 'Under Maintenance', 'Other'], [{
        label: 'Trucks',
        data: [available.count, running.count, servicing.count, Math.max(0, summary.total_trucks - available.count - running.count - servicing.count)],
        colors: ['#a3e635', '#dfac43', '#fbbf24', '#9ca3af'],
      }], 'doughnut');
      setText('#truck-status-summary', summary.total_trucks ? `${summary.total_trucks} trucks in the current fleet.` : 'No trucks in the current fleet.');
      await Promise.all([
        operations.refresh(summary.server_time),
        activity.refresh(summary.server_time),
      ]);
      const dispatchColumns = [
        { label: 'Delivery ID', key: 'code' },
        { label: 'Route', render: (r) => `${r.pickup} → ${r.destination}` },
        { label: 'Status', sortKey: 'status', render: (r) => badge(r.status) },
      ];
      renderTable($('#recent-dispatch'), dispatchColumns, dispatch.rows.slice(0, 3));
      renderTable(
        $('#maintenance-alert-list'),
        [
          { label: 'Truck', key: 'code' },
          { label: 'Maintenance', sortKey: 'maintenance_status', render: (r) => badge(r.maintenance_status) },
          { label: 'Due', sortKey: 'next_maintenance', render: (r) => date(r.next_maintenance) },
        ],
        alerts.rows,
      );
      renderTable(
        $('#attendance-monitor'),
        [
          { label: 'Driver Name', key: 'driver_name' },
          { label: 'Date', sortKey: 'local_date', render: (r) => date(r.local_date) },
          { label: 'Time In', sortKey: 'time_in', render: (r) => time(r.time_in) },
          { label: 'Time Out', sortKey: 'time_out', render: (r) => time(r.time_out) },
          { label: 'Status', sortKey: 'status', render: (r) => badge(r.status) },
        ],
        attendance.rows,
      );
      renderTable(
        $('#delivery-monitor'),
        [
          { label: 'Driver', key: 'driver_name' },
          { label: 'Assigned Truck', key: 'truck_code' },
          { label: 'Route', render: (r) => `${r.pickup} → ${r.destination}` },
          { label: 'Delivery Status', sortKey: 'status', render: (r) => badge(r.status) },
          { label: 'Last Updated', sortKey: 'updated_at', render: (r) => dateTime(r.updated_at) },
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
          { label: 'Priority', sortKey: 'priority', render: (r) => badge(r.priority) },
          { label: 'Status', sortKey: 'status', render: (r) => badge(r.status) },
        ],
        reports.rows,
      );
    },
  );
}
