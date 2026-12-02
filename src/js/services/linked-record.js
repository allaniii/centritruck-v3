import { one, list } from './api.js';
import { el, button, details, showDialog, toast } from '../components/ui.js';
import { dateTime, errorMessage } from '../utils/format.js';
import { viewDeliveryProof } from '../components/delivery-proof.js';

// A notification resolves its exact record through the same RLS-protected views as the page.
const sources = {
  dispatch: ['dispatch_overview', 'Dispatch'],
  attendance: ['attendance_overview', 'Attendance'],
  reports: ['report_overview', 'Maintenance report'],
  maintenance: ['service_overview', 'Maintenance service'],
  cancellation: ['cancellation_requests', 'Cancellation request'],
};
const longFields = new Set(['explanation', 'decision_note', 'vehicle_note', 'description', 'action_taken', 'notes']);

function recordDetails(fields) {
  const grid = el('div', 'record-summary-fields');
  details(grid, fields);
  fields.forEach(([, value, wide], index) => {
    if (wide && value) grid.children[index].classList.add('record-summary-field-wide');
  });
  return grid;
}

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
    const title = `${source[1]} ${record.code || record.dispatch_code || ''}`.trim();
    const dialog = el('dialog', 'dialog record-summary-dialog');
    dialog.setAttribute('aria-label', title);
    const header = el('div', 'dialog-head record-summary-head');
    const close = button('Close', () => dialog.close(), 'record-summary-close');
    close.setAttribute('autofocus', '');
    header.append(el('h2', '', title), close);
    if (document.body.dataset.role === 'admin') {
      header.append(button('Change history', async () => {
        const { showRecordAudit } = await import('../components/record-audit.js');
        await showRecordAudit(id);
      }, 'record-summary-history'));
    }
    const body = el('div', 'dialog-body record-summary-body');
    const fields = [
      ['driver_name', 'Driver'], ['truck_code', 'Truck'], ['plate', 'Plate'],
      ['status', 'Status'], ['origin', 'Origin'], ['pickup', 'Pickup'], ['destination', 'Destination'],
      ['reason', 'Cancellation reason'], ['explanation', 'Driver explanation'], ['decision_note', 'Admin / outcome note'],
      ['vehicle_disposition', 'Vehicle availability decision'], ['vehicle_note', 'Vehicle assessment'],
      ['area', 'Coding area'], ['category', 'Issue'], ['service_type', 'Service'],
      ['priority', 'Priority'], ['description', 'Description'], ['action_taken', 'Action taken'],
      ['notes', 'Notes'], ['mechanic', 'Mechanic'],
    ].filter(([key]) => record[key] != null).map(([key, label]) => [label, record[key], longFields.has(key)]);
    for (const [key, label] of [['starts_at', 'Scheduled start'], ['ends_at', 'Planned end'], ['departed_at', 'Departure recorded'], ['completed_at', 'Completion / cancellation recorded'], ['time_in', 'Time in'], ['time_out', 'Time out'], ['created_at', 'Created'], ['decided_at', 'Decision recorded']]) {
      if (record[key]) fields.push([label, dateTime(record[key])]);
    }
    body.append(recordDetails(fields));
    if (record.proof_image_path) body.append(button('View proof photo', () => viewDeliveryProof(record)));
    // Older generic cancellation notifications still open the dispatch. Include its approval context.
    if (params.get('kind') === 'dispatch' && record.status === 'Cancelled') {
      const { rows } = await list('cancellation_requests', { filters: [['eq', 'dispatch_id', id], ['eq', 'status', 'Approved']], order: 'decided_at', pageSize: 1 });
      if (rows[0]) {
        const approval = el('div', 'callout record-summary-approval');
        approval.append(el('strong', '', `Cancellation request approved · ${record.code}`));
        approval.append(recordDetails([
          ['Reason', rows[0].reason], ['Approved at', dateTime(rows[0].decided_at)],
          ['Driver explanation', rows[0].explanation, true], ['Admin note', rows[0].decision_note, true],
        ]));
        body.append(approval);
      }
    }
    dialog.append(header, body);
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
