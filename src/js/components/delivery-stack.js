import { el, badge, empty } from './ui.js';
import { dateTime } from '../utils/format.js';

// Render the head and next two entries of a circular queue, regardless of its length.
export function deliveryStack(target, onSelect) {
  let rows = [], selectedId, page = 0, locked = false, pointer, animating = false;
  const stage = el('div', 'delivery-stack-stage');
  stage.tabIndex = 0;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-roledescription', 'carousel');
  stage.setAttribute('aria-label', 'Deliveries. Use left and right arrow keys to browse.');
  const controls = el('div', 'delivery-stack-controls');
  const count = el('p', 'delivery-queue-count');
  count.setAttribute('role', 'status');
  const control = (label, action, className = 'button') => {
    const node = el('button', className, label);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  };
  const previous = control('Previous', () => move(-1));
  const next = control('Next', () => move(1));
  controls.append(previous, next);
  const all = el('details', 'delivery-queue');
  const summary = el('summary', '', 'View all deliveries');
  const label = el('label', '', 'Find a delivery');
  const search = el('input');
  search.type = 'search';
  search.placeholder = 'Dispatch, destination, truck…';
  label.append(search);
  const results = el('div', 'delivery-queue-results');
  const pager = el('div', 'pager');
  all.append(summary, label, results, pager);
  target.replaceChildren(count, stage, controls, all);
  search.addEventListener('input', () => { page = 0; renderList(); });
  all.addEventListener('toggle', () => { if (all.open) renderList(); });

  function choose(id, direction = 0) {
    if (locked || animating || id === selectedId) return;
    const outgoing = stage.querySelector('.delivery-stack-front');
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const animate = direction && !reducedMotion && outgoing?.animate;
    const positions = new Map(animate ? [...stage.querySelectorAll('[data-card-id]')].map(node => [node.dataset.cardId, node.getBoundingClientRect()]) : []);
    const oldId = outgoing?.dataset.cardId;
    onSelect(id);
    if (animate) {
      animating = true;
      const motions = [];
      const duration = 520;
      for (const node of stage.querySelectorAll('[data-card-id]')) {
        const before = positions.get(node.dataset.cardId);
        const after = node.getBoundingClientRect();
        if (node.dataset.cardId === oldId) {
          // The outgoing card itself travels to the tail; reveal its compact tile there.
          motions.push(node.animate([{ opacity: 0, offset: 0 }, { opacity: 0, offset: .85 }, { opacity: 1, offset: 1 }], { duration }));
        } else if (before) {
          motions.push(node.animate([
            { transform: `translate(${before.left - after.left}px, ${before.top - after.top}px)` },
            { transform: 'translate(0, 0)' },
          ], { duration, easing: 'cubic-bezier(.22,1,.36,1)' }));
        } else {
          motions.push(node.animate([{ opacity: 0 }, { opacity: 1 }], { duration }));
        }
      }
      const ghost = outgoing;
      ghost.classList.add('delivery-stack-outgoing');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.inert = true;
      stage.append(ghost);
      const tail = stage.querySelector('[data-depth="2"]') || stage.querySelector('[data-depth="1"]');
      const tailRect = tail?.getBoundingClientRect();
      const origin = positions.get(oldId);
      const dx = tailRect ? tailRect.left - origin.left : 0;
      const dy = tailRect ? tailRect.top - origin.top : 0;
      motions.push(ghost.animate([
        { transform: 'translate(0, 0)', opacity: 1, zIndex: 4, offset: 0 },
        { transform: 'translate(-22%, 16px)', opacity: .8, zIndex: 4, offset: .35 },
        { transform: `translate(${dx}px, ${dy}px)`, opacity: .25, zIndex: 0, offset: .8 },
        { transform: `translate(${dx}px, ${dy}px)`, opacity: 0, zIndex: 0, offset: 1 },
      ], { duration, easing: 'ease-in-out' }));
      Promise.allSettled(motions.map(motion => motion.finished)).then(() => { ghost.remove(); animating = false; });
    }
  }
  function move(direction) {
    if (rows.length < 2) return;
    const index = rows.findIndex(row => row.id === selectedId);
    choose(rows[(index + direction + rows.length) % rows.length].id, direction);
  }
  stage.addEventListener('keydown', event => {
    if (event.target !== stage) return;
    if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      move(event.key === 'ArrowRight' ? 1 : -1);
    }
  });
  stage.addEventListener('pointerdown', event => {
    if (event.isPrimary === false || event.target.closest('button, summary, a, input')) return;
    pointer = { x: event.clientX, y: event.clientY, id: event.pointerId };
  });
  stage.addEventListener('pointercancel', () => { pointer = null; });
  stage.addEventListener('pointerup', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    pointer = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
  });
  function renderList() {
    const term = search.value.trim().toLowerCase();
    const found = rows.filter(row => [row.code, row.pickup, row.destination, row.truck_code, row.plate, row.client, dateTime(row.starts_at)]
      .some(value => String(value || '').toLowerCase().includes(term)));
    page = Math.min(page, Math.max(0, Math.ceil(found.length / 10) - 1));
    results.replaceChildren();
    for (const row of found.slice(page * 10, page * 10 + 10)) {
      const item = control('', () => choose(row.id), 'delivery-queue-item');
      item.dataset.deliveryId = row.id;
      item.disabled = locked;
      item.setAttribute('aria-pressed', String(row.id === selectedId));
      item.append(el('strong', '', row.code), badge(row.status), el('span', '', `${row.pickup || 'Pickup not set'} → ${row.destination || 'Destination not set'}`), el('small', 'muted', dateTime(row.starts_at)));
      results.append(item);
    }
    if (!found.length) results.append(el('p', 'muted', 'No matching deliveries.'));
    const back = control('Previous page', () => { page--; renderList(); });
    const forward = control('Next page', () => { page++; renderList(); });
    back.disabled = page === 0;
    forward.disabled = (page + 1) * 10 >= found.length;
    pager.replaceChildren(el('span', '', found.length ? `${page * 10 + 1}–${Math.min((page + 1) * 10, found.length)} of ${found.length}` : '0 deliveries'), back, forward);
  }
  function update(nextRows, id) {
    const focused = target.contains(document.activeElement) ? document.activeElement : null;
    const focusedRow = focused?.dataset.deliveryId;
    const wasPeek = focused?.classList.contains('delivery-stack-peek');
    const wasDetails = focused?.matches('.delivery-extra > summary');
    const detailsOpen = selectedId === id && stage.querySelector('.delivery-extra')?.open;
    rows = nextRows;
    selectedId = id;
    const index = rows.findIndex(row => row.id === id);
    stage.replaceChildren();
    stage.dataset.cards = String(Math.min(rows.length, 3));
    stage.style.setProperty('--queue-depth', String(Math.max(0, Math.min(rows.length, 3) - 1)));
    previous.disabled = next.disabled = locked || rows.length < 2;
    controls.hidden = !rows.length;
    all.hidden = !rows.length;
    count.textContent = rows.length ? `${rows.length} outstanding ${rows.length === 1 ? 'delivery' : 'deliveries'} · Viewing ${index + 1} of ${rows.length}` : '0 outstanding deliveries';
    summary.textContent = `View all deliveries (${rows.length})`;
    if (index < 0) {
      empty(stage, 'No outstanding deliveries', 'Your next assigned delivery will appear here.', 'clock');
      if (all.open) renderList();
      return;
    }
    const following = rows.length > 2 ? [2, 1] : rows.length === 2 ? [1] : [];
    for (const offset of [...following, 0]) {
      const rowIndex = (index + offset + rows.length) % rows.length;
      const row = rows[rowIndex];
      if (offset) {
        const peek = control('', () => choose(row.id, offset), 'delivery-stack-peek');
        peek.dataset.depth = String(offset);
        peek.dataset.cardId = row.id;
        peek.style.setProperty('--depth', String(offset));
        const caption = el('span', 'delivery-neighbor-caption');
        const title = el('strong');
        title.append(el('span', 'delivery-neighbor-word', 'Delivery '), el('span', '', `#${rowIndex + 1}`));
        caption.append(title, el('span', 'delivery-neighbor-code', row.code));
        peek.append(caption);
        peek.disabled = locked;
        peek.setAttribute('aria-label', `Select Delivery #${rowIndex + 1}, ${row.code}`);
        stage.append(peek);
        continue;
      }
      const card = el('article', 'delivery-stack-front');
      card.dataset.deliveryId = row.id;
      card.dataset.cardId = row.id;
      const head = el('div', 'delivery-stack-heading');
      head.append(el('strong', 'delivery-number', `Delivery #${rowIndex + 1}`), badge(row.status));
      card.append(head, el('h3', '', row.code), el('p', 'delivery-departure', `Departure · ${dateTime(row.starts_at)}`));
      const route = el('dl', 'delivery-route');
      for (const [name, value] of [['Pickup', row.pickup], ['Destination', row.destination]]) route.append(el('dt', 'muted', name), el('dd', '', value || 'Not set'));
      card.append(route, el('p', 'delivery-truck muted', `${row.truck_code || 'Truck not assigned'}${row.plate ? ` · ${row.plate}` : ''}`));
      const more = el('details', 'delivery-extra');
      more.open = Boolean(detailsOpen);
      more.append(el('summary', '', 'Delivery details'));
      const fields = el('dl', 'delivery-route');
      for (const [name, value] of [['Client / delivery', row.client], ['Planned end', dateTime(row.ends_at)], ['Last updated', dateTime(row.updated_at)]]) fields.append(el('dt', 'muted', name), el('dd', '', value || 'Not set'));
      more.append(fields);
      card.append(more);
      stage.append(card);
    }
    if (all.open) renderList();
    if (focusedRow) [...results.querySelectorAll('[data-delivery-id]')].find(node => node.dataset.deliveryId === focusedRow)?.focus();
    else if (wasPeek) stage.focus();
    else if (wasDetails) stage.querySelector('.delivery-extra > summary')?.focus();
  }
  return { update, setLocked(value) { locked = value; update(rows, selectedId); } };
}
