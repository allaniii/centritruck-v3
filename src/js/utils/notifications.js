// @ts-check

/** @typedef {'info' | 'warning' | 'success'} NotificationType */
/** @typedef {'dispatch' | 'attendance' | 'reports' | 'maintenance' | 'cancellation'} NotificationKind */
/**
 * @typedef {Object} Notification
 * @property {string} id
 * @property {string} title Primary event label.
 * @property {string} body Concise event summary.
 * @property {string} backgroundContext Reason or backstory captured at event time.
 * @property {string} tidbit Short metadata highlight.
 * @property {string | null} timestamp ISO timestamp; null for invalid legacy data.
 * @property {NotificationType} type
 * @property {NotificationKind | null} kind
 * @property {string | null} recordId
 * @property {boolean} unread
 */

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** @type {Record<NotificationKind, string>} */
const labels = { dispatch: 'Dispatch', attendance: 'Attendance', reports: 'Maintenance report', maintenance: 'Vehicle maintenance', cancellation: 'Cancellation request' };

/** @param {unknown} value @param {number} limit */
function text(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

/** @param {unknown} value @returns {string | null} */
function timestamp(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) ? instant.toISOString() : null;
}

/** Normalize database rows at the boundary; never trust transport field types.
 * @param {unknown} value
 * @returns {Notification}
 */
export function parseNotification(value) {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid notification');
  const row = /** @type {Record<string, unknown>} */ (value);
  if (typeof row.id !== 'string' || !uuid.test(row.id)) throw new TypeError('Invalid notification ID');
  const kind = typeof row.kind === 'string' && Object.hasOwn(labels, row.kind)
    ? /** @type {NotificationKind} */ (row.kind) : null;
  return {
    id: row.id,
    title: text(row.title, 240) || 'Notification',
    body: text(row.body, 600),
    backgroundContext: text(row.backgroundContext ?? row.background_context, 600),
    tidbit: text(row.tidbit, 100) || (kind ? labels[kind] : 'Update'),
    timestamp: timestamp(row.timestamp ?? row.created_at),
    type: row.type === 'warning' || row.type === 'success' ? row.type : 'info',
    kind,
    recordId: typeof row.record_id === 'string' && uuid.test(row.record_id) ? row.record_id : null,
    unread: !timestamp(row.read_at),
  };
}
