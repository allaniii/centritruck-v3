import { el, empty, button } from './ui.js';
import { list } from '../services/api.js';
import { errorMessage } from '../utils/format.js';
const localSorts = new WeakMap();
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export function compareValues(a, b) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(String(a), String(b));
}
export function renderTable(target, columns, rows, label = 'Records', config = {}) {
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
  const sort = config.sort || localSorts.get(target);
  columns.forEach((col) => {
    const th = el('th');
    th.scope = 'col';
    const key = col.sortKey || col.key;
    if (key && col.sortable !== false) {
      const active = sort?.key === key;
      th.setAttribute('aria-sort', active ? (sort.ascending ? 'ascending' : 'descending') : 'none');
      const control = button('', async () => {
        const next = { key, ascending: !active || !sort.ascending };
        if (config.onSort) await config.onSort(next);
        else {
          localSorts.set(target, next);
          renderTable(target, columns, rows, label);
          [...target.querySelectorAll('[data-sort]')].find((node) => node.dataset.sort === key)?.focus();
        }
      }, 'table-sort');
      control.classList.remove('button');
      control.dataset.sort = key;
      control.setAttribute('aria-label', `Sort ${col.label} ${active && sort.ascending ? 'descending' : 'ascending'}`);
      const indicator = el('span', 'sort-indicator', active ? (sort.ascending ? '↑' : '↓') : '↕');
      indicator.setAttribute('aria-hidden', 'true');
      control.append(el('span', '', col.label), indicator);
      th.append(control);
    } else th.textContent = col.label;
    tr.append(th);
  });
  head.append(tr);
  const body = el('tbody');
  const ordered = sort && !config.onSort
    ? [...rows].sort((a, b) => compareValues(a[sort.key], b[sort.key]) * (sort.ascending ? 1 : -1)) : rows;
  ordered.forEach((row) => {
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
  { table, columns, options = () => ({}), pageSize = 20, onRows = () => {}, loadRows = list },
) {
  let page = 0;
  let sequence = 0;
  let lastRows = [];
  let sort;
  const content = el('div');
  content.append(el('p', 'muted', 'Loading records…'));
  const pager = el('div', 'pager');
  pager.setAttribute('aria-live', 'polite');
  target.replaceChildren(content, pager);
  async function load(reset = false) {
    if (reset) page = 0;
    const request = ++sequence;
    content.setAttribute('aria-busy', 'true');
    try {
      const queryOptions = options();
      const result = await loadRows(table, { ...queryOptions, ...(sort ? { order: sort.key, ascending: sort.ascending } : {}), page, pageSize });
      if (request !== sequence) return;
      if (!result.rows.length && page > 0) {
        page--;
        return load();
      }
      lastRows = result.rows;
      renderTable(content, columns, result.rows, 'Records', {
        sort: sort || { key: queryOptions.order || 'created_at', ascending: queryOptions.ascending || false },
        onSort: async (next) => {
          sort = next;
          await load(true);
          [...content.querySelectorAll('[data-sort]')].find((node) => node.dataset.sort === next.key)?.focus();
        },
      });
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
      if (request !== sequence) return;
      const node = el('div', 'callout error-box', errorMessage(error));
      node.append(button('Retry', () => load()));
      content.replaceChildren(node);
      pager.replaceChildren();
      throw error;
    } finally {
      if (request === sequence) content.removeAttribute('aria-busy');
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
  form.addEventListener('change', () => { clearTimeout(timer); refresh().catch(() => {}); });
  form.addEventListener('reset', () => { clearTimeout(timer); setTimeout(() => refresh().catch(() => {}), 0); });
  form.addEventListener('submit', (e) => e.preventDefault());
}
