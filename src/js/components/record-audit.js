import { el, button, showDialog } from './ui.js';
import { exportRows } from '../services/api.js';
import { dataTable } from './table.js';
import { dateTime } from '../utils/format.js';

export function auditChanges(row) {
  const node = el('details');
  node.append(el('summary', '', 'Changes'));
  const keys = new Set([...Object.keys(row.before_data || {}), ...Object.keys(row.after_data || {})]);
  for (const key of keys) {
    const before = row.before_data?.[key], after = row.after_data?.[key];
    if (JSON.stringify(before) !== JSON.stringify(after))
      node.append(el('p', '', `${key}: ${before == null ? '—' : String(before)} → ${after == null ? '—' : String(after)}`));
  }
  if (row.reason) node.append(el('p', '', `Reason: ${row.reason}`));
  if (!row.before_data && !row.after_data) node.append(el('p', 'muted', 'Older event; field-level history was not recorded.'));
  return node;
}
export async function showRecordAudit(id) {
  const dialog = el('dialog', 'dialog');
  dialog.setAttribute('aria-label', 'Record change history');
  const body = el('div', 'dialog-body');
  body.append(el('h2', '', 'Change history'));
  const records = el('div');
  const actors = new Map();
  const users = await exportRows('profiles', { order: 'full_name', select: 'id,full_name' });
  users.forEach(user => actors.set(user.id, user.full_name));
  const table = dataTable(records, { table: 'audit_logs', options: () => ({ filters: [['eq', 'record_id', id]], order: 'created_at' }), columns: [
    { label: 'When', key: 'created_at', render: row => dateTime(row.created_at) },
    { label: 'By', render: row => actors.get(row.actor_id) || row.actor_id || 'System' },
    { label: 'Action', key: 'action' }, { label: 'Details', render: auditChanges },
  ] });
  body.append(records, button('Close', () => dialog.close())); dialog.append(body); document.body.append(dialog);
  dialog.addEventListener('close', () => { document.body.classList.remove('locked'); dialog._returnFocus?.focus(); dialog.remove(); });
  showDialog(dialog, { dismissOnBackdrop: true });
  await table.load();
}
