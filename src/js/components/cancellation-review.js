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
    <fieldset id="vehicle-assessment" hidden><legend>Vehicle assessment</legend>
    <label>After approval<select name="vehicle_disposition"><option value="">Choose vehicle availability</option><option value="Out of Service">Unavailable pending assessment</option><option value="Available">Assessed safe to remain available</option></select></label>
    <label>Assessment / next action<textarea name="vehicle_note" minlength="5" maxlength="4000"></textarea></label></fieldset>
    <label>Decision note<textarea name="decision_note" minlength="3" maxlength="4000" required></textarea></label><p class="form-message" role="alert"></p>
    <div class="dialog-footer"><button type="submit" class="button primary">Confirm Decision</button></div></form></div>`;
  document.body.append(dialog);
  dialog.querySelector('.icon-button').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { document.body.classList.remove('locked'); dialog._returnFocus?.focus(); });
  const form = dialog.querySelector('form');
  let maintenanceRelated = false;
  function assessment() {
    const needed = maintenanceRelated && form.elements.status.value === 'Approved';
    dialog.querySelector('#vehicle-assessment').hidden = !needed;
    for (const key of ['vehicle_disposition', 'vehicle_note']) {
      form.elements[key].required = needed;
      form.elements[key].disabled = !needed;
    }
  }
  form.elements.status.addEventListener('change', assessment);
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
    if (row.report_id) {
      const affected = await list('dispatch_overview', { filters: [['eq', 'truck_id', row.truck_id], ['neq', 'id', row.dispatch_id], ['in', 'status', ['Scheduled', 'On the Way', 'Not Yet Delivered']]], pageSize: 5, order: 'starts_at', ascending: true });
      context.append(el('p', 'muted', `${affected.count} other outstanding trips use this truck. Approval does not cancel or reschedule them.`));
      affected.rows.forEach(trip => context.append(el('p', '', `${trip.code} · ${dateTime(trip.starts_at)} · ${trip.destination}`)));
      const followUp = el('a', 'button', 'Review affected trips');
      followUp.href = `dispatch.html?truck=${encodeURIComponent(row.truck_id)}`;
      context.append(followUp);
    }
    context.append(el('p', 'muted', 'Approval cancels this delivery. Maintenance-related approval also records a vehicle assessment.'));
    form.reset(); form.elements.id.value = row.id; form.dataset.requestId = crypto.randomUUID();
    maintenanceRelated = Boolean(row.report_id); assessment();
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
  return { ...table, open: async id => { const result = await list('cancellation_requests', { filters: [['eq', 'id', id]], pageSize: 1 }); if (result.rows[0]?.status === 'Pending') await review(result.rows[0]); else toast('This request has already been decided or is unavailable.'); } };
}
