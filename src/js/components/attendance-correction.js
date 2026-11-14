import { el, button, handleForm, showDialog, fillForm } from './ui.js';
import { command } from '../services/api.js';
import { dateTime, localInput, toInstant } from '../utils/format.js';
import { showRecordAudit } from './record-audit.js';

export function correctAttendance(row, refresh) {
  const dialog = el('dialog', 'dialog');
  dialog.setAttribute('aria-label', 'Correct attendance');
  dialog.innerHTML = `<div class="dialog-body"><h2>Correct attendance</h2><p class="correction-context"></p>
    <form><label>Time in (Manila)<input name="time_in" type="datetime-local" required /></label>
    <label>Time out (Manila)<input name="time_out" type="datetime-local" /></label>
    <p class="muted">Leave time out blank only if the shift is still open. Original times and your reason are retained in change history.</p>
    <label>Reason for correction<textarea name="reason" minlength="5" maxlength="4000" required></textarea></label>
    <p class="form-message" role="alert"></p><div class="dialog-footer"><button type="submit" class="button primary">Save Correction</button></div></form></div>`;
  const body = dialog.querySelector('.dialog-body');
  body.querySelector('.correction-context').textContent = `${row.driver_name} · ${dateTime(row.time_in)}`;
  const form = dialog.querySelector('form');
  fillForm(form, { time_in: localInput(row.time_in), time_out: row.time_out ? localInput(row.time_out) : '' });
  body.append(button('Change history', () => showRecordAudit(row.id)), button('Close', () => dialog.close()));
  handleForm(form, (data, key) => command('attendance_correct', {
    id: row.id, time_in: data.time_in === localInput(row.time_in) ? row.time_in : toInstant(data.time_in),
    time_out: data.time_out ? (row.time_out && data.time_out === localInput(row.time_out) ? row.time_out : toInstant(data.time_out)) : null,
    expected_time_in: row.time_in, expected_time_out: row.time_out, reason: data.reason,
  }, key), async () => { dialog.close(); await refresh(); });
  document.body.append(dialog);
  dialog.addEventListener('close', () => { document.body.classList.remove('locked'); dialog._returnFocus?.focus(); dialog.remove(); });
  showDialog(dialog);
}
