import { el, button } from '../components/ui.js';
import { dateTime } from '../utils/format.js';

const prefix = 'centritruck:draft:';
export function clearFormDrafts(storage = sessionStorage) {
  try { for (let index = storage.length - 1; index >= 0; index--) { const key = storage.key(index); if (key?.startsWith(prefix) || key?.startsWith('cancellation-report:')) storage.removeItem(key); } } catch { /* Storage may be disabled. */ }
}

// Drafts are scoped to the signed-in user and workflow, never contain passwords,
// and expire after one day. A draft is not a server acknowledgment or an offline outbox.
export function formDraft(form, { owner, scope, fields, restored = () => {} }, storage = sessionStorage) {
  const key = `${prefix}${owner}:${scope}`;
  let extra = {}, notice, pendingRestore;
  try {
    const draft = JSON.parse(storage.getItem(key) || 'null');
    if (draft && Date.now() - draft.savedAt < 86400000 && draft.owner === owner) pendingRestore = draft;
    else storage.removeItem(key);
  } catch { /* A fresh form remains usable without draft storage. */ }
  function clear() { try { storage.removeItem(key); } catch { /* Already saved server-side. */ } notice?.remove(); pendingRestore = null; extra = {}; delete form.dataset.draftPending; }
  function save(update = {}) {
    extra = { ...extra, ...update };
    const values = Object.fromEntries(fields.map(name => [name, form.elements[name]?.value || '']));
    if (!Object.values(values).some(Boolean) && !extra.imagePath) return clear();
    try { storage.setItem(key, JSON.stringify({ owner, values, extra, requestId: form.dataset.requestId, savedAt: Date.now() })); }
    catch { if (!form.querySelector('.draft-warning')) form.prepend(el('p', 'muted draft-warning', 'Draft storage is unavailable. Keep this page open until the report is submitted.')); }
  }
  if (pendingRestore) {
    form.dataset.draftPending = 'true';
    notice = el('div', 'callout draft-notice');
    notice.append(el('p', '', `Unsubmitted draft from ${dateTime(pendingRestore.savedAt)}. Restore it or discard it before starting a new report.`),
      button('Restore draft', async () => {
        const draft = pendingRestore;
        for (const name of fields) if (form.elements[name]) form.elements[name].value = draft.values[name] || '';
        extra = draft.extra || {}; form.dataset.requestId = draft.requestId || crypto.randomUUID();
        await restored(extra); notice.remove(); pendingRestore = null; delete form.dataset.draftPending;
      }), button('Discard draft', clear));
    form.prepend(notice);
  }
  form.addEventListener('input', () => { if (!pendingRestore) save(); });
  form.addEventListener('form-saved', clear);
  return { save, clear };
}
