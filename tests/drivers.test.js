import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { parseHTML } from 'linkedom';
import { readFileSync } from 'node:fs';
import * as ui from '../src/js/components/ui.js';

const state = { confirmed: true, calls: [], loads: 0 };
globalThis.__driverTest = {
  ui: {
    ...ui,
    confirmAction: async (...args) => { state.confirmation = args; return state.confirmed; },
    toast: (message) => { state.toast = message; },
  },
  api: {
    command: async (...args) => { state.calls.push(['command', ...args]); },
    invoke: async (...args) => { state.calls.push(['invoke', ...args]); },
    exportRows: async () => [],
  },
  table: {
    dataTable: (_target, config) => {
      state.columns = config.columns;
      return { load: async () => { state.loads++; } };
    },
    filterEvents: () => {},
  },
  realtime: { liveUpdates: async (_tables, refresh) => { await refresh(); } },
};
const replacements = {
  '/components/ui.js': ['ui', '$,el,button,badge,fillForm,showDialog,closeDialog,handleForm,confirmAction,options,toast'],
  '/components/table.js': ['table', 'dataTable,filterEvents'],
  '/services/api.js': ['api', 'command,invoke,exportRows,one'],
  '/services/realtime.js': ['realtime', 'liveUpdates'],
};
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const result = nextResolve(specifier, context);
    if (context.parentURL?.endsWith('/pages/admin/drivers.js') &&
      Object.keys(replacements).some(suffix => result.url.endsWith(suffix))) {
      return { ...result, url: result.url + '?driver-test' };
    }
    return result;
  },
  load(url, context, nextLoad) {
    const match = Object.entries(replacements).find(([suffix]) => url.split('?')[0].endsWith(suffix));
    if (!match) return nextLoad(url, context);
    const [, [key, exports]] = match;
    return { format: 'module', shortCircuit: true, source: `export const {${exports}} = globalThis.__driverTest.${key};` };
  },
});
const { setupDriverAccounts } = await import('../src/js/pages/admin/drivers.js');
hooks.deregister();

test('driver deletion is available only for archived accounts and requires confirmation', async () => {
  const { window } = parseHTML(readFileSync('admin/drivers.html', 'utf8'));
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.location = { search: '' };
  await setupDriverAccounts();
  const render = state.columns.find(column => column.label === 'Actions').render;
  const driver = { id: '00000000-0000-4000-8000-000000000002', full_name: 'Archived Driver', active: false };
  const active = render({ ...driver, active: true });
  assert.deepEqual([...active.children].map(node => node.textContent), ['Edit', 'Archive']);
  const archived = render(driver);
  assert.deepEqual([...archived.children].map(node => node.textContent), ['Edit', 'Restore', 'Delete']);
  const remove = archived.lastElementChild;
  assert.ok(remove.classList.contains('danger'));

  state.confirmed = false;
  const initialLoads = state.loads;
  remove.click();
  await new Promise(setImmediate);
  assert.deepEqual(state.calls, []);
  assert.equal(state.loads, initialLoads);
  assert.match(state.confirmation[0], /Permanently delete/);
  assert.match(state.confirmation[1], /Archived Driver/);
  assert.match(state.confirmation[1], /cannot be undone/);

  state.confirmed = true;
  remove.click();
  assert.equal(remove.disabled, true);
  remove.click(); // The shared button helper prevents duplicate submissions.
  await new Promise(setImmediate);
  assert.deepEqual(state.calls, [['invoke', 'manage-driver', { action: 'delete', id: driver.id }]]);
  assert.equal(state.loads, initialLoads + 1);
  assert.equal(state.toast, 'Driver deleted');
  assert.equal(remove.disabled, false);
});

test('manage-driver validates administrator access and delete eligibility before removing a login', async () => {
  let serve;
  const calls = [];
  let checkError = null;
  let authError = null;
  class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
  globalThis.__driverHttpTest = {
    HttpError,
    handler: fn => fn,
    body: req => req.json(),
    authenticate: async (_req, adminOnly) => {
      assert.equal(adminOnly, true);
      if (authError) throw authError;
      return {
        client: { rpc: async (...args) => { calls.push(['check', ...args]); return { error: checkError }; } },
        admin: () => ({ auth: { admin: { deleteUser: async id => { calls.push(['delete', id]); return { error: null }; } } } }),
      };
    },
  };
  globalThis.Deno = { serve: fn => { serve = fn; } };
  const edgeHooks = registerHooks({
    load(url, context, nextLoad) {
      if (!url.endsWith('/_shared/http.ts')) return nextLoad(url, context);
      return { format: 'module', shortCircuit: true, source: 'export const {authenticate,body,handler,HttpError} = globalThis.__driverHttpTest;' };
    },
  });
  try { await import('../supabase/functions/manage-driver/index.ts'); }
  finally { edgeHooks.deregister(); }
  const id = '00000000-0000-4000-8000-000000000002';
  const request = body => new Request('https://example.test', { method: 'POST', body: JSON.stringify(body) });
  authError = new HttpError(403, 'Access denied');
  await assert.rejects(serve(request({ action: 'delete', id })), { status: 403 });
  authError = null;
  await assert.rejects(serve(request({ action: 'delete', id: 'invalid' })), { status: 400 });
  assert.deepEqual(calls, []);
  checkError = { message: 'Archive the driver first' };
  await assert.rejects(serve(request({ action: 'delete', id })), /Archive the driver first/);
  assert.equal(calls.some(([method]) => method === 'delete'), false);
  calls.length = 0;
  checkError = null;
  assert.deepEqual(await serve(request({ action: 'delete', id })), { id, deleted: true });
  assert.deepEqual(calls, [['check', 'check_driver_deletion', { p_driver: id }], ['delete', id]]);
  await assert.rejects(serve(request({ action: 'unknown' })), { status: 400 });
});
