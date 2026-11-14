import { el } from './ui.js';
import { dataTable, filterEvents } from './table.js';
import { dateTime } from '../utils/format.js';

export function needsAttention(target) {
  target.classList.add('card');
  const heading = el('div', 'card-head'); heading.append(el('h2', '', 'Needs Attention'));
  const filters = el('form', 'toolbar');
  filters.innerHTML = `<label>Find an exception<input name="search" type="search" placeholder="Trip, driver, truck or issue" /></label>
    <label>Type<select name="category"><option value="">All exceptions</option><option>Missed departure</option><option>Long-open shift</option><option>Unscheduled report</option><option>Cancellation request</option><option>Licence date review</option><option>Registration date review</option><option>Overdue maintenance</option><option>Blocked scheduled trip</option></select></label><button type="reset" class="button">Reset</button>`;
  const records = el('div'); target.replaceChildren(heading, el('p', 'muted', 'Review exceptions here. Records remain unchanged until an administrator takes action.'), filters, records);
  const field = name => filters.querySelector(`[name="${name}"]`).value;
  const table = dataTable(records, { table: 'operational_attention', pageSize: 10,
    options: () => ({ order: 'priority', ascending: true, search: field('search'), searchColumns: ['title', 'detail', 'category'],
      filters: field('category') ? [['eq', 'category', field('category')]] : [] }),
    columns: [
      { label: 'Issue', key: 'category' },
      { label: 'Record', render: row => { const node = el('div'); node.append(el('strong', '', row.title), el('p', 'muted', row.detail)); return node; } },
      { label: 'Since / document date', key: 'created_at', render: row => dateTime(row.created_at) },
      { label: 'Next action', render: row => {
        const action = el('a', 'button', row.kind === 'attendance' ? 'Correct times' : row.kind === 'cancellation' ? 'Review request' : row.kind === 'reports' ? 'Assess / Schedule' : 'Review');
        const key = row.kind === 'attendance' ? 'correct' : row.kind === 'cancellation' ? 'review_cancel' : row.kind === 'reports' ? 'review' : row.kind === 'maintenance' ? 'service' : 'edit';
        action.href = `${row.page}?${new URLSearchParams({ [key]: row.record_id })}`;
        return action;
      } },
    ],
  });
  filterEvents(filters, () => table.load(true));
  return table;
}
