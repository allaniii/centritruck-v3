import { el, button, empty } from './ui.js';
import { errorMessage } from '../utils/format.js';

export function prioritizeReports(rows) {
  const rank = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
  return [...rows].sort((a, b) => (rank[a.priority] ?? 4) - (rank[b.priority] ?? 4)
    || String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id)));
}

export function maintenanceInbox(target, { loadRows, renderRow, countTarget, emptyTitle }) {
  let rows = [], page = 0, sequence = 0;
  const content = el('div', 'maintenance-inbox-rows');
  content.append(el('p', 'muted', 'Loading records…'));
  const pager = el('div', 'pager');
  target.replaceChildren(content, pager);
  function render() {
    page = Math.min(page, Math.max(0, Math.ceil(rows.length / 5) - 1));
    const expanded = new Set([...content.querySelectorAll('details[data-record-id][open]')].map(node => node.dataset.recordId));
    content.replaceChildren(...rows.slice(page * 5, page * 5 + 5).map(renderRow));
    content.querySelectorAll('details[data-record-id]').forEach(node => { node.open = expanded.has(node.dataset.recordId); });
    if (!rows.length) empty(content, emptyTitle, 'Try adjusting the filters to see other records.');
    countTarget.textContent = String(rows.length);
    const back = button('Previous', () => { page--; render(); });
    const next = button('Next', () => { page++; render(); });
    back.disabled = !page;
    next.disabled = (page + 1) * 5 >= rows.length;
    pager.replaceChildren(el('span', '', rows.length ? `${page * 5 + 1}–${Math.min((page + 1) * 5, rows.length)} of ${rows.length}` : '0 records'), back, next);
  }
  async function load(reset = false) {
    if (reset) page = 0;
    const request = ++sequence;
    target.setAttribute('aria-busy', 'true');
    try {
      const next = await loadRows();
      if (request !== sequence) return;
      rows = next;
      render();
    } catch (error) {
      if (request !== sequence) return;
      const notice = el('div', 'callout error-box', errorMessage(error));
      notice.append(button('Retry', () => load()));
      content.replaceChildren(notice);
      pager.replaceChildren();
      countTarget.textContent = '—';
    } finally {
      if (request === sequence) target.removeAttribute('aria-busy');
    }
  }
  return { load, rows: () => rows };
}
