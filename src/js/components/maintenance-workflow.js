import { el, badge, button, details, confirmAction, showDialog, icon } from './ui.js';
import { command, exportRows } from '../services/api.js';
import { requireClient } from '../lib/supabase-client.js';
import { dateTime, date, money } from '../utils/format.js';
import { fleetAttentionTrucks, missedMaintenance } from '../utils/maintenance-filters.js';
const historyRequests = new WeakMap();

export function reportPriority(row) {
  if (row.priority_reviewed_at) return badge(row.priority);
  const value = el('div', 'priority-review');
  value.append(badge('Needs review'), el('small', '', `Suggested: ${row.suggested_priority || row.priority}`));
  return value;
}

export async function viewMaintenancePhoto(row) {
  const { data, error } = await requireClient().storage.from('maintenance-images').createSignedUrl(row.image_path, 60);
  if (error) throw error;
  const dialog = el('dialog', 'dialog');
  const body = el('div', 'dialog-body');
  const image = el('img');
  image.src = data.signedUrl; image.alt = row.description || 'Maintenance evidence';
  body.append(image, button('Close', () => dialog.close()));
  dialog.append(body); document.body.append(dialog);
  dialog.addEventListener('close', () => { document.body.classList.remove('locked'); dialog.remove(); });
  showDialog(dialog);
}

export function renderFleetAttention(target, trucks, reports, dispatches, refresh, { services = [], onSchedule, reportActions, serviceActions } = {}) {
  const candidates = fleetAttentionTrucks(trucks, reports, services);
  const items = candidates.map(truck => {
    const panel = el('details', 'fleet-attention-item');
    panel.dataset.recordId = truck.id;
    const issues = reports.filter(report => report.truck_id === truck.id);
    const work = services.filter(service => service.truck_id === truck.id);
    const affected = dispatches.filter(row => row.truck_id === truck.id);
    const summary = el('summary');
    const identity = el('div', 'fleet-attention-identity');
    const statuses = el('div', 'fleet-attention-status');
    statuses.append(badge(truck.status));
    if (['Due Soon', 'Overdue'].includes(truck.maintenance_status)) statuses.append(badge(truck.maintenance_status));
    identity.append(el('strong', '', `${truck.code} · ${truck.plate}`), statuses);
    const maintenance = el('div', 'fleet-attention-work');
    if (issues.length) maintenance.append(el('span', '', `${issues.length} unscheduled ${issues.length === 1 ? 'report' : 'reports'}`));
    if (work.length) maintenance.append(el('span', '', `${work.length} ${work.length === 1 ? 'service alert' : 'service alerts'}`));
    const trips = el('span', 'fleet-attention-trips', `${affected.length} open ${affected.length === 1 ? 'trip' : 'trips'}`);
    const toggle = el('span', 'fleet-attention-toggle');
    toggle.append(el('span', '', 'Details'), icon('chevron'));
    summary.append(identity, maintenance, trips, toggle);
    panel.append(summary);
    const body = el('div', 'fleet-attention-body');
    const serviceDate = el('div', 'fleet-attention-meta');
    serviceDate.append(icon('clock'), el('span', 'muted', 'Next service:'), el('strong', '', truck.next_maintenance ? date(truck.next_maintenance) : 'Not configured'));
    body.append(serviceDate);
    const reportSection = el('section', 'fleet-attention-section');
    reportSection.setAttribute('aria-label', 'Unscheduled driver reports');
    reportSection.append(el('h3', 'fleet-section-heading', `Unscheduled driver reports (${issues.length})`));
    issues.forEach(issue => {
      const row = el('div', 'attention-issue fleet-detail-row');
      const copy = el('div', 'fleet-detail-copy');
      copy.append(el('strong', '', `${issue.code} · ${issue.category}`), el('p', 'muted', issue.description));
      const priority = el('div', 'fleet-detail-status');
      priority.append(reportPriority(issue));
      row.append(copy, priority);
      if (reportActions) {
        const controls = reportActions(issue);
        controls.classList.add('fleet-detail-actions');
        row.append(controls);
      }
      reportSection.append(row);
    });
    if (issues.length) body.append(reportSection);
    const serviceSection = el('section', 'fleet-attention-section');
    serviceSection.setAttribute('aria-label', 'Service alerts');
    serviceSection.append(el('h3', 'fleet-section-heading', `Service alerts (${work.length})`));
    work.forEach(service => {
      const row = el('div', 'attention-issue fleet-detail-row');
      const copy = el('div', 'fleet-detail-copy');
      copy.append(el('strong', '', `${service.code} · ${service.service_type}`), el('p', 'muted', `Scheduled: ${date(service.starts_at)}`));
      const status = el('div', 'fleet-detail-status');
      status.append(badge(missedMaintenance(service, Date.now()) ? 'Missed service' : service.status), badge(service.priority));
      row.append(copy, status);
      if (serviceActions) {
        const controls = el('div', 'actions fleet-detail-actions');
        controls.append(serviceActions(service));
        row.append(controls);
      }
      serviceSection.append(row);
    });
    if (work.length) body.append(serviceSection);
    const footer = el('div', 'fleet-attention-footer');
    footer.append(el('h3', '', 'Truck actions'));
    const actions = el('div', 'actions fleet-attention-actions');
    if (onSchedule) actions.append(button('Schedule Maintenance', () => onSchedule(truck)));
    if (affected.length) {
      const link = el('a', 'button', `Review ${affected.length} affected ${affected.length === 1 ? 'trip' : 'trips'}`);
      link.href = `dispatch.html?truck=${encodeURIComponent(truck.id)}`;
      actions.append(link);
    }
    const availability = button(truck.base_status === 'Out of Service' ? 'Return to service' : 'Mark unavailable', async () => {
      const available = truck.base_status === 'Out of Service';
      if (!await confirmAction(available ? 'Return truck to service?' : 'Mark truck unavailable?', available
        ? 'Confirm this truck has been assessed and can return to service. Open reports remain in the queue.'
        : 'New departures will be blocked. Existing trips stay open; review and reschedule or cancel them explicitly.')) return;
      await command('truck_availability', { id: truck.id, base_status: available ? 'Available' : 'Out of Service' });
      await refresh();
    }, truck.base_status === 'Out of Service' ? '' : 'danger');
    availability.classList.add('fleet-availability-action');
    actions.append(availability);
    footer.append(actions);
    body.append(footer);
    panel.append(body);
    return panel;
  });
  target.replaceChildren(...(items.length ? items : [el('p', 'muted', 'No trucks currently need fleet attention.')]));
}

