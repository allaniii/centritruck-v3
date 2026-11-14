import { localDay } from '../utils/format.js';

export function maintenanceInterval(day, original = {}) {
  // Keep legacy times when only updating details/status on the same date.
  if (original.starts_at && original.ends_at && localDay(original.starts_at) === day) {
    return { starts_at: original.starts_at, ends_at: original.ends_at };
  }
  const start = new Date(`${day}T00:00:00+08:00`);
  return {
    starts_at: start.toISOString(),
    ends_at: new Date(start.getTime() + 86400000).toISOString(),
  };
}

export function configureServiceActions(dialog, row = {}) {
  const status = row.status || 'Scheduled';
  const closed = ['Completed', 'Cancelled'].includes(status);
  dialog.querySelector('#service-current-status').textContent = `Status: ${status}`;
  dialog.querySelector('#save-service').disabled = closed;
  for (const control of dialog.querySelectorAll('#service-dialog-form input, #service-dialog-form select, #service-dialog-form textarea')) {
    control.disabled = closed;
  }
  for (const button of dialog.querySelectorAll('[data-service-status]')) {
    const next = button.dataset.serviceStatus;
    button.disabled = closed || next === status ||
      (next === 'In Progress' && row.starts_at && new Date(row.starts_at) > new Date()) ||
      (!row.id && ['Completed', 'Cancelled'].includes(next)) ||
      (status === 'In Progress' && next === 'Scheduled');
    button.title = next === 'In Progress' && row.starts_at && new Date(row.starts_at) > new Date()
      ? 'Reschedule maintenance before starting it earlier.' : '';
  }
}
