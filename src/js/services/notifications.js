// @ts-check
import { list } from './api.js';
import { parseNotification } from '../utils/notifications.js';

export const NOTIFICATION_PAGE_SIZE = 10;

/**
 * @typedef {import('../utils/notifications.js').Notification} Notification
 * @typedef {{id: string, role: 'admin' | 'driver'}} NotificationProfile
 * @typedef {{items: Notification[], unreadCount: number, total?: number, page?: number, unreadOnly?: boolean}} NotificationFeed
 */

/** Two bounded requests regardless of inbox size; RLS remains authoritative.
 * @param {NotificationProfile} profile
 * @param {typeof list} [loadRows]
 * @returns {Promise<NotificationFeed>}
 */
export async function fetchNotifications(profile, loadRows = list, { page = 0, unreadOnly = false } = {}) {
  if (!profile?.id || !['admin', 'driver'].includes(profile.role)) throw new Error('Sign in to view notifications.');
  /** @type {Array<[string, string, unknown]>} */
  const filters = [['eq', 'recipient_id', profile.id]];
  const pageFilters = filters.slice();
  if (unreadOnly) pageFilters.push(['is', 'read_at', null]);
  const [latest, unread] = await Promise.all([
    loadRows('notifications', { pageSize: NOTIFICATION_PAGE_SIZE, page, filters: pageFilters }),
    loadRows('notifications', { pageSize: 1, select: 'id', filters: [...filters, ['is', 'read_at', null]] }),
  ]);
  if (!Array.isArray(latest.rows) || typeof latest.count !== 'number' || !Number.isSafeInteger(latest.count) || latest.count < 0 || typeof unread.count !== 'number' || !Number.isSafeInteger(unread.count) || unread.count < 0)
    throw new Error('Could not load notifications. Please retry.');
  return { items: latest.rows.map(parseNotification), unreadCount: unread.count, total: latest.count, page, unreadOnly };
}

/** Ignore out-of-order responses without clearing a previously working inbox.
 * @param {(profile: NotificationProfile) => Promise<NotificationFeed>} load
 * @param {(feed: NotificationFeed, profile: NotificationProfile) => void} commit
 */
export function createNotificationLoader(load, commit) {
  let sequence = 0;
  return async (/** @type {NotificationProfile} */ profile) => {
    const request = ++sequence;
    try {
      const feed = await load(profile);
      if (request === sequence) commit(feed, profile);
    } catch (error) {
      if (request === sequence) throw error;
    }
  };
}