export async function loadTruckMaintenance(target, truckId) {
  const request = (historyRequests.get(target) || 0) + 1;
  historyRequests.set(target, request);
  let reports, services;
  try {
    [reports, services] = await Promise.all([
      exportRows('report_overview', { filters: [['eq', 'truck_id', truckId]], order: 'created_at' }),
      exportRows('service_overview', { filters: [['eq', 'truck_id', truckId]], order: 'starts_at' }),
    ]);
  } catch (error) {
    if (historyRequests.get(target) === request) throw error;
    return;
  }
  if (historyRequests.get(target) !== request) return;
  const groups = reports.map(report => ({ report, services: services.filter(service => service.report_id === report.id), time: report.created_at }));
  services.filter(service => !reports.some(report => report.id === service.report_id)).forEach(service => groups.push({ services: [service], time: service.starts_at }));
  groups.sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  const nodes = groups.map(group => {
    const panel = el('details', 'maintenance-history-item');
    const summary = el('summary');
    const primary = group.report || group.services[0];
    summary.append(el('strong', '', `${primary.code} · ${primary.category || primary.service_type}`), badge(primary.status), el('small', '', dateTime(group.time)));
    panel.append(summary);
    if (group.report) {
      const report = group.report;
      panel.append(el('p', '', report.description), el('p', 'muted', `Reported by ${report.driver_name} · ${report.location || 'No location recorded'}`), reportPriority(report));
      if (report.image_path) panel.append(button('View photo', () => viewMaintenancePhoto(report)));
      if (report.action_taken) panel.append(el('p', '', `Action: ${report.action_taken}`));
    }
    group.services.forEach(service => {
      const fields = el('div', 'details');
      details(fields, [['Service', `${service.code} · ${service.service_type}`], ['Status', badge(service.status)], ['Priority', badge(service.priority)], ['Scheduled', date(service.starts_at)], ['Mechanic', service.mechanic], ['Cost', money(service.cost)], ['Completed', dateTime(service.completed_at)], ['Action taken', service.notes]]);
      panel.append(fields);
    });
    return panel;
  });
  target.replaceChildren(...(nodes.length ? nodes : [el('p', 'muted', 'No maintenance history for this truck.')]));
}
