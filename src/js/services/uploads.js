import { requireClient } from '../lib/supabase-client.js';
import { config } from '../config.js';
export function validateImage(file) {
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('Choose a JPG, PNG or WebP image.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Image must be 5 MB or smaller.');
}
export function uploadPath(userId, file) {
  const suffix = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
  validateImage(file);
  return `${userId}/${crypto.randomUUID()}.${suffix}`;
}
export async function uploadImage(file, onProgress = () => {}, savedPath) {
  validateImage(file);
  const client = requireClient();
  const {
    data: { session },
  } = await client.auth.getSession();
  if (!session) throw new Error('Please sign in again.');
  const path = savedPath || uploadPath(session.user.id, file);
  const [folder, name, ...rest] = path.split('/');
  if (folder !== session.user.id || rest.length || !/^[0-9a-f-]+\.(jpg|png|webp)$/.test(name)) throw new Error('Invalid private upload path. Choose the photo again.');
  try { await new Promise((resolve, reject) => {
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
  } catch (error) {
    // A timeout may occur after storage committed the object. Reconcile the same
    // private path instead of uploading a second orphan on every retry.
    const result = await client.storage.from('maintenance-images').createSignedUrl(path, 60);
    if (result.error || !result.data?.signedUrl) throw error;
  }
  return path;
}
