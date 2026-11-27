import { startPage } from '../../app.js';
import { setTouchSuggestions } from '../../components/touch-controls.js';
import {
  $,
  el,
  button,
  badge,
  fillForm,
  showDialog,
  closeDialog,
  confirmAction,
  handleForm,
  options,
  tabs,
  setText,
  toast,
} from '../../components/ui.js';
import { maintenanceInbox, prioritizeReports } from '../../components/maintenance-inbox.js';
import { dataTable } from '../../components/table.js';
import { command, exportRows, one } from '../../services/api.js';
import { maintenanceSummary, pendingReportStatuses } from '../../services/maintenance.js';
import { requireClient } from '../../lib/supabase-client.js';
import { liveUpdates } from '../../services/realtime.js';
import { date, localDay, errorMessage } from '../../utils/format.js';
import { maintenanceInterval, configureServiceActions, serviceOpensLater } from '../../components/maintenance-service.js';
import { reportPriority, renderFleetAttention, viewMaintenancePhoto } from '../../components/maintenance-workflow.js';
import { maintenanceQuery, maintenanceAlertRecords, fleetAttentionTrucks, filterFleetAttention } from '../../utils/maintenance-filters.js';
if (await startPage()) {
  const serviceDialog = $('#service-dialog');
  const form = $('#service-dialog-form');
  const review = $('#review-dialog-form');
  const filters = $('#filters');
  let tab = 'alerts';
  const emptyFilters = () => ({ truck_id: '', search: '', from: '', to: '', scope: '' });
  const views = Object.fromEntries(['alerts', 'reports', 'schedule', 'history'].map(key => [key, { values: emptyFilters(), scroll: 0, error: '', timer: null }]));
  const hashes = { alerts: 'alerts', reports: 'driver-reports', schedule: 'schedule', history: 'history' };
  const filterConfig = {
    alerts: { title: 'Alerts', date: 'Next service', scopes: [['', 'All alerts'], ['urgent', 'Urgent work']] },
    reports: { title: 'Driver Reports', date: 'Reported', scopes: [['', 'All open reports'], ['Urgent', 'Urgent priority']] },
    schedule: { title: 'Active Services', date: 'Scheduled', scopes: [['', 'Scheduled and in progress'], ['Scheduled', 'Scheduled only'], ['In Progress', 'In progress only']] },
    history: { title: 'History', date: 'Scheduled', scopes: [['', 'Completed and cancelled'], ['Completed', 'Completed only'], ['Cancelled', 'Cancelled only']] },
  };
  let originalService = {};
  let fleetState;
  const queryFor = (view, resource) => maintenanceQuery(views[view].values, resource);
  function renderFilters() {
    const config = filterConfig[tab];
    filters.setAttribute('aria-label', `Filter ${config.title}`);
    setText('#maintenance-from-label', `${config.date} from`);
    setText('#maintenance-to-label', `${config.date} to`);
    filters.elements.scope.replaceChildren(...config.scopes.map(([value, text]) => {
      const option = el('option', '', text); option.value = value; return option;
    }));
    for (const [name, value] of Object.entries(views[tab].values)) filters.elements[name].value = value;
    const notice = $('#maintenance-filter-error');
    notice.textContent = views[tab].error;
    notice.hidden = !views[tab].error;
  }
  function selectView(value) {
    tab = value;
    renderFilters();
    window.history.replaceState(null, '', `#${hashes[value]}`);
    window.scrollTo({ top: views[value].scroll, behavior: 'instant' });
  }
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
      expected_service_revision: row.revision,
      expected_report_revision: report?.revision,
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
    setText('#service-dialog-title', row.id ? `${row.code} · ${row.service_type}` : 'Schedule Maintenance');
    configureServiceActions(serviceDialog, row);
    showDialog(serviceDialog);
  }
  function serviceActions(row) {
    let label = 'View service';
    if (row.status === 'Scheduled') label = serviceOpensLater(row) ? 'Edit schedule' : 'Start service';
    if (row.status === 'In Progress') label = 'Complete service';
    return button(label, () => openService(row));
  }
  function reportActions(row) {
    const node = el('div', 'actions');
    const assessed = Boolean(row.priority_reviewed_at || row.status === 'Reviewed');
    if (pendingReportStatuses.includes(row.status)) node.append(
      button(assessed ? 'Edit assessment' : 'Review report', () => {
        fillForm(review, {
          id: row.id,
          status: 'Reviewed',
          action_taken: row.action_taken,
          priority: row.priority,
          expected_report_revision: row.revision,
        });
        const context = $('#review-report-context');
        context.replaceChildren(el('strong', '', `${row.code} · ${row.truck_code} · ${row.category}`), el('p', '', row.description), el('p', 'muted', `Suggested priority: ${row.suggested_priority || row.priority}. Confirm or change it after assessment.`));
        if (row.image_path) context.append(button('View photo', () => viewMaintenancePhoto(row)));
        showDialog($('#review-dialog'));
      }, assessed ? '' : 'primary'),
      button('Schedule service', () => openService({}, row), assessed ? 'primary' : ''),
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
  function makeTable(view, target) {
    return dataTable(target, {
      table: 'service_overview',
      options: () => ({
        order: 'created_at',
        ...queryFor(view, 'services'),
        filters: [
          ['in', 'status', view === 'history' ? ['Completed', 'Cancelled'] : ['Scheduled', 'In Progress']],
          ...(views[view].values.scope ? [['eq', 'status', views[view].values.scope]] : []),
          ...queryFor(view, 'services').filters,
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
  }
  const alerts = maintenanceInbox($('#maintenance-alerts'), {
    countTarget: $('#alerts-match-count'), emptyTitle: 'No trucks need attention for these filters',
    loadRows: async () => {
      if (!fleetState) throw new Error('Fleet information is unavailable. Use Retry to reconnect.');
      return filterFleetAttention(views.alerts.values, fleetState.trucks, fleetState.alerts.reports, fleetState.alerts.services);
    },
    renderRow: row => {
      const target = el('div');
      renderFleetAttention(target, [row], fleetState.alerts.reports, fleetState.trips, refresh, {
        services: fleetState.alerts.services, onSchedule: truck => openService({ truck_id: truck.id }), reportActions, serviceActions,
      });
      return target.firstElementChild;
    },
  });
  const reports = maintenanceInbox($('#maintenance-reports'), {
    countTarget: $('#reports-match-count'), emptyTitle: 'No matching driver reports',
    loadRows: async () => prioritizeReports(await exportRows('report_overview', {
      order: 'created_at', ascending: true,
      ...queryFor('reports', 'reports'),
      filters: [...queryFor('reports', 'reports').filters, ['eq', 'status', 'Open'],
        ...(views.reports.values.scope ? [['eq', 'priority', views.reports.values.scope]] : [])],
    })),
    renderRow: row => {
      const item = el('article', 'maintenance-inbox-item maintenance-report-row');
      const information = el('div', 'maintenance-report-info');
      information.append(el('strong', '', row.code + ' · ' + row.category), el('p', 'muted', row.driver_name + ' · ' + row.truck_code + ' · ' + row.plate));
      const status = el('div', 'maintenance-report-status');
      status.append(reportPriority(row));
      if (row.priority_reviewed_at) status.append(badge('Awaiting scheduling'));
      const actions = reportActions(row);
      actions.classList.add('maintenance-report-actions');
      const description = el('details', 'maintenance-report-description');
      description.append(el('summary', '', 'Issue details'), el('p', '', row.description));
      item.append(information, status, actions, description);
      return item;
    },
  });
  const modules = { alerts, reports, schedule: makeTable('schedule', $('#maintenance-table')), history: makeTable('history', $('#maintenance-history-table')) };
  async function refreshView(view, reset = false) {
    try {
      maintenanceQuery(views[view].values, view === 'alerts' ? 'alerts' : view === 'reports' ? 'reports' : 'services');
    } catch (error) {
      views[view].error = errorMessage(error);
      if (tab === view) renderFilters();
      return;
    }
    views[view].error = '';
    if (tab === view) { $('#maintenance-filter-error').hidden = true; }
    try {
      await modules[view].load(reset);
    } catch {
      // The table exposes its own error and retry control; other views remain usable.
    }
  }
  $('#new-service').onclick = () => openService().catch((e) => toast(errorMessage(e), true));
  form.elements.scheduled_date.addEventListener('input', event => {
    configureServiceActions(serviceDialog, originalService, event.target.value);
  });
  const serviceConfirmations = {
    Scheduled: ['Schedule service?', 'Confirm schedule', 'The service will be added to Active Services.'],
    'In Progress': ['Start service?', 'Confirm start', 'The service will be marked In Progress.'],
    Completed: ['Complete service?', 'Confirm completion', 'The service will be marked Completed and moved to History.'],
    Cancelled: ['Cancel service?', 'Confirm cancellation', 'The service will be marked Cancelled and moved to History.', 'Keep service'],
  };
  let confirmationState;
  form.addEventListener('submit', async (event) => {
    const submitter = event.submitter;
    const status = submitter?.dataset.serviceStatus || originalService.status || 'Scheduled';
    const confirmation = !originalService.id || status !== originalService.status
      ? serviceConfirmations[status] : null;
    if (confirmationState === 'pending' || (confirmation && confirmationState !== 'confirmed')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (confirmationState === 'pending' || form.dataset.pending === 'true' || !form.reportValidity()) return;

      confirmationState = 'pending';
      try {
        const [title, label, effect, dismissLabel] = confirmation;
        const truck = form.elements.truck_id.selectedOptions[0]?.textContent;
        const service = [originalService.code, form.elements.service_type.value.trim(), truck].filter(Boolean).join(' · ');
        const scheduled = status === 'Scheduled' ? ` Scheduled for ${date(form.elements.scheduled_date.value)} (Manila time).` : '';
        const report = status === 'Cancelled' && originalService.report_id
          ? ' The linked driver report will reopen for scheduling.' : '';
        if (await confirmAction(title, `${service}.${scheduled} ${effect}${report}`, label, { dismissLabel }) && serviceDialog.open && !submitter?.disabled) {
          // Replay through native validation and the existing save and retry handler.
          confirmationState = 'confirmed';
          form.requestSubmit(submitter ?? undefined);
        }
      } catch (error) {
        toast(errorMessage(error), true);
      } finally {
        confirmationState = null;
      }
      return;
    }
    if (status !== form.elements.status.value && form.dataset.pending !== 'true') {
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
      closeDialog(serviceDialog);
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
  const workspace = $('.maintenance-workspace');
  // Capture before hiding a tall panel can cause the browser to clamp the scroll position.
  workspace.querySelectorAll('[data-tab]').forEach(control => {
    control.addEventListener('click', () => { views[tab].scroll = window.scrollY; });
    control.addEventListener('keydown', event => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) views[tab].scroll = window.scrollY;
    });
  });
  tabs(selectView, workspace);
  const activate = value => $(`[data-tab="${value}"]`).click();
  function openHash() {
    const value = Object.keys(hashes).find(key => `#${hashes[key]}` === location.hash);
    if (value && value !== tab) activate(value);
  }
  renderFilters();
  openHash();
  window.addEventListener('hashchange', openHash);
  const queueFilter = immediate => {
    const view = tab;
    clearTimeout(views[view].timer);
    views[view].values = Object.fromEntries(Object.keys(emptyFilters()).map(name => [name, filters.elements[name].value]));
    views[view].timer = setTimeout(() => refreshView(view, true), immediate ? 0 : 250);
  };
  filters.addEventListener('input', () => queueFilter(false));
  filters.addEventListener('change', () => queueFilter(true));
  filters.addEventListener('submit', event => event.preventDefault());
  filters.addEventListener('reset', event => {
    event.preventDefault();
    clearTimeout(views[tab].timer);
    views[tab].values = emptyFilters();
    views[tab].error = '';
    renderFilters();
    void refreshView(tab, true);
  });
  document.querySelectorAll('[data-maintenance-view]').forEach(control => control.addEventListener('click', () => {
    const view = control.dataset.maintenanceView;
    clearTimeout(views[view].timer);
    views[view].values = { ...emptyFilters(), scope: control.dataset.scope };
    views[view].error = '';
    activate(view);
    void refreshView(view, true);
    $('.maintenance-tabs').scrollIntoView({ block: 'start' });
  }));
  async function refresh() {
    const [summary, trucks, pendingReports, trips, services] = await Promise.all([
      maintenanceSummary(requireClient()),
      exportRows('truck_overview', { filters: [['is', 'archived_at', null]], order: 'code', ascending: true }),
      exportRows('report_overview', { filters: [['in', 'status', pendingReportStatuses]], order: 'created_at', ascending: true }),
      exportRows('dispatch_overview', { filters: [['in', 'status', ['Scheduled', 'On the Way', 'Not Yet Delivered']]], order: 'starts_at', ascending: true }),
      exportRows('service_overview', { filters: [['in', 'status', ['Scheduled', 'In Progress']]], order: 'starts_at', ascending: true }),
    ]);
    document.querySelectorAll('[data-maintenance-trucks]').forEach(select => options(select, trucks, row => `${row.code} · ${row.plate}`, 'All trucks'));
    const alertRecords = maintenanceAlertRecords(pendingReports, services);
    fleetState = { trucks, trips, alerts: alertRecords };
    setTouchSuggestions(form.elements.mechanic, services.map(row => row.mechanic));
    setText('#scheduled', summary.scheduled_services);
    setText('#services-in-progress', summary.in_progress_services);
    setText('#urgent', summary.urgent_maintenance);
    const alertCount = fleetAttentionTrucks(trucks, alertRecords.reports, alertRecords.services).length;
    const reportCount = pendingReports.filter(row => row.status === 'Open').length;
    setText('#alerts-count', alertCount);
    setText('#alerts-count-unit', alertCount === 1 ? 'truck' : 'trucks');
    setText('#reports-count', reportCount);
    setText('#reports-count-unit', reportCount === 1 ? 'report' : 'reports');
    await Promise.all(Object.keys(views).map(view => refreshView(view)));
  }
  await liveUpdates(['maintenance_schedules', 'maintenance_reports', 'trucks', 'dispatches'], refresh);
  if (new URLSearchParams(location.search).get('action') === 'new') $('#new-service').click();
  const reviewId = new URLSearchParams(location.search).get('review');
  const serviceId = new URLSearchParams(location.search).get('service');
  if (serviceId) { const row = await one('service_overview', 'id', serviceId); if (row) { activate(['Completed', 'Cancelled'].includes(row.status) ? 'history' : 'schedule'); await openService(row); } }
  if (reviewId) {
    activate('reports');
    const row = await one('report_overview', 'id', reviewId);
    if (row && pendingReportStatuses.includes(row.status)) {
      const actions = reportActions(row);
      actions.querySelector('button')?.click();
      const schedule = button('Schedule this issue', () => { closeDialog($('#review-dialog')); return openService({}, row); });
      $('#review-report-context').append(schedule);
    }
  }
}
