import { operationPeriod } from './operations.js';

export const activityDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const activityTimes = ['00–04', '04–08', '08–12', '12–16', '16–20', '20–24'];

// Aggregate scheduled starts, not inferred GPS movement or fabricated live activity.
export function aggregateActivity(rows, period, now = new Date()) {
  const range = operationPeriod(period, now);
  const from = Date.parse(range.from), to = Date.parse(range.to);
  const counts = Array.from({ length: 6 }, () => Array(7).fill(0));
  for (const row of rows) {
    const instant = Date.parse(row.starts_at);
    if (row.status === 'Cancelled' || !Number.isFinite(instant) || instant < from || instant >= to) continue;
    const manila = new Date(instant + 8 * 60 * 60 * 1000);
    counts[Math.floor(manila.getUTCHours() / 4)][(manila.getUTCDay() + 6) % 7]++;
  }
  return { counts, description: range.description, total: counts.flat().reduce((a, b) => a + b, 0) };
}
