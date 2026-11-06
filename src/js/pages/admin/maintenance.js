import { startPage } from '../../app.js';
import {
  $,
  el,
  button,
  badge,
  fillForm,
  showDialog,
  closeDialog,
  handleForm,
  options,
  tabs,
  setText,
  toast,
} from '../../components/ui.js';
import { dataTable, filterEvents } from '../../components/table.js';
import { list, command, exportRows } from '../../services/api.js';
import { maintenanceSummary, pendingReportStatuses } from '../../services/maintenance.js';
import { requireClient } from '../../lib/supabase-client.js';
import { liveUpdates } from '../../services/realtime.js';
import { date, localDay, errorMessage } from '../../utils/format.js';
import { maintenanceInterval, configureServiceActions } from '../../components/maintenance-service.js';
import { reportPriority, renderFleetAttention, viewMaintenancePhoto } from '../../components/maintenance-workflow.js';
if (await startPage()) {
  const form = $('#service-dialog-form');
  const review = $('#review-dialog-form');
  const filters = $('#filters');
  let tab = 'schedule';
  let table;
  let originalService = {};
  async function openService(row = {}, report = null) {
    const trucks = await list('truck_overview', {
      filters: [['is', 'archived_at', null]],
      pageSize: 500,
      order: 'code',
    });
    options(form.elements.truck_id, trucks.rows, (r) => `${r.code} · ${r.plate}`);
    fillForm(form, {
      status: 'Scheduled',
      priority: 'Medium',
      ...row,
      scheduled_date: row.starts_at ? localDay(row.starts_at) : '',
    });
    if (report) {
      form.elements.report_id.value = report.id;
      form.elements.truck_id.value = report.truck_id;
      form.elements.service_type.value = report.category;
      form.elements.priority.value = report.priority;
      form.elements.notes.value = report.description;
    }
    originalService = row;
    configureServiceActions($('#service-dialog'), row);
    showDialog($('#service-dialog'));
  }
  function serviceActions(row) {
    return button('View / Update', () => openService(row));
  }
  function reportActions(row) {
    const node = el('div', 'actions');
    if (pendingReportStatuses.includes(row.status)) node.append(
      button('Review', () => {
        fillForm(review, { id: row.id, status: 'Reviewed', action_taken: row.action_taken, priority: row.priority });
        const context = $('#review-report-context');
        context.replaceChildren(el('strong', '', `${row.code} · ${row.truck_code} · ${row.category}`), el('p', '', row.description), el('p', 'muted', `Suggested priority: ${row.suggested_priority || row.priority}. Confirm or change it after assessment.`));
        if (row.image_path) context.append(button('View photo', () => viewMaintenancePhoto(row)));
        showDialog($('#review-dialog'));
      }),
      button('Schedule', () => openService({}, row)),
    );
    if (row.image_path)
      node.append(
        button('Photo', async () => {
          const { data, error } = await requireClient()
            .storage.from('maintenance-images')
            .createSignedUrl(row.image_path, 60);
          if (error) throw error;
          const dialog = el('dialog', 'dialog');
          const body = el('div', 'dialog-body');
          const img = el('img');
          img.src = data.signedUrl;
          img.alt = row.description;
          body.append(
            img,
            button('Close', () => dialog.close()),
          );
          dialog.append(body);
          document.body.append(dialog);
          dialog.addEventListener('close', () => {
            document.body.classList.remove('locked');
            dialog.remove();
          });
          showDialog(dialog);
        }),
      );
    return node;
  }
  function makeTable() {
    const reportTab = tab === 'reports';
    const alertTab = tab === 'alerts';
    $('#report-status-filter').hidden = !reportTab;
    table = dataTable($('#maintenance-table'), {
      table: alertTab ? 'truck_overview' : reportTab ? 'report_overview' : 'service_overview',
      options: () => ({
        order: alertTab ? 'next_maintenance' : 'created_at',
        search: filters.elements.search.value,
        searchColumn: alertTab ? 'plate' : reportTab ? 'category' : 'service_type',
        filters: [
          ...(filters.elements.truck_id.value ? [['eq', alertTab ? 'id' : 'truck_id', filters.elements.truck_id.value]] : []),
          ...(alertTab
            ? [
                ['is', 'archived_at', null],
                ['in', 'maintenance_status', ['Due Soon', 'Overdue']],
              ]
            : reportTab
              ? (filters.elements.report_status.value === 'pending'
                  ? [['in', 'status', pendingReportStatuses]]
                  : filters.elements.report_status.value
                    ? [['eq', 'status', filters.elements.report_status.value]]
                    : [])
              : [
                  [
                    'in',
                    'status',
                    tab === 'history' ? ['Completed', 'Cancelled'] : ['Scheduled', 'In Progress'],
                  ],
                ]),
          ...(!alertTab && filters.elements.priority.value
            ? [['eq', 'priority', filters.elements.priority.value]]
            : []),
          ...(filters.elements.date.value && !alertTab
            ? [
                [
                  'gte',
                  reportTab ? 'created_at' : 'starts_at',
                  `${filters.elements.date.value}T00:00:00+08:00`,
                ],
                [
                  'lt',
                  reportTab ? 'created_at' : 'starts_at',
                  new Date(
                    new Date(`${filters.elements.date.value}T00:00:00+08:00`).getTime() + 86400000,
                  ).toISOString(),
                ],
              ]
            : []),
        ],
      }),
      columns: alertTab
        ? [
            { label: 'Truck', key: 'code' },
            { label: 'Plate', key: 'plate' },
            { label: 'Maintenance', sortKey: 'maintenance_status', render: (r) => badge(r.maintenance_status) },
            { label: 'Next Service', sortKey: 'next_maintenance', render: (r) => date(r.next_maintenance) },
            {
              label: 'Actions',
              render: (r) => button('Schedule', () => openService({ truck_id: r.id })),
            },
          ]
        : reportTab
          ? [
              { label: 'Report ID', key: 'code' },
              { label: 'Driver', key: 'driver_name' },
              { label: 'Truck', key: 'truck_code' },
              { label: 'Plate', key: 'plate' },
              {
                label: 'Issue',
                render: (r) => {
                  const n = el('div');
                  n.append(el('strong', '', r.category), el('p', 'muted', r.description));
                  return n;
                },
              },
              { label: 'Priority', render: reportPriority },
              { label: 'Status', sortKey: 'status', render: (r) => badge(r.status) },
              { label: 'Actions', render: reportActions },
            ]
          : [
              { label: 'ID', key: 'code' },
              { label: 'Truck', key: 'truck_code' },
              { label: 'Service Type', key: 'service_type' },
              { label: 'Scheduled Date', sortKey: 'starts_at', render: (r) => date(r.starts_at) },
              { label: 'Priority', sortKey: 'priority', render: (r) => badge(r.priority) },
              { label: 'Status', sortKey: 'status', render: (r) => badge(r.status) },
              { label: 'Mechanic', key: 'mechanic' },
              { label: 'Actions', render: serviceActions },
            ],
    });
    return table.load();
  }
  $('#new-service').onclick = () => openService().catch((e) => toast(errorMessage(e), true));
  form.addEventListener('submit', (event) => {
    const status = event.submitter?.dataset.serviceStatus;
    if (status && status !== form.elements.status.value && form.dataset.pending !== 'true') {
      form.elements.status.value = status;
      form.dataset.requestId = crypto.randomUUID();
    }
  });
  handleForm(
    form,
    (data, id) =>
      command(
        'service_save',
        { ...data, ...maintenanceInterval(data.scheduled_date, originalService) },
        id,
      ),
    async () => {
      closeDialog($('#service-dialog'));
      await refresh();
    },
  );
  handleForm(
    review,
    (data, id) => command('report_review', data, id),
    async () => {
      closeDialog($('#review-dialog'));
      await refresh();
    },
  );
  tabs((value) => {
    tab = value;
    makeTable().catch(() => {});
  });
  filterEvents(filters, () => table.load(true));
  await makeTable().catch(() => {});
  async function refresh() {
    const [summary, trucks, reports, trips] = await Promise.all([
      maintenanceSummary(requireClient()),
      exportRows('truck_overview', { filters: [['is', 'archived_at', null]], order: 'code', ascending: true }),
      exportRows('report_overview', { filters: [['neq', 'status', 'Resolved']], order: 'created_at', ascending: true }),
      exportRows('dispatch_overview', { filters: [['in', 'status', ['Scheduled', 'On the Way', 'Not Yet Delivered']]], order: 'starts_at', ascending: true }),
    ]);
    options(filters.elements.truck_id, trucks, row => `${row.code} · ${row.plate}`, 'All trucks');
    renderFleetAttention($('#fleet-attention'), trucks, reports, trips, refresh);
    setText('#scheduled', summary.scheduled_services);
    setText('#open-repairs', summary.open_repairs);
    setText('#urgent', summary.urgent_maintenance);
    await table.load();
  }
  await liveUpdates(['maintenance_schedules', 'maintenance_reports', 'trucks', 'dispatches'], refresh);
  if (new URLSearchParams(location.search).get('action') === 'new') $('#new-service').click();
}
