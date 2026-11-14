import { el, button, showDialog, handleForm } from './ui.js';

export function reasonAction(title, context, save, after) {
  const dialog = el('dialog', 'dialog'); dialog.setAttribute('aria-label', title);
  const body = el('div', 'dialog-body'); body.append(el('h2', '', title), el('p', '', context));
  const form = el('form');
  form.innerHTML = '<label>Reason<textarea name="reason" minlength="5" maxlength="4000" required></textarea></label><p class="form-message" role="alert"></p><button class="button danger" type="submit">Confirm</button>';
  body.append(form, button('Close', () => dialog.close())); dialog.append(body); document.body.append(dialog);
  handleForm(form, save, async () => { dialog.close(); await after(); });
  dialog.addEventListener('close', () => { document.body.classList.remove('locked'); dialog._returnFocus?.focus(); dialog.remove(); });
  showDialog(dialog);
}
