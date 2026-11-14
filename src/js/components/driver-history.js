import { el, button, badge } from './ui.js';
import { dataTable, filterEvents } from './table.js';
import { openLinkedRecord } from '../services/linked-record.js';
import { dateTime } from '../utils/format.js';

export function driverHistory(target) {
  target.classList.add('card'); target.id = 'trip-request-history';
  const panel = el('details');
  panel.append(el('summary', '', 'Trip & Cancellation History'));
  const filters = el('form', 'toolbar');
  filters.innerHTML = `<label>Find a trip<input name="search" type="search" placeholder="Delivery ID, route or truck" /></label>
    <label>Status<select name="status"><option value="">All trips</option><option>Scheduled</option><option value="On the Way">On Route</option><option>Delivered</option><option>Cancelled</option></select></label>
    <label>From (scheduled date)<input name="from" type="date" /></label><label>Through<input name="to" type="date" /></label><button type="reset" class="button">Reset</button>`;
  const trips = el('div');
  const open = (kind, id) => openLinkedRecord(new URLSearchParams({ kind, record: id }));
  const table = dataTable(trips, { table: 'dispatch_overview', pageSize: 10, options: () => ({ order: 'starts_at',
    search: filters.elements.search.value, searchColumns: ['code', 'pickup', 'destination', 'truck_code', 'plate'],
    filters: [
      ...(filters.elements.status.value ? [filters.elements.status.value === 'On the Way' ? ['in', 'status', ['On the Way', 'Not Yet Delivered']] : ['eq', 'status', filters.elements.status.value]] : []),
      ...(filters.elements.from.value ? [['gte', 'starts_at', `${filters.elements.from.value}T00:00:00+08:00`]] : []),
      ...(filters.elements.to.value ? [['lt', 'starts_at', new Date(Date.parse(`${filters.elements.to.value}T00:00:00+08:00`) + 86400000).toISOString()]] : []),
    ],
  }), columns: [
    { label: 'Delivery', key: 'code' }, { label: 'Route', render: row => `${row.pickup} → ${row.destination}` },
    { label: 'Scheduled', key: 'starts_at', render: row => dateTime(row.starts_at) },
    { label: 'Status', key: 'status', render: row => badge(row.status) },
    { label: 'Details', render: row => button('View trip', () => open('dispatch', row.id)) },
  ] });
  const requestFilters = el('form', 'toolbar');
  requestFilters.innerHTML = `<label>Find a request<input name="search" type="search" placeholder="Delivery ID or reason" /></label>
    <label>Decision<select name="status"><option value="">All decisions</option><option>Pending</option><option>Approved</option><option>Declined</option><option>Withdrawn</option><option>No longer needed</option></select></label><button type="reset" class="button">Reset</button>`;
  const requests = el('div');
  const requestTable = dataTable(requests, { table: 'cancellation_requests', pageSize: 10, options: () => ({ order: 'created_at',
    search: requestFilters.elements.search.value, searchColumns: ['dispatch_code', 'reason', 'decision_note'],
    filters: requestFilters.elements.status.value ? [['eq', 'status', requestFilters.elements.status.value]] : [],
  }), columns: [
    { label: 'Delivery', key: 'dispatch_code' }, { label: 'Reason', key: 'reason' },
    { label: 'Outcome', key: 'status', render: row => badge(row.status) },
    { label: 'Admin note', key: 'decision_note' },
    { label: 'Decision / submission', render: row => dateTime(row.decided_at || row.created_at) },
    { label: 'Details', render: row => button('View request', () => open('cancellation', row.id)) },
  ] });
  panel.append(el('p', 'muted', 'Historical summaries preserve the original trip and request. Your active delivery controls remain unchanged.'), filters, trips, el('h3', '', 'Cancellation requests'), requestFilters, requests);
  target.append(panel);
  const refresh = () => panel.open ? Promise.all([table.load(), requestTable.load()]) : Promise.resolve();
  panel.addEventListener('toggle', () => { if (panel.open) void refresh().catch(() => {}); });
  filterEvents(filters, () => table.load(true)); filterEvents(requestFilters, () => requestTable.load(true));
  return { refresh };
}
