import { errorMessage } from '../utils/format.js';
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text ?? '—';
  return node;
}
const paths = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  edit: '<path d="m16 3 5 5-12 12H4v-5L16 3ZM13 6l5 5"/>',
  archive: '<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8M9 12h6"/>',
  restore: '<path d="M3 10a9 9 0 1 1 2 9M3 4v6h6M12 7v5l3 2"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  truck:
    '<path d="M2 5h12v12H2zM14 10h4l4 4v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  dashboard:
    '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  dispatch: '<path d="m5 21 3-18h8l3 18M12 5v3m0 4v3m0 4v2"/>',
  maintenance:
    '<path d="m14 6 4 4M4 20l9-9M16 3a6 6 0 0 0-5 8L3 19l2 2 8-8a6 6 0 0 0 8-5l-4 2-3-3z"/>',
  attendance:
    '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 10h16m-11 5 2 2 4-4"/>',
  'calendar-today': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18"/><circle cx="12" cy="15.5" r="1.6" fill="currentColor" stroke="none"/>',
  'calendar-tomorrow': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18m-12 5.5h6m-2.5-2.5 2.5 2.5-2.5 2.5"/>',
  reports: '<path d="M4 3v18h17M8 17v-6m5 6V7m5 10V4"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 5 2 5 3 1 1 3h6l1-3 3-1 2-5-2-5-3-1-1-3z"/>',
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0v7l-2 3h16l-2-3zM10 21h4"/>',
  logout: '<path d="M10 4H4v16h6m4-12 4 4-4 4m-7-4h14"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  empty: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off': '<path d="m3 3 18 18M10.6 5.1A11 11 0 0 1 12 5c6 0 10 7 10 7a22 22 0 0 1-3 3.8M6.2 6.2A22 22 0 0 0 2 12s4 7 10 7a12 12 0 0 0 5.8-1.8M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
};
export function icon(name) {
  const span = el('span', 'icon');
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.truck}</svg>`;
  return span;
}
function taskIcon(label) {
  if (/^(new|add|create)/i.test(label)) return 'plus';
  if (/^(save|confirm)/i.test(label)) return 'check';
  if (/^(submit|report|review)/i.test(label)) return 'maintenance';
  if (/^(schedule|start|update delivery|view trip)/i.test(label)) return 'dispatch';
  if (/^(time in|time out)/i.test(label)) return 'clock';
  if (/^(retry|refresh|return)/i.test(label)) return 'restore';
  if (/^(mark unavailable|cancel)/i.test(label)) return 'close';
  return null;
}
export function enhanceTaskControls(root = document) {
  root.querySelectorAll('.button').forEach(control => {
    if (control.querySelector('.icon,svg,[data-icon]') || control.classList.contains('link')) return;
    const label = control.textContent.trim().replace(/^[＋+◷]\s*/, '');
    const name = taskIcon(label);
    if (name) {
      if (control.firstChild?.nodeType === 3) control.firstChild.textContent = control.firstChild.textContent.replace(/^\s*[＋+◷]\s*/, '');
      control.prepend(icon(name));
    }
  });
}
export function badge(text) {
  const good = [
    'Available',
    'Allowed',
    'Up to date',
    'Delivered',
    'Completed',
    'Resolved',
    'Active',
    'Present',
    'On the Way',
    'On Route',
    'On Delivery',
  ];
  const bad = [
    'Out of Service',
    'Overdue',
    'Urgent',
    'Coding Restriction',
    'Cancelled',
    'Inactive',
    'Delayed',
  ];
  const transit = ['Scheduled', 'In Transit', 'Assigned', 'In Progress'];
  const tone = good.includes(text) ? 'green' : bad.includes(text) ? 'red' : transit.includes(text) ? 'blue' : 'amber';
  return el('span', `badge ${tone}`, ['On the Way', 'Not Yet Delivered'].includes(text) ? 'On Route' : text || 'Not configured');
}
export function button(label, fn, style = '') {
  const node = el('button', `button ${style}`, label);
  const name = taskIcon(label);
  if (name) node.prepend(icon(name));
  node.type = 'button';
  node.addEventListener('click', async () => {
    if (node.disabled) return;
    node.disabled = true;
    node.setAttribute('aria-busy', 'true');
    try {
      await fn();
    } catch (error) {
      toast(errorMessage(error), true);
    } finally {
      node.disabled = false;
      node.removeAttribute('aria-busy');
    }
  });
  return node;
}
export function toast(message, error = false, tone = '') {
  let region = $('#toasts');
  if (!region) {
    region = el('div', 'toast-region');
    region.id = 'toasts';
    region.setAttribute('aria-live', 'polite');
    document.body.append(region);
  }
  const node = el('div', `toast ${error ? 'error' : tone === 'success' ? 'success' : ''}`, message);
  region.append(node);
  setTimeout(() => node.remove(), error ? 10000 : 5000);
}
export function empty(target, title = 'No records yet', detail = 'New activity will appear here.', iconName = 'empty') {
  const node = el('div', 'empty');
  node.append(icon(iconName), el('p', '', title), el('small', '', detail));
  target.replaceChildren(node);
}
export function setText(selector, value) {
  const node = $(selector);
  if (node) node.textContent = value ?? '—';
}
const backdropDialogs = new WeakSet();
const stackedDialogs = new WeakSet();
function enableBackdropDismiss(dialog) {
  if (backdropDialogs.has(dialog)) return;
  backdropDialogs.add(dialog);
  let startedInside = false;
  const outside = event => {
    const r = dialog.getBoundingClientRect();
    return event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom);
  };
  dialog.addEventListener('pointerdown', event => { startedInside = !outside(event); });
  dialog.addEventListener('click', event => {
    if (!startedInside && outside(event)) dialog.close();
    startedInside = false;
  });
  dialog.addEventListener('close', () => { startedInside = false; });
}
export function showDialog(dialog, { dismissOnBackdrop = false } = {}) {
  if (!stackedDialogs.has(dialog)) {
    stackedDialogs.add(dialog);
    dialog.addEventListener('close', () => queueMicrotask(() => {
      document.body.classList.toggle('locked', [...document.querySelectorAll('dialog')].some(item => item.open));
    }));
  }
  if (dismissOnBackdrop) enableBackdropDismiss(dialog);
  dialog._returnFocus = document.activeElement;
  dialog.showModal();
  document.body.classList.add('locked');
  document.dispatchEvent(new CustomEvent('dialog-open', { detail: dialog }));
}
export function closeDialog(dialog) {
  dialog.close();
}
export function initDialogs() {
  $$('dialog').forEach((dialog) => {
    $$('[data-close]', dialog).forEach((btn) =>
      btn.addEventListener('click', () => closeDialog(dialog)),
    );
    dialog.addEventListener('close', () => {
      document.body.classList.remove('locked');
      dialog._returnFocus?.focus();
    });
    enableBackdropDismiss(dialog);
  });
}
export async function confirmAction(title, message, actionLabel = 'Confirm', { dismissLabel = 'Cancel' } = {}) {
  return new Promise((resolve) => {
    const dialog = el('dialog', 'dialog');
    const body = el('div', 'dialog-body');
    const heading = el('h2', '', title);
    heading.id = `confirm-${crypto.randomUUID()}`;
    dialog.setAttribute('aria-labelledby', heading.id);
    body.append(heading, el('p', 'muted', message));
    const footer = el('div', 'dialog-footer');
    footer.append(
      button(dismissLabel, () => dialog.close()),
      button(actionLabel, () => dialog.close('confirm'), 'primary'),
    );
    body.append(footer);
    dialog.append(body);
    document.body.append(dialog);
    const previous = document.activeElement;
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'confirm');
      dialog.remove();
      document.body.classList.remove('locked');
      previous?.focus();
    });
    showDialog(dialog);
  });
}
export function fillForm(form, record = {}) {
  form.reset();
  // Assigned hidden values become reset defaults; clear stale record IDs explicitly.
  for (const field of form.elements) {
    if (field.type === 'hidden') field.value = '';
  }
  for (const field of form.elements) {
    if (!field.name || record[field.name] === undefined || record[field.name] === null) continue;
    if (field.type === 'checkbox') field.checked = Boolean(record[field.name]);
    else field.value = record[field.name];
  }
  form.dataset.requestId = crypto.randomUUID();
  const message = $('.form-message', form);
  if (message) message.textContent = '';
  if (form.ownerDocument?.defaultView) form.dispatchEvent(new form.ownerDocument.defaultView.Event('touch-sync', { bubbles: true }));
}
export function formData(form) {
  const data = Object.fromEntries(new FormData(form));
  $$('input[type=checkbox][name]', form).forEach((input) => (data[input.name] = input.checked));
  return data;
}
const changedForms = new Set();
let changesGuardInstalled = false;
export function handleForm(form, submit, after = () => {}, { notifySuccess = true } = {}) {
  form.dataset.requestId ||= crypto.randomUUID();
  const dialog = form.closest('dialog');
  dialog?.addEventListener('close', () => changedForms.delete(form));
  let committedKey;
  let resetWhilePending = false;
  let afterRunning = false;
  form.addEventListener('reset', () => {
    changedForms.delete(form);
    if (form.dataset.pending === 'true' || afterRunning) resetWhilePending = true;
    else { form.dataset.requestId = crypto.randomUUID(); committedKey = null; }
  });
  async function finishAfter() {
    afterRunning = true;
    const controls = Array.from(form.elements).filter(field => ['INPUT', 'SELECT', 'TEXTAREA'].includes(field.tagName));
    const states = controls.map(field => field.disabled);
    controls.forEach(field => { field.disabled = true; });
    try {
      await after();
      $('#saved-refresh-error')?.remove();
      const message = $('.form-message', form);
      if (message) message.textContent = '';
      if (resetWhilePending) {
        form.dataset.requestId = crypto.randomUUID(); committedKey = null; resetWhilePending = false;
      }
    } catch (error) {
      // after() may reset/fill the form before its read fails. Preserve the
      // committed operation until recovery finishes, including external Retry.
      if (committedKey) form.dataset.requestId = committedKey;
      throw error;
    } finally { controls.forEach((field, index) => { field.disabled = states[index]; }); afterRunning = false; }
  }
  // A retry of unchanged input reuses its ID. An edited submission is a new operation.
  form.addEventListener('input', event => {
    if (!event.target.name || form.dataset.pending === 'true') return;
    form.dataset.requestId = crypto.randomUUID();
    committedKey = null;
    changedForms.add(form);
  });
  if (!changesGuardInstalled && typeof window !== 'undefined') {
    changesGuardInstalled = true;
    window.addEventListener('beforeunload', event => {
      const pendingEdits = [...changedForms].some(form => {
        const dialog = form.closest('dialog');
        return form.isConnected && (!dialog || dialog.open);
      });
      if (pendingEdits) { event.preventDefault(); event.returnValue = ''; }
    });
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (form.dataset.pending === 'true' || afterRunning || !form.reportValidity()) return;
    if (form.dataset.blockedReason) { toast(form.dataset.blockedReason, true); return; }
    if (form.dataset.draftPending === 'true') { toast('Restore or discard the saved draft before submitting.', true); return; }
    const buttons = Array.from(form.elements).filter((field) => field.tagName === 'BUTTON' && field.type === 'submit');
    const disabledStates = buttons.map((button) => button.disabled);
    const payload = formData(form);
    const fields = Array.from(form.elements).filter(field => ['INPUT', 'SELECT', 'TEXTAREA'].includes(field.tagName));
    const fieldStates = fields.map(field => field.disabled);
    const message = $('.form-message', form);
    form.dataset.pending = 'true';
    form.setAttribute('aria-busy', 'true');
    buttons.forEach((b) => (b.disabled = true));
    fields.forEach(field => { field.disabled = true; });
    if (message) message.textContent = '';
    const key = form.dataset.requestId;
    try {
      if (committedKey !== key) {
        await submit(payload, key);
        committedKey = key;
        changedForms.delete(form);
        if (notifySuccess) toast('Saved successfully');
        form.dispatchEvent(new (form.ownerDocument.defaultView.CustomEvent)('form-saved'));
      }
      await finishAfter();
    } catch (error) {
      const detail = committedKey === key
        ? `Saved successfully. Could not refresh the page: ${errorMessage(error)} Use Retry refresh to load the latest information.`
        : errorMessage(error);
      if (message) message.textContent = detail;
      // A callback may have closed the dialog before refreshing, so also expose recovery outside it.
      if (committedKey === key) {
        let notice = $('#saved-refresh-error');
        if (!notice) { notice = el('div', 'callout error-box'); notice.id = 'saved-refresh-error'; notice.setAttribute('role', 'status'); $('#main')?.prepend(notice); }
        notice.replaceChildren(el('p', '', detail), button('Retry refresh', finishAfter));
      } else if (!message) toast(detail, true);
    } finally {
      form.dataset.pending = 'false';
      form.removeAttribute('aria-busy');
      buttons.forEach((b, index) => (b.disabled = disabledStates[index] || Boolean(form.dataset.blockedReason)));
      fields.forEach((field, index) => { field.disabled = fieldStates[index]; });
    }
  });
}
export function options(select, rows, label, placeholder = 'Select…', valueKey = 'id') {
  const previous = select.value;
  select.replaceChildren(new Option(placeholder, ''));
  rows.forEach((row) =>
    select.add(new Option(typeof label === 'function' ? label(row) : row[label], row[valueKey])),
  );
  select.value = previous;
}
export function tabs(onChange = () => {}, root = document) {
  const buttons = $$('[data-tab]', root);
  function select(btn) {
    buttons.forEach((other) => {
      const selected = other === btn;
      other.setAttribute('aria-selected', String(selected));
      other.tabIndex = selected ? 0 : -1;
    });
    $$('[data-panel]', root).forEach((panel) => {
      panel.hidden = panel.dataset.panel !== btn.dataset.tab;
    });
    onChange(btn.dataset.tab);
  }
  buttons.forEach((btn, index) => {
    btn.tabIndex = btn.getAttribute('aria-selected') === 'true' ? 0 : -1;
    btn.addEventListener('click', () => select(btn));
    btn.addEventListener('keydown', (event) => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % buttons.length;
      if (event.key === 'ArrowLeft') next = (index + buttons.length - 1) % buttons.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = buttons.length - 1;
      if (next !== undefined) {
        event.preventDefault();
        buttons[next].focus();
        select(buttons[next]);
      }
    });
  });
}
export function details(target, fields) {
  target.replaceChildren();
  fields.forEach(([label, value]) => {
    const node = el('div', 'detail');
    node.append(el('small', '', label));
    node.append(value instanceof Node ? value : el('strong', '', value || '—'));
    target.append(node);
  });
}
