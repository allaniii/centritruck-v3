import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { parseHTML } from 'linkedom';
import * as ui from '../src/js/components/ui.js';
import * as api from '../src/js/services/api.js';
import { uploadPath, validateImage } from '../src/js/services/uploads.js';

test('maintenance cancellation prepares a large photo and retries with the same compressed upload', async () => {
  const { document, window } = parseHTML(readFileSync('driver/maintenance.html', 'utf8'));
  Object.assign(globalThis, { document, window, Node: window.Node, location: { search: '?cancel_dispatch=trip' } });
  const form = document.querySelector('#report-form');
  form.elements = Object.fromEntries([...form.querySelectorAll('[name]')].map(field => [field.getAttribute('name'), field]));
  const input = form.elements.image;
  const preview = document.querySelector('#image-preview');
  const status = document.querySelector('#upload-status');
  Object.defineProperties(preview, { naturalWidth: { value: 4000 }, naturalHeight: { value: 3000 } });
  preview.decode = async () => { throw new Error('Decode failed'); };
  const compressed = new Blob(['prepared photo'], { type: 'image/jpeg' });
  const encodes = [];
  const createElement = document.createElement.bind(document);
  document.createElement = (tag, ...args) => {
    const element = createElement(tag, ...args);
    if (tag === 'canvas') {
      element.getContext = () => ({ fillRect() {}, drawImage() {} });
      element.toBlob = (callback, type, quality) => {
        encodes.push([element.width, element.height, type, quality]);
        callback(compressed);
      };
    }
    return element;
  };
  const uploads = [], commands = [];
  const trip = { id: 'trip', truck_id: 'truck', pickup: 'Depot', destination: 'Drop-off', status: 'On the Way' };
  let submit;
  const modules = {
    '/app.js': { startPage: async () => ({ company: {}, profile: { id: 'driver', full_name: 'Demo Driver' } }) },
    '/components/ui.js': { ...ui, handleForm: (_form, callback) => { submit = callback; } },
    '/components/table.js': { dataTable: () => ({ load: async () => {} }) },
    '/services/driver.js': { driverState: async () => ({ truck: { id: 'truck' } }) },
    '/services/api.js': {
      ...api,
      list: async () => ({ rows: [trip] }),
      command: async (...args) => { commands.push(args); if (commands.length === 1) throw new Error('Save interrupted'); },
    },
    '/services/uploads.js': {
      uploadPath, validateImage,
      uploadImage: async (...args) => { uploads.push(args); if (uploads.length === 1) throw new Error('Upload interrupted'); },
    },
    '/services/form-draft.js': { formDraft: () => ({ save() {} }) },
    '/services/realtime.js': { liveUpdates: (_tables, refresh) => refresh() },
  };
  globalThis.__maintenancePhotoModules = modules;
  const suffix = '?maintenance-photo-test';
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      return Object.keys(modules).some(path => result.url.endsWith(path)) ? { ...result, url: result.url + suffix } : result;
    },
    load(url, context, nextLoad) {
      const path = url.endsWith(suffix) && Object.keys(modules).find(path => url.endsWith(path + suffix));
      if (!path) return nextLoad(url, context);
      const exports = Object.keys(modules[path]).filter(name => name !== 'default').join(',');
      return { format: 'module', shortCircuit: true, source: `export const {${exports}} = globalThis.__maintenancePhotoModules[${JSON.stringify(path)}];` };
    },
  });
  try { await import('../src/js/pages/driver/maintenance.js'); }
  finally { hooks.deregister(); delete globalThis.__maintenancePhotoModules; }

  input.files = [new File([new Uint8Array(6 * 1024 * 1024)], 'maintenance.png', { type: 'image/png' })];
  input.dispatchEvent(new window.Event('change'));
  const previewUrl = preview.src;
  assert.equal(status.textContent, '');
  assert.equal(preview.hidden, false);
  const data = { category: 'Brakes', description: 'Brakes need inspection', location: 'Depot' };
  await assert.rejects(submit(data, 'request-key'), /This photo could not be opened/);
  assert.equal(uploads.length, 0);

  preview.decode = async () => {};
  await assert.rejects(submit(data, 'request-key'), /Upload interrupted/);
  await assert.rejects(submit(data, 'request-key'), /Save interrupted/);
  await submit(data, 'request-key');
  assert.deepEqual(encodes, [[1600, 1200, 'image/jpeg', 0.86]]);
  assert.equal(uploads.length, 2);
  assert.equal(uploads[0][0], compressed);
  assert.equal(uploads[1][0], compressed);
  assert.match(uploads[0][2], /^driver\/[0-9a-f-]+\.jpg$/);
  assert.equal(uploads[0][2], uploads[1][2]);
  assert.deepEqual(commands[0], commands[1]);
  assert.equal(commands[0][0], 'cancellation_request');
  assert.equal(commands[0][1].image_path, uploads[0][2]);
  URL.revokeObjectURL(previewUrl);
});
