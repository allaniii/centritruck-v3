import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

test('photo upload reconciles a lost response at the same private path and rejects cross-owner/nested paths', async () => {
  const owner = '00000000-0000-4000-8000-000000000001';
  const requests = [], lookups = [];
  let exists = true, uploadResult;
  globalThis.__uploadRecovery = { requireClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { id: owner }, access_token: 'fixture-token' } } }) },
    storage: { from: () => ({ createSignedUrl: async path => { lookups.push(path); return exists ? { data: { signedUrl: 'https://example.test/private-fixture' } } : { error: new Error('Missing') }; } }) } }),
    config: { url: 'https://example.test', key: 'fixture-key' },
  };
  const priorXHR = globalThis.XMLHttpRequest;
  globalThis.XMLHttpRequest = class {
    upload = {};
    open(method, url) { requests.push({ method, url }); }
    setRequestHeader() {}
    send() { queueMicrotask(() => uploadResult ? uploadResult(this) : this.ontimeout()); }
  };
  const hooks = registerHooks({
    resolve(specifier, context, next) { const result = next(specifier, context); return context.parentURL?.includes('uploads.js') && /\/(supabase-client|config)\.js$/.test(result.url) ? { ...result, url: result.url + '?upload-recovery' } : result; },
    load(url, context, next) {
      if (url.endsWith('supabase-client.js?upload-recovery')) return { format: 'module', shortCircuit: true, source: 'export const {requireClient}=globalThis.__uploadRecovery;' };
      if (url.endsWith('config.js?upload-recovery')) return { format: 'module', shortCircuit: true, source: 'export const {config}=globalThis.__uploadRecovery;' };
      return next(url, context);
    },
  });
  try {
    const { uploadImage, uploadPath, uploadDeliveryProof } = await import('../src/js/services/uploads.js?upload-recovery');
    const file = { type: 'image/png', size: 10 }; const path = uploadPath(owner, file);
    assert.equal(await uploadImage(file, () => {}, path), path);
    assert.equal(lookups[0], path); assert.match(requests[0].url, new RegExp(path + '$'));
    assert.equal(await uploadImage(file, () => {}, path), path); assert.equal(lookups[1], path);
    exists = false; await assert.rejects(uploadImage(file, () => {}, path), /timed out/);
    await assert.rejects(uploadImage(file, () => {}, `other/${crypto.randomUUID()}.png`), /Invalid private upload path/);
    await assert.rejects(uploadImage(file, () => {}, `${owner}/${crypto.randomUUID()}.png/../other`), /Invalid private upload path/);
    assert.equal(requests.length, 3);
    exists = true;
    const dispatch = crypto.randomUUID(), photo = crypto.randomUUID();
    const proofPath = `${owner}/${dispatch}/${photo}.png`;
    assert.equal(await uploadDeliveryProof(file, dispatch, photo, () => {}), proofPath);
    assert.equal(await uploadDeliveryProof(file, dispatch, photo, () => {}), proofPath);
    assert.equal(requests[3].url, `https://example.test/storage/v1/object/delivery-proofs/${proofPath}`);
    assert.equal(requests[4].url, requests[3].url);
    assert.equal(lookups.at(-1), proofPath);
    exists = false;
    const respond = (status, body) => xhr => {
      xhr.status = status;
      xhr.responseText = JSON.stringify(body);
      xhr.onload();
    };
    const retryProof = () => uploadDeliveryProof(file, dispatch, photo, () => {});
    uploadResult = respond(400, { statusCode: '404', message: 'Bucket not found' });
    await assert.rejects(retryProof, /photo storage is missing/);
    uploadResult = respond(400, { statusCode: '403', message: 'new row violates row-level security policy' });
    await assert.rejects(retryProof, /denied this upload/);
    uploadResult = xhr => xhr.onerror();
    await assert.rejects(retryProof, /Could not connect to photo storage/);
  } finally { hooks.deregister(); globalThis.XMLHttpRequest = priorXHR; delete globalThis.__uploadRecovery; }
});
