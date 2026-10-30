/** Accessible non-modal disclosure: normal Tab navigation plus Escape/outside close. */
export function disclosure(trigger, panel) {
  trigger.setAttribute('aria-controls', panel.id);
  trigger.setAttribute('aria-expanded', 'false');
  panel.hidden = true;
  const close = (restore = false) => {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restore) trigger.focus();
  };
  trigger.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    trigger.setAttribute('aria-expanded', String(!panel.hidden));
  });
  trigger.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      panel.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      panel.querySelector('a, button')?.focus();
    }
  });
  document.addEventListener('click', (event) => {
    if (!trigger.contains(event.target) && !panel.contains(event.target)) close();
    if (panel.contains(event.target) && event.target.closest('a, button:not([data-theme-toggle])')) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) { event.preventDefault(); close(true); }
  });
  document.addEventListener('focusin', (event) => {
    if (!trigger.contains(event.target) && !panel.contains(event.target)) close();
  });
  return { close };
}
