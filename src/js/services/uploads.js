import { requireClient } from '../lib/supabase-client.js';
import { config } from '../config.js';
export function validateImage(file) {
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('Choose a JPG, PNG or WebP image.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Image must be 5 MB or smaller.');
}
export async function uploadImage(file, onProgress = () => {}) {
  validateImage(file);
  const client = requireClient();
  const {
    data: { session },
  } = await client.auth.getSession();
  if (!session) throw new Error('Please sign in again.');
  const suffix = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
  const path = `${session.user.id}/${crypto.randomUUID()}.${suffix}`;
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${config.url}/storage/v1/object/maintenance-images/${path}`);
    xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
    xhr.setRequestHeader('apikey', config.key);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(
            new Error(
              'Image upload failed. Check your connection and storage permissions, then retry.',
            ),
          );
    xhr.onerror = () => reject(new Error('Image upload interrupted. Reconnect and retry.'));
    xhr.timeout = 60000;
    xhr.ontimeout = () => reject(new Error('Image upload timed out. Retry with a smaller image.'));
    xhr.send(file);
  });
  return path;
}
