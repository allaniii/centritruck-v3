import { localDay } from './format.js';

const dayMs = 86400000;
export function operationPeriod(period, now = new Date()) {
  if (!['week', 'month', 'year'].includes(period)) throw new Error('Unknown chart period.');
  const today = localDay(now);
  const anchor = new Date(`${today}T00:00:00+08:00`);
  const buckets = [];
  if (period === 'year') {
    const [year, month] = today.split('-').map(Number);
    for (let offset = 11; offset >= 0; offset--) {
      const value = new Date(Date.UTC(year, month - 1 - offset, 1));
      const key = value.toISOString().slice(0, 7);
      buckets.push({ key, day: `${key}-01`, label: new Intl.DateTimeFormat('en', { timeZone: 'UTC', month: 'short', year: '2-digit' }).format(value), trips: 0 });
    }
  } else {
    const days = period === 'week' ? 7 : 30;
    for (let offset = days - 1; offset >= 0; offset--) {
      const value = new Date(anchor.getTime() - offset * dayMs);
      const key = localDay(value);
      buckets.push({ key, day: key, label: new Intl.DateTimeFormat('en', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' }).format(value), trips: 0 });
    }
  }
  return {
    buckets,
    from: `${buckets[0].day}T00:00:00+08:00`,
    to: new Date(anchor.getTime() + dayMs).toISOString(),
    description: period === 'year' ? 'the last 12 months through today' : `the last ${period === 'week' ? 7 : 30} days`,
  };
}

export function aggregateOperations(rows, period, now = new Date()) {
  const range = operationPeriod(period, now);
  const buckets = new Map(range.buckets.map((bucket) => [bucket.key, bucket]));
  const from = Date.parse(range.from), to = Date.parse(range.to);
  for (const row of rows) {
    const instant = Date.parse(row.starts_at);
    if (row.status === 'Cancelled' || !Number.isFinite(instant) || instant < from || instant >= to) continue;
    const day = localDay(row.starts_at);
    const bucket = buckets.get(period === 'year' ? day.slice(0, 7) : day);
    if (bucket) bucket.trips++;
  }
  return range;
}
