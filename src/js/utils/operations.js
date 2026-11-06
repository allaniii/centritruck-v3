import { localDay } from './format.js';

const dayMs = 86400000;
export function operationPeriod(period, now = new Date(), custom = {}) {
  if (!['week', 'month', 'year', 'custom'].includes(period)) throw new Error('Unknown chart period.');
  const today = localDay(now);
  const anchor = new Date(`${today}T00:00:00+08:00`);
  const buckets = [];
  let granularity = period === 'year' ? 'month' : 'day';
  let end = new Date(anchor.getTime() + dayMs).toISOString();
  let description = period === 'year' ? 'the last 12 months through today' : `the last ${period === 'week' ? 7 : 30} days`;
  if (period === 'custom') {
    const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      && Number.isFinite(Date.parse(`${value}T00:00:00+08:00`)) && localDay(`${value}T00:00:00+08:00`) === value;
    if (!validDay(custom.from) || !validDay(custom.to)) throw new Error('Choose a valid start and end date.');
    if (custom.from > custom.to) throw new Error('Start date must be on or before the end date.');
    if (custom.to > today) throw new Error('Choose dates through today or earlier.');
    const start = Date.parse(`${custom.from}T00:00:00+08:00`);
    const last = Date.parse(`${custom.to}T00:00:00+08:00`);
    end = new Date(last + dayMs).toISOString();
    granularity = (last - start) / dayMs >= 90 ? 'month' : 'day';
    if (granularity === 'month') {
      const [year, month] = custom.from.split('-').map(Number);
      for (let value = new Date(Date.UTC(year, month - 1, 1)); value.toISOString().slice(0, 10) <= custom.to; value.setUTCMonth(value.getUTCMonth() + 1)) {
        const key = value.toISOString().slice(0, 7);
        buckets.push({ key, day: `${key}-01`, label: new Intl.DateTimeFormat('en', { timeZone: 'UTC', month: 'short', year: '2-digit' }).format(value), trips: 0 });
      }
    } else {
      for (let instant = start; instant <= last; instant += dayMs) {
        const key = localDay(instant);
        buckets.push({ key, day: key, label: new Intl.DateTimeFormat('en', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' }).format(instant), trips: 0 });
      }
    }
    const label = day => new Intl.DateTimeFormat('en', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${day}T00:00:00+08:00`));
    description = `${label(custom.from)} to ${label(custom.to)}`;
  } else if (period === 'year') {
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
    granularity,
    from: `${period === 'custom' ? custom.from : buckets[0].day}T00:00:00+08:00`,
    to: end,
    description,
  };
}

export function aggregateOperations(rows, period, now = new Date(), custom = {}) {
  const range = operationPeriod(period, now, custom);
  const buckets = new Map(range.buckets.map((bucket) => [bucket.key, bucket]));
  const from = Date.parse(range.from), to = Date.parse(range.to);
  for (const row of rows) {
    const instant = Date.parse(row.completed_at);
    if (row.status !== 'Delivered' || !Number.isFinite(instant) || instant < from || instant >= to || instant > now.getTime()) continue;
    const day = localDay(row.completed_at);
    const bucket = buckets.get(range.granularity === 'month' ? day.slice(0, 7) : day);
    if (bucket) bucket.trips++;
  }
  return range;
}
