export const TZ = 'Asia/Manila';
export function dateTime(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: TZ,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
export function date(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-PH', { timeZone: TZ, dateStyle: 'medium' }).format(
    new Date(value.length === 10 ? `${value}T00:00:00+08:00` : value),
  );
}
export function time(value) {
  return value
    ? new Intl.DateTimeFormat('en-PH', { timeZone: TZ, timeStyle: 'short' }).format(new Date(value))
    : '—';
}
export function localDay(value = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}
export function localInput(value) {
  return value ? new Date(new Date(value).getTime() + 8 * 3600000).toISOString().slice(0, 16) : '';
}
export function toInstant(value) {
  return value ? new Date(`${value}:00+08:00`).toISOString() : null;
}
export function hours(value) {
  if (value === null || value === undefined) return '—';
  const minutes = Math.max(0, Math.round(Number(value) * 60));
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
export function money(value) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: Number(value) % 1 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(value || 0);
}
export function percent(n, total) {
  return total ? `${Math.round((n / total) * 100)}%` : '—';
}
export function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export function downloadCSV(name, columns, rows) {
  const csv =
    '\ufeff' +
    [
      columns.map((c) => c.label),
      ...rows.map((row) =>
        columns.map((c) => (typeof c.value === 'function' ? c.value(row) : row[c.key])),
      ),
    ]
      .map((row) => row.map(csvCell).join(','))
      .join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const terminalStatuses = ['Delivered', 'Cancelled'];
export function isNetworkError(error) {
  return (error?.name === 'AuthRetryableFetchError' && error.status === 0)
    || /Failed to fetch|NetworkError|\bLoad failed/i.test(error?.message || '');
}
export function errorMessage(error) {
  const message = error?.message || 'Something went wrong. Please try again.';
  if (/JWT|token.*expired/i.test(message)) return 'Your session expired. Please sign in again.';
  if (/duplicate key/i.test(message))
    return 'This identifier or record already exists. Use a different value.';
  if (isNetworkError(error))
    return 'Connection lost. Your input is preserved. Reconnect and retry.';
  return message;
}
