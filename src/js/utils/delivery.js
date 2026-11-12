export const deliveryStatus = status => ['On the Way', 'Not Yet Delivered'].includes(status) ? 'On Route' : status;
export function selectDriverDeliveries(rows, now = new Date()) {
  const ordered = [...rows].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const scheduled = ordered.filter(row => row.status === 'Scheduled');
  const activeDelivery = ordered.find(row => ['On the Way', 'Not Yet Delivered'].includes(row.status));
  const delivery = activeDelivery || scheduled.find(row => Date.parse(row.ends_at) > now.getTime()) || scheduled[0];
  return { delivery, activeDelivery, scheduled, upcoming: scheduled.filter(row => row.id !== delivery?.id) };
}
export function deliveryActions(delivery, activeId, now = new Date(), pendingCancellation = false) {
  if (!delivery) return { canStart: false, canFinish: false, reason: 'No trip is available to update.' };
  const running = ['On the Way', 'Not Yet Delivered'].includes(delivery.status);
  if (running && (!activeId || delivery.id === activeId)) return { canStart: false, canFinish: true, reason: 'This trip is On Route. Confirm Delivered when the delivery is complete.' };
  if (delivery.status !== 'Scheduled') return { canStart: false, canFinish: false, reason: 'This trip is closed. Its milestone history is preserved.' };
  if (pendingCancellation) return { canStart: false, canFinish: false, reason: 'Cancellation review is pending or loading. Withdraw the request or wait for the administrator decision before starting this trip.' };
  if (activeId && delivery.id !== activeId) return { canStart: false, canFinish: false, reason: 'Another trip is On Route. Complete it before starting this schedule.' };
  const start = Date.parse(delivery.starts_at), end = Date.parse(delivery.ends_at);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { canStart: false, canFinish: false, reason: 'Ask the administrator to check this schedule’s start and planned end.' };
  if (end <= now.getTime()) return { canStart: false, canFinish: false, reason: 'This scheduled window has ended. Ask the administrator to reschedule this trip.' };
  if (start > now.getTime()) return { canStart: false, canFinish: false, reason: 'This schedule is selected. On Route becomes available at its scheduled departure time.' };
  return { canStart: true, canFinish: false, reason: 'This schedule is ready to start. Choose On Route and confirm your departure.' };
}
export function configureDeliveryForm(form, delivery, activeId, now = new Date(), pendingCancellation = false) {
  const actions = deliveryActions(delivery, activeId, now, pendingCancellation);
  for (const input of form.elements) input.disabled = !(actions.canStart || actions.canFinish);
  for (const radio of form.querySelectorAll('[name="status"]')) {
    radio.disabled = radio.value === 'On the Way' ? !actions.canStart : !actions.canFinish;
    if (radio.disabled) radio.checked = false;
  }
  const submit = form.querySelector('[type="submit"]');
  if (submit) submit.disabled = ![...form.querySelectorAll('[name="status"]')].some(input => !input.disabled);
  return actions;
}
