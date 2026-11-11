// @ts-check
import { list } from './api.js';
import { parseNotification } from '../utils/notifications.js';

/**
 * @typedef {import('../utils/notifications.js').Notification} Notification
 * @typedef {{id: string, role: 'admin' | 'driver'}} NotificationProfile
 * @typedef {{items: Notification[], unreadCount: number}} NotificationFeed
 */

/** Two bounded requests regardless of inbox size; RLS remains authoritative.
 * @param {NotificationProfile} profile
 * @param {typeof list} [loadRows]
 * @returns {Promise<NotificationFeed>}
 */
export async function fetchNotifications(profile, loadRows = list) {
  if (!profile?.id || !['admin', 'driver'].includes(profile.role)) throw new Error('Sign in to view notifications.');
  /** @type {Array<[string, string, unknown]>} */
  const filters = [['eq', 'recipient_id', profile.id]];
  const [latest, unread] = await Promise.all([
    loadRows('notifications', { pageSize: 30, filters }),
    loadRows('notifications', { pageSize: 1, select: 'id', filters: [...filters, ['is', 'read_at', null]] }),
  ]);
  if (!Array.isArray(latest.rows) || typeof unread.count !== 'number' || !Number.isSafeInteger(unread.count) || unread.count < 0)
    throw new Error('Could not load notifications. Please retry.');
  return { items: latest.rows.map(parseNotification), unreadCount: unread.count };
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
