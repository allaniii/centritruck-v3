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
import { maintenanceInbox, prioritizeReports } from '../../components/maintenance-inbox.js';
import { dataTable, filterEvents } from '../../components/table.js';
import { list, command, exportRows, one } from '../../services/api.js';
import { maintenanceSummary, pendingReportStatuses } from '../../services/maintenance.js';
import { requireClient } from '../../lib/supabase-client.js';
import { liveUpdates } from '../../services/realtime.js';
import { date, localDay, errorMessage } from '../../utils/format.js';
import { maintenanceInterval, configureServiceActions } from '../../components/maintenance-service.js';
import { reportPriority, renderFleetAttention, viewMaintenancePhoto } from '../../components/maintenance-workflow.js';
import { maintenanceQuery, matchingMaintenanceTrucks } from '../../utils/maintenance-filters.js';
if (await startPage()) {
  const form = $('#service-dialog-form');
  const review = $('#review-dialog-form');
  const filters = $('#filters');
  let tab = 'schedule';
  let table;
  let originalService = {};
  let fleetState;
  let filterSequence = 0;
  const filterValues = () => Object.fromEntries(['truck_id', 'search', 'from', 'to'].map(name => [name, filters.elements[name].value]));
  const sharedQuery = resource => maintenanceQuery(filterValues(), resource);
  async function openService(row = {}, report = null) {
    const trucks = await exportRows('truck_overview', {
      filters: [['is', 'archived_at', null]],
      order: 'code',
    });
    options(form.elements.truck_id, trucks, (r) => `${r.code} · ${r.plate}`);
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
    table = dataTable($('#maintenance-table'), {
      table: 'service_overview',
      options: () => ({
        order: 'created_at',
        ...sharedQuery('services'),
        filters: [
          ['in', 'status', tab === 'history' ? ['Completed', 'Cancelled'] : ['Scheduled', 'In Progress']],
          ...sharedQuery('services').filters,
        ],
      }),
      columns: [
        { label: 'ID', key: 'code' }, { label: 'Truck', key: 'truck_code' },
        { label: 'Service Type', key: 'service_type' },
        { label: 'Scheduled Date', sortKey: 'starts_at', render: row => date(row.starts_at) },
        { label: 'Priority', sortKey: 'priority', render: row => badge(row.priority) },
        { label: 'Status', sortKey: 'status', render: row => badge(row.status) },
        { label: 'Mechanic', key: 'mechanic' }, { label: 'Actions', render: serviceActions },
      ],
    });
    return table.load();
  }
  const alerts = maintenanceInbox($('#maintenance-alerts'), {
    countTarget: $('#alerts-count'), emptyTitle: 'No maintenance alerts',
    loadRows: () => exportRows('truck_overview', {
      order: 'next_maintenance', ascending: true,
      ...sharedQuery('alerts'),
      filters: [
        ['is', 'archived_at', null],
        ['in', 'maintenance_status', ['Overdue', 'Due Soon']],
        ...sharedQuery('alerts').filters,
      ],
    }),
    renderRow: row => {
      const item = el('article', 'maintenance-inbox-item');
      const heading = el('div', 'maintenance-item-heading');
      heading.append(el('strong', '', row.code + ' · ' + row.plate), badge(row.maintenance_status));
      item.append(heading, el('p', 'muted', 'Next service · ' + date(row.next_maintenance)), button('Schedule', () => openService({ truck_id: row.id })));
      return item;
    },
  });
  const reports = maintenanceInbox($('#maintenance-reports'), {
    countTarget: $('#reports-count'), emptyTitle: 'No matching driver reports',
    loadRows: async () => prioritizeReports(await exportRows('report_overview', {
      order: 'created_at', ascending: true,
      ...sharedQuery('reports'),
      filters: [...sharedQuery('reports').filters, ['eq', 'status', 'Open']],
    })),
    renderRow: row => {
      const item = el('article', 'maintenance-inbox-item');
      const heading = el('div', 'maintenance-item-heading');
      heading.append(el('strong', '', row.code + ' · ' + row.category), reportPriority(row), badge(row.status));
      const description = el('details', 'maintenance-report-description');
      description.append(el('summary', '', 'Issue details'), el('p', '', row.description));
      item.append(heading, el('p', 'muted', row.driver_name + ' · ' + row.truck_code + ' · ' + row.plate), description, reportActions(row));
      return item;
    },
  });
  async function refreshModules(reset = false) {
    const request = ++filterSequence;
    const values = filterValues();
    const notice = $('#maintenance-filter-error');
    try {
      maintenanceQuery(values, 'services');
    } catch (error) {
      notice.textContent = errorMessage(error);
      notice.hidden = false;
      return;
    }
    notice.hidden = true;
    let services, matchingReports;
    try {
      const results = await Promise.all([
        alerts.load(reset), reports.load(reset), table.load(reset),
        values.search || values.from || values.to
          ? exportRows('service_overview', { ...maintenanceQuery(values, 'services'), order: 'starts_at' })
          : Promise.resolve([]),
        values.search || values.from || values.to
          ? exportRows('report_overview', { ...maintenanceQuery(values, 'reports'), order: 'created_at' })
          : Promise.resolve([]),
      ]);
      services = results[3];
      matchingReports = results[4];
    } catch (error) {
      if (request !== filterSequence) return;
      notice.textContent = `Some results could not refresh. ${errorMessage(error)}`;
      notice.hidden = false;
      const context = el('div', 'callout error-box', 'Fleet context could not refresh for these filters.');
      context.append(button('Retry', () => refreshModules()));
      $('#fleet-attention').replaceChildren(context);
      return;
    }
    if (request !== filterSequence || !fleetState) return;
    const { trucks, fleetReports, trips } = fleetState;
    const selectedTrucks = matchingMaintenanceTrucks(values, trucks, matchingReports, services);
    renderFleetAttention($('#fleet-attention'), selectedTrucks, fleetReports, trips, refresh);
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
  }, $('.maintenance-records'));
  filterEvents(filters, () => refreshModules(true));
  await makeTable().catch(() => {});
  async function refresh() {
    const [summary, trucks, fleetReports, trips] = await Promise.all([
      maintenanceSummary(requireClient()),
      exportRows('truck_overview', { filters: [['is', 'archived_at', null]], order: 'code', ascending: true }),
      exportRows('report_overview', { filters: [['neq', 'status', 'Resolved']], order: 'created_at', ascending: true }),
      exportRows('dispatch_overview', { filters: [['in', 'status', ['Scheduled', 'On the Way', 'Not Yet Delivered']]], order: 'starts_at', ascending: true }),
    ]);
    document.querySelectorAll('[data-maintenance-trucks]').forEach(select => options(select, trucks, row => `${row.code} · ${row.plate}`, 'All trucks'));
    fleetState = { trucks, fleetReports, trips };
    setText('#scheduled', summary.scheduled_services);
    setText('#open-repairs', summary.open_repairs);
    setText('#urgent', summary.urgent_maintenance);
    await refreshModules();
  }
  await liveUpdates(['maintenance_schedules', 'maintenance_reports', 'trucks', 'dispatches'], refresh);
  if (new URLSearchParams(location.search).get('action') === 'new') $('#new-service').click();
  const reviewId = new URLSearchParams(location.search).get('review');
  const serviceId = new URLSearchParams(location.search).get('service');
  if (serviceId) { const row = await one('service_overview', 'id', serviceId); if (row) await openService(row); }
  if (reviewId) {
    const row = await one('report_overview', 'id', reviewId);
    if (row && pendingReportStatuses.includes(row.status)) {
      const actions = reportActions(row);
      actions.querySelector('button')?.click();
      const schedule = button('Schedule this issue', () => { closeDialog($('#review-dialog')); return openService({}, row); });
      $('#review-report-context').append(schedule);
    }
  }
}
