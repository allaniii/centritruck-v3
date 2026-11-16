import { el, button, showDialog, icon } from './ui.js';
import { dataTable, filterEvents } from './table.js';
import { list } from '../services/api.js';
import { dateTime, errorMessage } from '../utils/format.js';

function issueCategory(row) {
  const category = el('span', 'attention-category', row.category);
  category.dataset.kind = row.kind;
  return category;
}

function reviewAction(row) {
  const action = el('a', 'button', row.kind === 'attendance' ? 'Correct times' : row.kind === 'cancellation' ? 'Review request' : row.kind === 'reports' ? 'Assess / Schedule' : 'Review');
  const key = row.kind === 'attendance' ? 'correct' : row.kind === 'cancellation' ? 'review_cancel' : row.kind === 'reports' ? 'review' : row.kind === 'maintenance' ? 'service' : 'edit';
  action.href = `${row.page}?${new URLSearchParams({ [key]: row.record_id })}`;
  action.setAttribute('aria-label', `${action.textContent}: ${row.title}`);
  return action;
}

export function needsAttention(target, { loadRows = list } = {}) {
  target.classList.add('card', 'attention-card');
  const heading = el('div', 'card-head');
  const title = el('h2', '', 'Needs Attention');
  const count = el('span', 'attention-count', 'Loading…');
  count.setAttribute('role', 'status');
  const label = el('div', 'attention-heading');
  const headingIcon = icon('bell');
  headingIcon.classList.add('attention-icon');
  label.append(headingIcon, title, count);
  const preview = el('div');
  preview.append(el('p', 'muted', 'Loading issues…'));
  const dialog = el('dialog', 'dialog wide attention-dialog');
  dialog.setAttribute('aria-label', 'All issues needing attention');
  const dialogHead = el('div', 'dialog-head');
  dialogHead.append(el('h2', '', 'Needs Attention'), button('Close', () => dialog.close()));
  const body = el('div', 'dialog-body');
  const reviewLinks = el('div', 'actions attention-review-links');
  reviewLinks.innerHTML = `<a class="button" href="maintenance.html#driver-reports"><span id="open-report-count">—</span> open driver reports</a>
    <a class="button" href="dispatch.html#cancellation-requests"><span id="cancellation-request-count">—</span> pending cancellation requests</a>`;
  const filters = el('form', 'toolbar');
  filters.innerHTML = `<label>Find an exception<input name="search" type="search" placeholder="Trip, driver, truck or issue" /></label>
    <label>Type<select name="category"><option value="">All exceptions</option><option>Missed departure</option><option>Long-open shift</option><option>Unscheduled report</option><option>Cancellation request</option><option>Licence date review</option><option>Registration date review</option><option>Overdue maintenance</option><option>Blocked scheduled trip</option></select></label><button type="reset" class="button">Reset</button>`;
  const records = el('div');
  body.append(reviewLinks, el('p', 'muted', 'Records remain unchanged until an administrator takes action.'), filters, records);
  dialog.append(dialogHead, body);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog._returnFocus?.focus());
  const field = name => filters.querySelector(`[name="${name}"]`).value;
  const table = dataTable(records, { table: 'operational_attention', pageSize: 10, loadRows,
    options: () => ({ order: 'priority', ascending: true, search: field('search'), searchColumns: ['title', 'detail', 'category'],
      filters: field('category') ? [['eq', 'category', field('category')]] : [] }),
    columns: [
      { label: 'Issue', key: 'category', render: issueCategory },
      { label: 'Record', render: row => { const node = el('div'); node.append(el('strong', '', row.title), el('p', 'muted', row.detail)); return node; } },
      { label: 'Since / document date', key: 'created_at', render: row => dateTime(row.created_at) },
      { label: 'Next action', render: reviewAction },
    ],
  });
  filterEvents(filters, () => table.load(true));
  heading.append(label, button('View all issues', async () => {
    showDialog(dialog, { dismissOnBackdrop: true });
    await table.load();
  }, 'link'));
  target.replaceChildren(heading, preview);
  let sequence = 0;
  async function load() {
    const request = ++sequence;
    preview.setAttribute('aria-busy', 'true');
    try {
      const result = await loadRows('operational_attention', { order: 'priority', ascending: true, pageSize: 3 });
      if (request !== sequence) return;
      count.textContent = `${result.count} ${result.count === 1 ? 'issue' : 'issues'}`;
      count.dataset.state = result.count ? 'pending' : 'clear';
      const rows = el('ul', 'attention-list');
      for (const row of result.rows) {
        const item = el('li', 'attention-row');
        item.dataset.kind = row.kind;
        const content = el('div', 'attention-content');
        const summary = el('div', 'attention-summary');
        summary.append(issueCategory(row), el('strong', '', row.title));
        const detail = el('p', 'muted attention-detail', `${dateTime(row.created_at)} · ${row.detail}`);
        detail.title = detail.textContent;
        content.append(summary, detail);
        item.append(content, reviewAction(row));
        rows.append(item);
      }
      preview.replaceChildren(result.count ? rows : el('p', 'muted attention-empty', 'No outstanding issues'));
    } catch (error) {
      if (request !== sequence) return;
      count.textContent = 'Unavailable';
      count.dataset.state = 'error';
      const notice = el('div', 'callout error-box');
      notice.setAttribute('role', 'alert');
      notice.append(el('p', '', errorMessage(error)), button('Retry', load));
      preview.replaceChildren(notice);
      throw error;
    } finally {
      if (request === sequence) preview.removeAttribute('aria-busy');
    }
    if (dialog.open) await table.load();
  }
  return { load };
}
