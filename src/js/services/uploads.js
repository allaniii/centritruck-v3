import { requireClient } from '../lib/supabase-client.js';
import { config } from '../config.js';
export const deliveryProofBucket = 'delivery-proofs';
const maintenanceBucket = 'maintenance-images';
export function validateImage(file, maxMegabytes = 5) {
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('Choose a JPG, PNG or WebP image.');
  if (file.size > maxMegabytes * 1024 * 1024) throw new Error(`Image must be ${maxMegabytes} MB or smaller.`);
}
export function uploadPath(userId, file, dispatchId, photoId = crypto.randomUUID()) {
  const suffix = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
  validateImage(file);
  const folder = dispatchId ? `${userId}/${dispatchId}` : userId;
  return `${folder}/${photoId}.${suffix}`;
}
export async function uploadImage(file, onProgress = () => {}, savedPath) {
  return uploadPrivateImage(file, onProgress, savedPath, maintenanceBucket);
}
export async function uploadDeliveryProof(file, dispatchId, photoId, onProgress) {
  return uploadPrivateImage(file, onProgress, null, deliveryProofBucket, dispatchId, photoId);
}
function uploadResponseError(xhr, bucket) {
  let response;
  try { response = JSON.parse(xhr.responseText); } catch { /* The server can return plain text. */ }
  const status = Number(response?.statusCode) || xhr.status;
  const reason = [response?.code, response?.error, response?.message].join(' ');
  if (bucket === deliveryProofBucket && /bucket[ _-]*not[ _-]*found|no[_ -]*such[_ -]*bucket/i.test(reason))
    return new Error('Proof-of-delivery photo storage is missing. Ask your administrator to finish the setup.');
  if (status === 401) return new Error('Your session expired. Please sign in again before uploading the photo.');
  if (status === 403 || /row.level security/i.test(reason))
    return new Error('Photo storage denied this upload. If the trip is still active, ask your administrator to check storage permissions.');
  if (status === 413) return new Error('Photo storage rejected the file size. Choose a smaller image.');
  if (status >= 500) return new Error(`Photo storage is temporarily unavailable (HTTP ${status}). Try again shortly.`);
  return new Error(`Photo storage rejected the upload (HTTP ${status}). If retrying fails, contact your administrator.`);
}
async function uploadPrivateImage(file, onProgress, savedPath, bucket, dispatchId, photoId) {
  validateImage(file);
  const client = requireClient();
  const {
    data: { session },
  } = await client.auth.getSession();
  if (!session) throw new Error('Please sign in again.');
  const path = savedPath || uploadPath(session.user.id, file, dispatchId, photoId);
  const parts = path.split('/');
  const name = parts.pop();
  const folder = parts.join('/');
  const expectedFolder = dispatchId ? `${session.user.id}/${dispatchId}` : session.user.id;
  if (folder !== expectedFolder || !/^[0-9a-f-]+\.(jpg|png|webp)$/.test(name)) throw new Error('Invalid private upload path. Choose the photo again.');
  try { await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${config.url}/storage/v1/object/${bucket}/${path}`);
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
        : reject(uploadResponseError(xhr, bucket));
    xhr.onerror = () => reject(new Error('Could not connect to photo storage. Check your connection and retry.'));
    xhr.timeout = 60000;
    xhr.ontimeout = () => reject(new Error('Image upload timed out. Retry with a smaller image.'));
    xhr.send(file);
  });
  } catch (error) {
    // A timeout may occur after storage committed the object. Reconcile the same
    // private path instead of uploading a second orphan on every retry.
    const result = await client.storage.from(bucket).createSignedUrl(path, 60).catch(() => null);
    if (!result?.data?.signedUrl || result.error) throw error;
  }
  return path;
}
