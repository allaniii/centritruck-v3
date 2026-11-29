import { el, button, showDialog, handleForm } from './ui.js';

export function reasonAction(title, context, save, after) {
  const dialog = el('dialog', 'dialog'); dialog.setAttribute('aria-label', title);
  const head = el('div', 'dialog-head');
  head.append(el('h2', '', title));
  const form = el('form', 'dialog-body reason-action-form');
  const description = el('p', 'muted reason-action-context', context);
  const label = el('label', '', 'Reason');
  const reason = el('textarea');
  reason.name = 'reason';
  reason.minLength = 5;
  reason.maxLength = 4000;
  reason.required = true;
  label.append(reason);
  const message = el('p', 'form-message');
  message.setAttribute('role', 'alert');
  const footer = el('div', 'dialog-footer');
  const confirm = el('button', 'button danger', 'Confirm');
  confirm.type = 'submit';
  footer.append(button('Close', () => dialog.close()), confirm);
  form.append(description, label, message, footer);
  dialog.append(head, form);
  document.body.append(dialog);
  handleForm(form, save, async () => { dialog.close(); await after(); });
  dialog.addEventListener('close', () => { document.body.classList.remove('locked'); dialog._returnFocus?.focus(); dialog.remove(); });
  showDialog(dialog);
}
