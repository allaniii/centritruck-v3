import { el, badge, button, details, confirmAction, showDialog } from './ui.js';
import { command, exportRows } from '../services/api.js';
import { requireClient } from '../lib/supabase-client.js';
import { dateTime, date, money } from '../utils/format.js';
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

export function renderFleetAttention(target, trucks, reports, dispatches, refresh) {
  const candidates = trucks.filter(truck => truck.base_status === 'Out of Service' || truck.status === 'Under Maintenance' || reports.some(report => report.truck_id === truck.id));
  const items = candidates.map(truck => {
    const panel = el('details', 'fleet-attention-item');
    const issues = reports.filter(report => report.truck_id === truck.id);
    const affected = dispatches.filter(row => row.truck_id === truck.id);
    const summary = el('summary');
    summary.append(el('strong', '', `${truck.code} · ${truck.plate}`), badge(truck.status), el('small', '', `${issues.length} open reports · ${affected.length} open trips`));
    panel.append(summary);
    issues.forEach(issue => {
      const row = el('div', 'attention-issue');
      row.append(el('strong', '', `${issue.code} · ${issue.category}`), reportPriority(issue), el('p', 'muted', issue.description));
      panel.append(row);
    });
    if (affected.length) {
      const link = el('a', 'button', `Review ${affected.length} affected ${affected.length === 1 ? 'trip' : 'trips'}`);
      link.href = `dispatch.html?truck=${encodeURIComponent(truck.id)}`;
      panel.append(link);
    }
    panel.append(button(truck.base_status === 'Out of Service' ? 'Return to service' : 'Mark unavailable', async () => {
      const available = truck.base_status === 'Out of Service';
      if (!await confirmAction(available ? 'Return truck to service?' : 'Mark truck unavailable?', available
        ? 'Confirm this truck has been assessed and can return to service. Open reports remain in the queue.'
        : 'New departures will be blocked. Existing trips stay open; review and reschedule or cancel them explicitly.')) return;
      await command('truck_availability', { id: truck.id, base_status: available ? 'Available' : 'Out of Service' });
      await refresh();
    }, truck.base_status === 'Out of Service' ? '' : 'danger'));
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
