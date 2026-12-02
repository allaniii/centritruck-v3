export const deliveryStatus = status => ['On the Way', 'Not Yet Delivered'].includes(status) ? 'On Route' : status;
export function selectDriverDeliveries(rows, now = new Date()) {
  const ordered = [...rows].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const scheduled = ordered.filter(row => row.status === 'Scheduled');
  const activeDelivery = ordered.find(row => ['On the Way', 'Not Yet Delivered'].includes(row.status));
  const delivery = activeDelivery || scheduled.find(row => Date.parse(row.ends_at) > now.getTime()) || scheduled[0];
  return { delivery, activeDelivery, scheduled, upcoming: scheduled.filter(row => row.id !== delivery?.id) };
}
export function deliveryActions(delivery, activeId, now = new Date(), pendingCancellation = false, blockReason = '') {
  if (!delivery) return { canStart: false, canFinish: false, reason: 'No trip is available to update.' };
  const running = ['On the Way', 'Not Yet Delivered'].includes(delivery.status);
  if (running && (!activeId || delivery.id === activeId)) return { canStart: false, canFinish: true, reason: 'This trip is On Route. Choose Delivered to add a proof-of-delivery photo and confirm.' };
  if (delivery.status !== 'Scheduled') return { canStart: false, canFinish: false, reason: 'This trip is closed. Its milestone history is preserved.' };
  if (pendingCancellation) return { canStart: false, canFinish: false, reason: 'Cancellation review is pending or loading. Withdraw the request or wait for the administrator decision before starting this trip.' };
  if (activeId && delivery.id !== activeId) return { canStart: false, canFinish: false, reason: 'Another trip is On Route. Complete it before starting this schedule.' };
  if (blockReason) return { canStart: false, canFinish: false, reason: blockReason };
  const start = Date.parse(delivery.starts_at), end = Date.parse(delivery.ends_at);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { canStart: false, canFinish: false, reason: 'Ask the administrator to check this schedule’s start and planned end.' };
  if (end <= now.getTime()) return { canStart: false, canFinish: false, reason: 'This scheduled window has ended. Ask the administrator to reschedule this trip.' };
  if (start > now.getTime()) return { canStart: false, canFinish: false, reason: 'This schedule is selected. On Route becomes available at its scheduled departure time.' };
  return { canStart: true, canFinish: false, reason: 'This schedule is ready to start. Choose On Route and confirm your departure.' };
}
export function configureDeliveryForm(form, delivery, activeId, now = new Date(), pendingCancellation = false, blockReason = '') {
  const actions = deliveryActions(delivery, activeId, now, pendingCancellation, blockReason);
  for (const input of form.elements) input.disabled = !(actions.canStart || actions.canFinish);
  for (const radio of form.querySelectorAll('[name="status"]')) {
    radio.disabled = radio.value === 'On the Way' ? !actions.canStart : !actions.canFinish;
    if (radio.disabled) radio.checked = false;
  }
  const submit = form.querySelector('[type="submit"]');
  if (submit) submit.disabled = ![...form.querySelectorAll('[name="status"]')].some(input => !input.disabled);
  return actions;
}
import { localDay } from './format.js';

export function departureBlockReason(delivery, truck, driver, now = new Date()) {
  if (!delivery || delivery.status !== 'Scheduled') return '';
  const selectedTruck = truck?.id === delivery.truck_id ? truck : null;
  if (selectedTruck && ['Out of Service', 'Under Maintenance', 'Archived'].includes(selectedTruck.status))
    return `This truck is ${selectedTruck.status.toLowerCase()}. Contact the administrator before departure.`;
  const end = Date.parse(delivery.ends_at);
  const endDay = localDay(new Date(Math.max(Number.isFinite(end) ? end : now.getTime(), now.getTime())));
  if (driver?.license_expiry && driver.license_expiry < endDay) return 'Your licence expires before this trip ends. Contact the administrator to update the document or reassign this trip.';
  if (selectedTruck?.registration_expiry && selectedTruck.registration_expiry < endDay) return 'Vehicle registration expires before this trip ends. Contact the administrator before departure.';
  return '';
}
