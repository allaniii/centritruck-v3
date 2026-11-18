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

export function serviceOpensLater(row, day = '') {
  const startsAt = day && (!row.starts_at || localDay(row.starts_at) !== day)
    ? `${day}T00:00:00+08:00` : row.starts_at;
  return new Date(startsAt) > new Date();
}

export function configureServiceActions(dialog, row = {}, day = '') {
  const status = row.status || 'Scheduled';
  const closed = ['Completed', 'Cancelled'].includes(status);
  const opensLater = status === 'Scheduled' && serviceOpensLater(row, day);
  const save = dialog.querySelector('#save-service');
  const help = dialog.querySelector('#service-action-help');
  dialog.querySelector('#service-current-status').textContent = row.id ? status : 'New service';
  help.textContent = opensLater
    ? 'To start earlier, change the scheduled date first.'
    : 'Start this service before marking it complete.';
  help.hidden = !opensLater && (!row.id || status !== 'Scheduled');
  save.textContent = row.id ? 'Save changes' : 'Schedule service';
  save.hidden = save.disabled = closed;
  save.classList.toggle('primary', !row.id || opensLater);
  for (const control of dialog.querySelectorAll('#service-dialog-form input, #service-dialog-form select, #service-dialog-form textarea')) {
    control.disabled = closed;
  }
  const nextMaintenance = dialog.querySelector('#next-maintenance-field');
  nextMaintenance.hidden = status !== 'In Progress';
  nextMaintenance.querySelector('input').disabled = nextMaintenance.hidden;
  for (const button of dialog.querySelectorAll('[data-service-status]')) {
    const next = button.dataset.serviceStatus;
    button.hidden = closed || next === status || (!row.id && next !== 'In Progress') ||
      (next === 'Completed' && status !== 'In Progress');
    button.disabled = button.hidden || (next === 'In Progress' && opensLater);
    button.classList.toggle('primary', Boolean(row.id) && !button.disabled && (
      (status === 'Scheduled' && next === 'In Progress') ||
      (status === 'In Progress' && next === 'Completed')
    ));
  }
}
