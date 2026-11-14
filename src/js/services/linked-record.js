import { one, list } from './api.js';
import { el, button, details, showDialog, toast } from '../components/ui.js';
import { dateTime, errorMessage } from '../utils/format.js';

// A notification resolves its exact record through the same RLS-protected views as the page.
const sources = {
  dispatch: ['dispatch_overview', 'Dispatch'],
  attendance: ['attendance_overview', 'Attendance'],
  reports: ['report_overview', 'Maintenance report'],
  maintenance: ['service_overview', 'Maintenance service'],
  cancellation: ['cancellation_requests', 'Cancellation request'],
};
export async function openLinkedRecord(params = new URLSearchParams(location.search)) {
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
    body.append(el('h2', '', `${source[1]} ${record.code || record.dispatch_code || ''}`));
    const grid = el('div', 'detail-grid');
    const fields = [
      ['driver_name', 'Driver'], ['truck_code', 'Truck'], ['plate', 'Plate'],
      ['status', 'Status'], ['origin', 'Origin'], ['pickup', 'Pickup'], ['destination', 'Destination'],
      ['reason', 'Cancellation reason'], ['explanation', 'Driver explanation'], ['decision_note', 'Admin / outcome note'],
      ['vehicle_disposition', 'Vehicle availability decision'], ['vehicle_note', 'Vehicle assessment'],
      ['area', 'Coding area'], ['category', 'Issue'], ['service_type', 'Service'],
      ['priority', 'Priority'], ['description', 'Description'], ['action_taken', 'Action taken'],
      ['notes', 'Notes'], ['mechanic', 'Mechanic'],
    ].filter(([key]) => record[key] != null).map(([key, label]) => [label, record[key]]);
    for (const [key, label] of [['starts_at', 'Scheduled start'], ['ends_at', 'Planned end'], ['departed_at', 'Departure recorded'], ['completed_at', 'Completion / cancellation recorded'], ['time_in', 'Time in'], ['time_out', 'Time out'], ['created_at', 'Created'], ['decided_at', 'Decision recorded']]) {
      if (record[key]) fields.push([label, dateTime(record[key])]);
    }
    details(grid, fields);
    if (document.body.dataset.role === 'admin') body.append(button('Change history', async () => { const { showRecordAudit } = await import('../components/record-audit.js'); await showRecordAudit(id); }));
    // Older generic cancellation notifications still open the dispatch. Include its approval context.
    if (params.get('kind') === 'dispatch' && record.status === 'Cancelled') {
      const { rows } = await list('cancellation_requests', { filters: [['eq', 'dispatch_id', id], ['eq', 'status', 'Approved']], order: 'decided_at', pageSize: 1 });
      if (rows[0]) {
        const approval = el('div', 'callout');
        approval.append(el('strong', '', `Cancellation request approved · ${record.code}`));
        const context = el('div', 'detail-grid');
        details(context, [['Reason', rows[0].reason], ['Driver explanation', rows[0].explanation], ['Admin note', rows[0].decision_note], ['Approved at', dateTime(rows[0].decided_at)]]);
        approval.append(context); body.append(approval);
      }
    }
    body.append(grid, el('p', 'muted', 'This summary refers only to the record above. Close it to return to the page.'), button('Close', () => dialog.close()));
    dialog.append(body);
    document.body.append(dialog);
    const previous = document.activeElement;
    dialog.addEventListener('close', () => {
      document.body.classList.remove('locked');
      dialog.remove();
      previous?.focus();
    });
    showDialog(dialog, { dismissOnBackdrop: true });
  } catch (error) {
    toast(errorMessage(error), true);
  }
}
