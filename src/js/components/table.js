import { el, empty, button } from './ui.js';
import { list } from '../services/api.js';
import { errorMessage } from '../utils/format.js';
export function renderTable(target, columns, rows, label = 'Records') {
  if (!rows.length) {
    empty(target);
    return;
  }
  const wrap = el('div', 'table-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', label);
  const table = el('table');
  const head = el('thead');
  const tr = el('tr');
  columns.forEach((col) => {
    const th = el('th', '', col.label);
    th.scope = 'col';
    tr.append(th);
  });
  head.append(tr);
  const body = el('tbody');
  rows.forEach((row) => {
    const tr = el('tr');
    columns.forEach((col) => {
      const td = el('td');
      const value = col.render ? col.render(row) : row[col.key];
      if (value instanceof Node) td.append(value);
      else td.textContent = value ?? '—';
      tr.append(td);
    });
    body.append(tr);
  });
  table.append(head, body);
  wrap.append(table);
  target.replaceChildren(wrap);
}
export function dataTable(
  target,
  { table, columns, options = () => ({}), pageSize = 20, onRows = () => {} },
) {
  let page = 0;
  let sequence = 0;
  let lastRows = [];
  const content = el('div');
  content.append(el('p', 'muted', 'Loading records…'));
  const pager = el('div', 'pager');
  target.replaceChildren(content, pager);
  async function load(reset = false) {
    if (reset) page = 0;
    const request = ++sequence;
    content.setAttribute('aria-busy', 'true');
    try {
      const result = await list(table, { ...options(), page, pageSize });
      if (request !== sequence) return;
      if (!result.rows.length && page > 0) {
        page--;
        return load();
      }
      lastRows = result.rows;
      renderTable(content, columns, result.rows);
      onRows(result.rows, result.count);
      const previous = button('Previous', async () => {
        page--;
        await load();
      });
      previous.disabled = page === 0;
      const next = button('Next', async () => {
        page++;
        await load();
      });
      next.disabled = (page + 1) * pageSize >= result.count;
      pager.replaceChildren(
        el(
          'span',
          '',
          result.count
            ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, result.count)} of ${result.count}`
            : '0 records',
        ),
        previous,
        next,
      );
    } catch (error) {
      const node = el('div', 'callout error-box', errorMessage(error));
      node.append(button('Retry', () => load()));
      content.replaceChildren(node);
      throw error;
    } finally {
      content.removeAttribute('aria-busy');
    }
  }
  return { load, rows: () => lastRows };
}
export function filterEvents(form, refresh) {
  let timer;
  form.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => refresh().catch(() => {}), 250);
  });
  form.addEventListener('change', () => refresh().catch(() => {}));
  form.addEventListener('reset', () => setTimeout(() => refresh().catch(() => {}), 0));
  form.addEventListener('submit', (e) => e.preventDefault());
}
