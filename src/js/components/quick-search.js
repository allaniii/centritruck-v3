import { el, icon, showDialog } from './ui.js';

// Search only authorized navigation destinations; record searches stay in their modules.
export function quickSearch(nav) {
  const toggle = el('button', 'icon-button quick-search-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-label', 'Quick search');
  toggle.setAttribute('aria-haspopup', 'dialog');
  toggle.setAttribute('aria-controls', 'quick-search-dialog');
  toggle.append(icon('search'));
  const dialog = el('dialog', 'dialog quick-search-dialog');
  dialog.id = 'quick-search-dialog';
  dialog.setAttribute('aria-labelledby', 'quick-search-title');
  const head = el('div', 'dialog-head');
  const title = el('h2', '', 'Quick Search');
  title.id = 'quick-search-title';
  const close = el('button', 'button', 'Close');
  close.type = 'button';
  close.addEventListener('click', () => dialog.close());
  head.append(title, close);
  const body = el('div', 'dialog-body');
  const label = el('label', '', 'Find a module');
  const input = el('input');
  input.type = 'search';
  input.placeholder = 'Search your navigation…';
  input.autocomplete = 'off';
  label.append(input);
  const results = el('div', 'quick-search-results');
  const count = el('p', 'sr-only');
  count.setAttribute('aria-live', 'polite');
  const help = el('p', 'footer-note', 'Open a module to search and filter its records.');
  const destinations = [...nav.querySelectorAll('a')];
  function render() {
    const query = input.value.trim().toLocaleLowerCase();
    const matches = destinations.filter(link => link.textContent.toLocaleLowerCase().includes(query));
    results.replaceChildren();
    matches.forEach(link => {
      const result = el('a', '', link.textContent);
      result.href = link.href;
      result.addEventListener('click', () => dialog.close());
      results.append(result);
    });
    if (!matches.length) results.append(el('p', 'muted', 'No matching modules. Try another name.'));
    count.textContent = `${matches.length} matching modules.`;
  }
  input.addEventListener('input', render);
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); results.querySelector('a')?.focus(); }
    if (event.key === 'Enter') { event.preventDefault(); results.querySelector('a')?.click(); }
  });
  toggle.addEventListener('click', () => {
    input.value = '';
    render();
    showDialog(dialog);
    input.focus();
  });
  dialog.addEventListener('close', () => { document.body.classList.remove('locked'); toggle.focus(); });
  body.append(label, results, count, help);
  dialog.append(head, body);
  document.body.append(dialog);
  return toggle;
}
