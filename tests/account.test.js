import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { parseHTML } from 'linkedom';
import * as ui from '../src/js/components/ui.js';
import { changePassword } from '../src/js/services/account.js';

test('Password changes verify current credentials before updating and reject mismatch, weak input and changed identity', async () => {
  const profile = { id: 'driver', email: 'driver@example.test' };
  const values = { current_password: 'current-password', password: 'new-password-123', confirm_password: 'new-password-123' };
  const calls = [];
  let failSignIn = false, failUpdate = false, userId = profile.id;
  const client = { auth: {
    signInWithPassword: async data => { calls.push(['verify', data]); return { data: { user: { id: userId } }, error: failSignIn ? new Error('Invalid credentials') : null }; },
    updateUser: async data => { calls.push(['update', data]); return { error: failUpdate ? new Error('Password service unavailable') : null }; },
  } };
  await assert.rejects(changePassword(profile, { ...values, confirm_password: 'different' }, client), /do not match/);
  await assert.rejects(changePassword(profile, { ...values, password: 'short' }, client), /12 and 128/);
  await assert.rejects(changePassword(profile, { ...values, password: values.current_password, confirm_password: values.current_password }, client), /different/);
  assert.equal(calls.length, 0);
  failSignIn = true;
  await assert.rejects(changePassword(profile, values, client), /verify your current password/);
  assert.equal(calls.length, 1);
  failSignIn = false; userId = 'other';
  await assert.rejects(changePassword(profile, values, client), /account changed/);
  assert.equal(calls.length, 2);
  userId = profile.id; failUpdate = true;
  await assert.rejects(changePassword(profile, values, client), /service unavailable/);
  failUpdate = false;
  await changePassword(profile, values, client);
  assert.deepEqual(calls.at(-1), ['update', { password: values.password, current_password: values.current_password }]);
});

test('An administrator password change keeps the verified application session', async () => {
  const calls = [];
  const profile = { id: 'admin', role: 'admin', email: 'admin@example.test' };
  const client = { auth: { updateUser: async values => { calls.push(['update', values]); return {}; } } };
  const createVerifier = () => ({ auth: {
    signInWithPassword: async values => { calls.push(['check', values]); return { data: { user: { id: profile.id } } }; },
    signOut: async values => { calls.push(['revoke verifier', values]); return {}; },
  } });
  await changePassword(profile, {
    current_password: 'current-password', password: 'new-password-123', confirm_password: 'new-password-123',
  }, client, createVerifier);
  assert.deepEqual(calls, [
    ['check', { email: profile.email, password: 'current-password' }],
    ['revoke verifier', { scope: 'local' }],
    ['update', { password: 'new-password-123', current_password: 'current-password' }],
  ]);
});

