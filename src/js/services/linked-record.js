import { one } from './api.js';
import { el, button, details, showDialog, toast } from '../components/ui.js';
import { dateTime, errorMessage } from '../utils/format.js';

// A notification resolves its exact record through the same RLS-protected views as the page.
const sources = {
  dispatch: ['dispatch_overview', 'Dispatch'],
  attendance: ['attendance_overview', 'Attendance'],
  reports: ['report_overview', 'Maintenance report'],
  maintenance: ['service_overview', 'Maintenance service'],
};
export async function openLinkedRecord() {
  const params = new URLSearchParams(location.search);
  const id = params.get('record');
  const source = sources[params.get('kind')];
  if (!id || !source) return;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return;
  try {
    const record = await one(source[0], 'id', id);
    if (!record) {
      toast('This record is unavailable or you no longer have access.', true);
      return;
    }
    const dialog = el('dialog', 'dialog');
    dialog.setAttribute('aria-label', source[1]);
    const body = el('div', 'dialog-body');
    body.append(el('h2', '', `${source[1]} ${record.code || ''}`));
    const grid = el('div', 'detail-grid');
    const fields = [
      ['driver_name', 'Driver'], ['truck_code', 'Truck'], ['plate', 'Plate'],
      ['status', 'Status'], ['origin', 'Origin'], ['destination', 'Destination'],
      ['area', 'Coding area'], ['category', 'Issue'], ['service_type', 'Service'],
      ['priority', 'Priority'], ['description', 'Description'], ['action_taken', 'Action taken'],
      ['notes', 'Notes'], ['mechanic', 'Mechanic'],
    ].filter(([key]) => record[key] != null).map(([key, label]) => [label, record[key]]);
    for (const [key, label] of [['starts_at', 'Start'], ['ends_at', 'End'], ['time_in', 'Time in'], ['time_out', 'Time out'], ['created_at', 'Created']]) {
      if (record[key]) fields.push([label, dateTime(record[key])]);
    }
    details(grid, fields);
    body.append(grid, el('p', 'muted', 'Close this summary to use the page controls.'), button('Close', () => dialog.close()));
    dialog.append(body);
    document.body.append(dialog);
    const previous = document.activeElement;
    dialog.addEventListener('close', () => {
      document.body.classList.remove('locked');
      dialog.remove();
      previous?.focus();
    });
    showDialog(dialog);
  } catch (error) {
    toast(errorMessage(error), true);
  }
}
