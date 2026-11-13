import { el, button, badge, showDialog, handleForm, toast } from './ui.js';
import { dataTable } from './table.js';
import { list, command } from '../services/api.js';
import { dateTime } from '../utils/format.js';
import { viewMaintenancePhoto } from './maintenance-workflow.js';

export function cancellationReview(target, refresh) {
  const heading = el('div', 'card-head');
  heading.append(el('h2', '', 'Cancellation Requests'));
  const label = el('label', '', 'Show ');
  const filter = el('select');
  filter.append(new Option('Awaiting review', 'Pending'), new Option('All requests', ''));
  label.append(filter); heading.append(label);
  const records = el('div');
  target.replaceChildren(heading, records);
  const dialog = el('dialog', 'dialog');
  dialog.setAttribute('aria-labelledby', 'cancellation-review-title');
  dialog.innerHTML = `<div class="dialog-head"><h2 id="cancellation-review-title">Review Cancellation</h2><button type="button" class="icon-button" aria-label="Close review">×</button></div>
    <div class="dialog-body"><div id="cancellation-review-context"></div><form id="cancellation-review-form"><input name="id" type="hidden" />
    <label>Decision<select name="status" required><option value="">Choose decision</option><option value="Approved">Approve cancellation</option><option value="Declined">Decline request</option></select></label>
    <label>Decision note<textarea name="decision_note" minlength="3" maxlength="4000" required></textarea></label><p class="form-message" role="alert"></p>
    <div class="dialog-footer"><button type="submit" class="button primary">Confirm Decision</button></div></form></div>`;
  document.body.append(dialog);
  dialog.querySelector('.icon-button').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { document.body.classList.remove('locked'); dialog._returnFocus?.focus(); });
  const form = dialog.querySelector('form');
  handleForm(form, (data, key) => command('cancellation_review', data, key), async () => {
    dialog.close(); toast('Cancellation decision recorded.', false, 'success'); await refresh();
  }, { notifySuccess: false });
  async function review(row) {
    const { rows } = await list('dispatch_overview', { filters: [['eq', 'id', row.dispatch_id]], pageSize: 1 });
    const trip = rows[0];
    const context = dialog.querySelector('#cancellation-review-context');
    context.replaceChildren(el('strong', '', `${row.dispatch_code} · ${row.driver_name}`), el('p', '', `${row.truck_code} · ${row.plate} · ${trip?.status || 'Unavailable'}`), el('p', '', `${row.reason}: ${row.explanation}`));
    if (row.report_id) {
      const report = (await list('report_overview', { filters: [['eq', 'id', row.report_id]], pageSize: 1 })).rows[0];
      if (report) {
        context.append(el('p', '', `${report.code} · ${report.category} · ${report.status}`), el('p', 'muted', report.description));
        if (report.image_path) context.append(button('View maintenance photo', () => viewMaintenancePhoto(report)));
      }
    }
    context.append(el('p', 'muted', 'Approval cancels this delivery. Assess truck availability separately in Maintenance.'));
    form.reset(); form.elements.id.value = row.id; form.dataset.requestId = crypto.randomUUID();
    form.querySelector('.form-message').textContent = '';
    showDialog(dialog);
  }
  const table = dataTable(records, {
    table: 'cancellation_requests', pageSize: 5,
    options: () => ({ order: 'created_at', ascending: filter.value === 'Pending', filters: filter.value ? [['eq', 'status', filter.value]] : [] }),
    columns: [
      { label: 'Delivery', render: row => { const node = el('div'); node.append(el('strong', '', row.dispatch_code), el('p', 'muted', `${row.driver_name} · ${row.truck_code} · ${row.plate}`)); return node; } },
      { label: 'Request', render: row => { const node = el('div'); node.append(el('strong', '', row.reason), el('p', '', row.explanation)); if (row.decision_note) node.append(el('p', 'muted', row.decision_note)); return node; } },
      { label: 'Submitted', key: 'created_at', render: row => dateTime(row.created_at) },
      { label: 'Status', key: 'status', render: row => badge(row.status) },
      { label: 'Actions', render: row => row.status === 'Pending' ? button('Review', () => review(row)) : 'Recorded' },
    ],
  });
  filter.onchange = () => { void table.load(true).catch(() => {}); };
  return table;
}