test('My Account loads the correct role, retries failed preferences, saves separate forms and supports security deep links', async () => {
  const { document, window } = parseHTML(readFileSync('driver/account.html', 'utf8'));
  Object.assign(globalThis, { document, window, Node: window.Node, location: { hash: '#security' }, history: { replaceState: (_state, _unused, hash) => { location.hash = hash; } } });
  const handlers = new Map(), writes = [], notices = [];
  let failPrefs = true;
  for (const form of document.querySelectorAll('form')) {
    const inputs = [...form.querySelectorAll('input')];
    inputs.forEach(input => { inputs[input.name] = input; });
    form.elements = inputs;
    form.reset = () => inputs.forEach(input => { if (input.type === 'checkbox') input.checked = true; else input.value = ''; });
  }
  const profile = { id: 'driver', role: 'driver', full_name: 'Test Driver', email: 'driver@example.test', created_at: '2026-11-01T00:00:00Z' };
  globalThis.__accountTest = {
    ui: { ...ui, handleForm: (form, save, after) => handlers.set(form.id, { save, after }), toast: (...args) => notices.push(args) },
    api: {
      one: async (table, _column, id) => {
        assert.equal(id, profile.id);
        if (table === 'notification_preferences') { if (failPrefs) throw new Error('Offline'); return { maintenance: false, dispatch: true, reports: false }; }
        return { phone: '09171234567', license_number: 'ABC-123', license_expiry: '2028-01-01', truck_code: 'TRK-1', plate: 'ABC 123' };
      },
      command: async (...args) => writes.push(args),
    },
  };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (result.url.endsWith('/components/ui.js') || result.url.endsWith('/services/api.js')) return { ...result, url: result.url + '?account-test' };
      return result;
    },
    load(url, context, next) {
      if (url.endsWith('/components/ui.js?account-test')) return { format: 'module', shortCircuit: true, source: 'export const {$,el,button,fillForm,handleForm,tabs,toast,details,icon}=globalThis.__accountTest.ui;' };
      if (url.endsWith('/services/api.js?account-test')) return { format: 'module', shortCircuit: true, source: 'export const {one,command}=globalThis.__accountTest.api;' };
      return next(url, context);
    },
  });
  let setupAccount;
  try { ({ setupAccount } = await import('../src/js/components/account.js')); } finally { hooks.deregister(); }
  await setupAccount({ profile });
  assert.equal(document.querySelector('#panel-security').hidden, false);
  assert.equal(document.querySelector('#panel-profile').hidden, true);
  for (const page of ['admin/account.html', 'driver/account.html']) {
    assert.doesNotMatch(readFileSync(page, 'utf8'), /How your access works/i);
  }
  assert.match(document.querySelector('#driver-account-details').textContent, /ABC-123/);
  assert.equal(document.querySelector('#preference-fields').disabled, true);
  assert.match(document.querySelector('#preferences-status').textContent, /Offline/);
  failPrefs = false;
  document.querySelector('#preferences-status button').click();
  await new Promise(setImmediate);
  assert.equal(document.querySelector('#preference-fields').disabled, false);
  assert.equal(document.querySelector('#preferences-form').elements.maintenance.checked, false);
  const toggles = [...document.querySelectorAll('[data-password-toggle]')];
  assert.equal(toggles.length, 3);
  for (const toggle of toggles) {
    const input = document.getElementById(toggle.getAttribute('aria-controls'));
    assert.equal(toggle.parentElement, input.parentElement);
    assert.equal(toggle.getAttribute('type'), 'button');
    assert.equal(toggle.getAttribute('aria-label'), `Show ${input.dataset.passwordLabel}`);
    assert.ok(toggle.querySelector('svg circle'));
    toggle.click();
    assert.equal(input.type, 'text');
    assert.equal(toggle.getAttribute('aria-pressed'), 'true');
    assert.equal(toggle.getAttribute('aria-label'), `Hide ${input.dataset.passwordLabel}`);
    assert.equal(toggle.querySelector('svg circle'), null);
    toggle.click();
    assert.equal(input.type, 'password');
  }
  await handlers.get('preferences-form').save({ dispatch: false, maintenance: true, reports: false, full_name: 'stale name' }, 'prefs-key');
  assert.deepEqual(writes.at(-1), ['profile', { dispatch: false, maintenance: true, reports: false }, 'prefs-key']);
  await handlers.get('profile-form').save({ full_name: '  New Name  ', role: 'admin', dispatch: true }, 'profile-key');
  assert.deepEqual(writes.at(-1), ['profile', { full_name: 'New Name' }, 'profile-key']);
  document.querySelector('#profile-form').elements.full_name.value = ' New Name ';
  handlers.get('profile-form').after();
  assert.equal(profile.full_name, 'New Name');
  assert.match(notices.at(-1)[0], /Profile updated/);
  toggles.forEach(toggle => toggle.click());
  document.querySelector('#new-password').value = 'sensitive-password';
  handlers.get('password-form').after();
  assert.equal(document.querySelector('#new-password').value, '');
  for (const toggle of toggles) {
    assert.equal(document.getElementById(toggle.getAttribute('aria-controls')).type, 'password');
    assert.equal(toggle.getAttribute('aria-pressed'), 'false');
    assert.ok(toggle.querySelector('svg circle'));
  }
  location.hash = '#preferences'; window.dispatchEvent(new window.Event('hashchange'));
  assert.equal(document.querySelector('#panel-preferences').hidden, false);
});
