// @ts-check
import { el } from './ui.js';
import { appUrl } from '../config.js';
import { dateTime } from '../utils/format.js';

/** @typedef {import('../utils/notifications.js').Notification} Notification */
/** @typedef {import('../services/notifications.js').NotificationProfile} NotificationProfile */

/** @param {Notification} notification @param {NotificationProfile} profile */
function recordHref(notification, profile) {
  if (!notification.kind || !notification.recordId) return null;
  const path = ['dispatch', 'cancellation'].includes(notification.kind) ? (profile.role === 'admin' ? 'dispatch' : 'delivery-status')
    : notification.kind === 'attendance' ? 'attendance' : 'maintenance';
  const query = new URLSearchParams({ record: notification.recordId, kind: notification.kind });
  return appUrl(`${profile.role}/${path}.html?${query}`);
}

/** Pure DOM rendering: API/navigation effects are provided by the caller.
 * @param {Notification} notification
 * @param {NotificationProfile} profile
 * @param {(notification: Notification, href: string | null) => Promise<void>} onOpen
 * @returns {HTMLElement}
 */
export function renderNotification(notification, profile, onOpen) {
  const card = el('article', `notification-card${notification.unread ? ' unread' : ''}`);
  card.tabIndex = -1;
  card.dataset.notificationId = notification.id;
  card.dataset.type = notification.type;
  const heading = el('h3', 'notification-title', notification.title);
  const status = el('span', 'notification-type', { info: 'Info', warning: 'Warning', success: 'Success' }[notification.type]);
  const header = el('div', 'notification-heading');
  header.append(heading, status);
  card.append(header);
  if (notification.body) card.append(el('p', 'notification-body', notification.body));
  const controls = el('div', 'notification-card-actions');
  if (notification.backgroundContext) {
    const context = el('details', 'notification-context');
    if (notification.kind === 'cancellation') context.open = true;
    context.append(el('summary', '', 'Background context'), el('p', '', notification.backgroundContext));
    controls.append(context);
  }
  const metadata = el('div', 'notification-metadata');
  metadata.append(el('span', 'notification-tidbit', notification.tidbit));
  const time = el('time', 'notification-time', notification.timestamp ? dateTime(notification.timestamp) : 'Time unavailable');
  if (notification.timestamp) time.setAttribute('datetime', notification.timestamp);
  metadata.append(time);
  if (notification.unread) metadata.append(el('span', 'notification-unread', 'Unread'));
  const href = recordHref(notification, profile);
  const action = /** @type {HTMLElement} */ (el(href ? 'a' : 'button', 'notification-open', href ? (notification.kind === 'cancellation' ? 'View cancellation request' : 'View record') : 'Mark as read'));
  if (href) action.setAttribute('href', href);
  else action.setAttribute('type', 'button');
  action.setAttribute('aria-label', (href ? 'View record: ' : 'Mark as read: ') + notification.title);
  let pending = false;
  action.addEventListener('click', async (event) => {
    // Modified link clicks retain the browser's open-in-new-tab behavior.
    if (href && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) return;
    event.preventDefault();
    if (pending) return;
    pending = true;
    action.setAttribute('aria-busy', 'true');
    action.setAttribute('aria-disabled', 'true');
    try {
      await onOpen(notification, href);
      card.classList.remove('unread');
      card.querySelector('.notification-unread')?.remove();
      if (!href) action.remove();
      card.querySelector('.notification-error')?.remove();
    } catch {
      let error = card.querySelector('.notification-error');
      if (!error) {
        error = el('p', 'notification-error');
        error.setAttribute('role', 'alert');
        card.append(error);
      }
      error.textContent = 'Could not mark this notification read. Please try again.';
    } finally {
      pending = false;
      action.removeAttribute('aria-busy');
      action.removeAttribute('aria-disabled');
    }
  });
  if (href || notification.unread) controls.append(action);
  if (controls.childElementCount) card.append(controls);
  card.append(metadata);
  return card;
}

/** @param {HTMLElement} target @param {Notification[]} items @param {NotificationProfile} profile
 * @param {(notification: Notification, href: string | null) => Promise<void>} onOpen */
export function renderNotificationList(target, items, profile, onOpen) {
  // Preserve expanded details and keyboard focus across realtime reconciliation.
  const expanded = new Set([...target.querySelectorAll('.notification-card')]
    .filter(card => card.querySelector('details')?.hasAttribute('open')).map(card => /** @type {HTMLElement} */ (card).dataset.notificationId));
  const focused = target.contains(document.activeElement) ? document.activeElement : null;
  const focusedId = /** @type {HTMLElement | null} */ (focused?.closest('.notification-card'))?.dataset.notificationId;
  const focusSelector = focused?.matches('summary') ? 'summary' : focused?.matches('.notification-open') ? '.notification-open' : null;
  const fragment = document.createDocumentFragment();
  if (!items.length) fragment.append(el('p', 'muted', 'You have no notifications.'));
  for (const notification of items) {
    const card = renderNotification(notification, profile, onOpen);
    if (expanded.has(notification.id)) card.querySelector('details')?.setAttribute('open', '');
    fragment.append(card);
  }
  target.replaceChildren(fragment);
  if (focusedId) {
    const card = /** @type {HTMLElement | undefined} */ ([...target.querySelectorAll('.notification-card')]
      .find(card => /** @type {HTMLElement} */ (card).dataset.notificationId === focusedId));
    const control = /** @type {HTMLElement | null} */ (focusSelector ? card?.querySelector(focusSelector) || null : null);
    if (!card) target.tabIndex = -1;
    (control || card || target).focus();
  }
}
