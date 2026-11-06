import { operationPeriod } from './operations.js';

export const activityDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const activityTimes = ['00–04', '04–08', '08–12', '12–16', '16–20', '20–24'];

// Recorded time on a trip includes delivery stops. Merge overlaps so a driver
// cannot accumulate more than four hours in a four-hour tile.
export function aggregateActivity(rows, now = new Date(), { fleet = false, scopeLabel = '' } = {}) {
  const range = operationPeriod('week', now);
  const from = Date.parse(range.from), to = Date.parse(range.to);
  const minutes = Array.from({ length: 6 }, () => Array(7).fill(0));
  const dates = Array.from({ length: 7 }, () => []);
  for (let instant = from; instant < to; instant += 86400000) {
    const manila = new Date(instant + 8 * 60 * 60 * 1000);
    dates[(manila.getUTCDay() + 6) % 7].push(manila.toISOString().slice(0, 10));
  }
  const intervals = new Map();
  for (const row of rows) {
    const departure = Date.parse(row.departed_at);
    const ongoing = ['On the Way', 'Not Yet Delivered'].includes(row.status) && row.completed_at == null;
    const completion = ongoing ? now.getTime() : Date.parse(row.completed_at);
    if (!Number.isFinite(departure) || !Number.isFinite(completion)) continue;
    const start = Math.max(from, departure);
    const end = Math.min(to, now.getTime(), completion);
    if (start < end) {
      const driver = row.driver_id || '';
      if (!intervals.has(driver)) intervals.set(driver, []);
      intervals.get(driver).push([start, end]);
    }
  }
  const merged = [];
  for (const driverIntervals of intervals.values()) {
    driverIntervals.sort((a, b) => a[0] - b[0]);
    const driverMerged = [];
    for (const [start, end] of driverIntervals) {
      const previous = driverMerged.at(-1);
      if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
      else driverMerged.push([start, end]);
    }
    merged.push(...driverMerged);
  }
  const offset = 8 * 3600000, window = 4 * 3600000;
  for (const [start, end] of merged) {
    for (let cursor = start; cursor < end;) {
      const manila = new Date(cursor + offset);
      const next = Math.min(end, (Math.floor((cursor + offset) / window) + 1) * window - offset);
      minutes[Math.floor(manila.getUTCHours() / 4)][(manila.getUTCDay() + 6) % 7] += (next - cursor) / 60000;
      cursor = next;
    }
  }
  return { minutes, dates, fleet, scopeLabel, description: range.description, totalMinutes: minutes.flat().reduce((a, b) => a + b, 0) };
}

export const activityLevels = ['0', '≤1h', '≤2h', '≤3h', '≤4h'];
export function activityLevel(minutes) {
  return minutes <= 0 ? 0 : minutes <= 60 ? 1 : minutes <= 120 ? 2 : minutes <= 180 ? 3 : 4;
}

export function activityDuration(minutes) {
  if (minutes > 0 && minutes < 1) return '<1m';
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60), remainder = rounded % 60;
  return hours ? `${hours}h${remainder ? ` ${remainder}m` : ''}` : `${remainder}m`;
}

export function activityDateLabel(day) {
  const value = new Date(`${day}T00:00:00Z`);
  return `${new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(value)}. ${value.getUTCDate()}`;
}
