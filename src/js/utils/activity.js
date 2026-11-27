import { localDay } from './format.js';

export const activityDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const activityTimes = ['00–04', '04–08', '08–12', '12–16', '16–20', '20–24'];
const dayLength = 24 * 3600000;

export function activityWeek(now) {
  const today = new Date(`${localDay(now)}T00:00:00Z`);
  const sunday = today.getTime() - today.getUTCDay() * dayLength;
  const dateAt = index => new Date(sunday + index * dayLength).toISOString().slice(0, 10);
  const dates = activityDays.map((_, index) => dateAt(index));
  return {
    dates,
    from: `${dates[0]}T00:00:00+08:00`,
    to: `${dateAt(dates.length)}T00:00:00+08:00`,
  };
}

// Recorded time on a trip includes delivery stops. Merge overlaps so a driver
// cannot accumulate more than four hours in a four-hour tile.
export function aggregateActivity(rows, now = new Date(), { fleet = false, scopeLabel = '' } = {}) {
  const week = activityWeek(now);
  const from = Date.parse(week.from), to = Date.parse(week.to);
  const { dates } = week;
  const minutes = activityTimes.map(() => Array(dates.length).fill(0));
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
      const column = Math.floor((cursor - from) / dayLength);
      minutes[Math.floor(manila.getUTCHours() / 4)][column] += (next - cursor) / 60000;
      cursor = next;
    }
  }
  return { minutes, dates, fleet, scopeLabel, description: 'the current week', totalMinutes: minutes.flat().reduce((a, b) => a + b, 0) };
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
