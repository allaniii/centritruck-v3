import { button, el, showDialog } from './ui.js';
import { requireClient } from '../lib/supabase-client.js';
import { deliveryProofBucket, uploadDeliveryProof, validateImage } from '../services/uploads.js';
import { errorMessage } from '../utils/format.js';
import { compressPhoto, maxOriginalPhotoMegabytes } from '../utils/photo-compression.js';

export function confirmDeliveryWithPhoto(dispatch, save) {
  return new Promise(resolve => {
    const dialog = el('dialog', 'dialog delivery-proof-dialog');
    dialog.setAttribute('aria-label', 'Proof of delivery');
    const head = el('div', 'dialog-head');
    head.append(el('h2', '', 'Proof of delivery'));
    const body = el('div', 'dialog-body');
    const choices = el('div', 'delivery-proof-choices');
    const preview = el('img', 'delivery-proof-image');
    preview.alt = 'Selected proof-of-delivery photo';
    preview.hidden = true;
    const progress = el('p', 'muted');
    progress.setAttribute('role', 'status');
    const message = el('p', 'form-message');
    message.setAttribute('role', 'alert');
    const footer = el('div', 'dialog-footer');
    let selection, previewUrl, busy = false, completed = false;
    const pickers = [];

    for (const [label, capture] of [['Take photo', true], ['Choose from gallery', false]]) {
      const input = el('input');
      input.type = 'file';
      input.accept = 'image/jpeg,image/png,image/webp';
      if (capture) input.setAttribute('capture', 'environment');
      input.hidden = true;
      const picker = button(label, () => input.click());
      if (capture) picker.autofocus = true;
      pickers.push(picker);
      choices.append(picker, input);
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file || busy) return;
        message.textContent = '';
        progress.textContent = '';
        selection = null;
        confirm.disabled = true;
        preview.hidden = true;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = null;
        try {
          validateImage(file, maxOriginalPhotoMegabytes);
        } catch (error) {
          message.textContent = errorMessage(error);
          return;
        }
        const url = URL.createObjectURL(file);
        previewUrl = url;
        preview.src = url;
        progress.textContent = 'Preparing photo…';
        try {
          await preview.decode();
        } catch {
          if (previewUrl === url && dialog.open) {
            progress.textContent = '';
            message.textContent = 'This photo could not be opened. Choose another image.';
          }
          return;
        }
        if (previewUrl !== url || !dialog.open) return;
        try {
          const photo = await compressPhoto(file, preview);
          if (previewUrl !== url || !dialog.open) return;
          validateImage(photo);
          if (photo !== file) {
            previewUrl = URL.createObjectURL(photo);
            preview.src = previewUrl;
            URL.revokeObjectURL(url);
          }
          selection = { file: photo, key: crypto.randomUUID(), path: null };
          progress.textContent = '';
          preview.hidden = false;
          confirm.disabled = false;
        } catch (error) {
          if (previewUrl === url && dialog.open) {
            progress.textContent = '';
            message.textContent = errorMessage(error);
          }
        }
      });
    }

    const cancel = button('Cancel', () => dialog.close());
    const confirm = button('Confirm delivery', async () => {
      if (!selection || busy) return;
      busy = true;
      [...pickers, cancel].forEach(control => { control.disabled = true; });
      message.textContent = '';
      try {
        if (!selection.path) {
          progress.textContent = 'Uploading photo…';
          selection.path = await uploadDeliveryProof(selection.file, dispatch.id, selection.key, percent => {
            progress.textContent = percent === 100 ? 'Saving photo…' : `Uploading photo… ${percent}%`;
          });
        }
        progress.textContent = 'Recording delivery…';
        await save(selection.path, selection.key);
        completed = true;
        dialog.close();
      } catch (error) {
        progress.textContent = '';
        message.textContent = errorMessage(error);
      } finally {
        busy = false;
        [...pickers, cancel].forEach(control => { control.disabled = false; });
      }
    }, 'primary');
    confirm.disabled = true;
    footer.append(cancel, confirm);
    body.append(
      el('p', '', `Add a photo of the package at the drop-off for ${dispatch.code}.`),
      el('p', 'muted', 'Avoid including people or IDs. JPG, PNG, or WebP up to 20 MB before compression.'),
      choices, preview, progress, message,
    );
    dialog.append(head, body, footer);
    document.body.append(dialog);
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    dialog.addEventListener('close', () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      dialog.remove();
      resolve(completed);
    });
    showDialog(dialog);
  });
}

export async function viewDeliveryProof(dispatch) {
  const storage = requireClient().storage.from(deliveryProofBucket);
  const { data, error } = await storage.createSignedUrl(dispatch.proof_image_path, 60);
  if (error) throw error;
  const dialog = el('dialog', 'dialog');
  const title = `Proof of delivery for ${dispatch.code}`;
  dialog.setAttribute('aria-label', title);
  const head = el('div', 'dialog-head');
  head.append(el('h2', '', title), button('Close', () => dialog.close()));
  const body = el('div', 'dialog-body');
  const image = el('img', 'delivery-proof-image');
  image.alt = title;
  const message = el('p', 'form-message');
  message.setAttribute('role', 'alert');
  image.addEventListener('error', () => {
    image.hidden = true;
    message.textContent = 'Could not load the delivery photo. Close this window and try again.';
  });
  image.src = data.signedUrl;
  body.append(image, message);
  dialog.append(head, body);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  showDialog(dialog);
}
