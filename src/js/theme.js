export const THEME_KEY = 'centritruck.theme';
const initialized = new WeakSet();

export function currentTheme(doc = document) {
  return doc.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function syncThemeControls(doc = document) {
  const dark = currentTheme(doc) === 'dark';
  doc.querySelectorAll('[data-theme-toggle]').forEach(control => {
    control.setAttribute('aria-checked', String(dark));
    const label = control.querySelector('[data-theme-label]');
    if (label) label.textContent = dark ? 'Dark Mode' : 'Light Mode';
  });
}

export function applyTheme(theme, { persist = true, doc = document, win = window } = {}) {
  if (!['dark', 'light'].includes(theme)) throw new Error('Unknown appearance.');
  let saved = false;
  if (persist) {
    try { win.localStorage.setItem(THEME_KEY, theme); saved = true; }
    catch { /* Apply to this page even when storage is unavailable. */ }
  }
  doc.documentElement.dataset.theme = theme;
  syncThemeControls(doc);
  doc.dispatchEvent(new win.CustomEvent('centritruck:themechange', { detail: { theme } }));
  const message = doc.querySelector('[data-theme-message]');
  if (message) message.textContent = persist
    ? (saved ? `${theme === 'dark' ? 'Dark' : 'Light'} Mode saved for this browser.` : 'Appearance changed for this page. Browser storage is unavailable, so the preference could not be saved.')
    : 'Appearance updated from another tab.';
  return { theme, saved };
}

export function initTheme(doc = document, win = window) {
  if (initialized.has(doc)) return;
  initialized.add(doc);
  syncThemeControls(doc);
  doc.addEventListener('click', event => {
    const toggle = event.target.closest?.('[data-theme-toggle]');
    if (!toggle || toggle.disabled) return;
    applyTheme(currentTheme(doc) === 'dark' ? 'light' : 'dark', { doc, win });
  });
  win.addEventListener('storage', event => {
    if ((event.key === THEME_KEY || event.key === null) && [null, 'dark', 'light'].includes(event.newValue)) {
      applyTheme(event.newValue || 'dark', { persist: false, doc, win });
    }
  });
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') initTheme();
