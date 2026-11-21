import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { parseHTML } from 'linkedom';

async function importLogin(scenario, mocks) {
  const module = `/auth/login.js?${scenario}`;
  const hookSuffix = `?${scenario}-mock`;
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      return context.parentURL?.endsWith(module) && Object.keys(mocks).some(suffix => result.url.endsWith(suffix))
        ? { ...result, url: result.url + hookSuffix }
        : result;
    },
    load(url, context, nextLoad) {
      const match = Object.keys(mocks).find(suffix => url.endsWith(suffix + hookSuffix));
      return match ? { format: 'module', shortCircuit: true, source: mocks[match] } : nextLoad(url, context);
    },
  });
  try {
    await import(`../src/js${module}`);
  } finally {
    hooks.deregister();
  }
}

test('sign-in clears the form leave warning before redirecting to the dashboard', async () => {
  const { document, window } = parseHTML(readFileSync('login.html', 'utf8'));
  const form = document.querySelector('#auth-form');
  form.elements = [...form.querySelectorAll('input, button')];
  for (const field of form.elements) if (field.name) form.elements[field.name] = field;
  form.reportValidity = () => true;
  form.elements.email.value = 'driver@example.test';
  form.elements.password.value = 'test-password';
  const redirects = [];
  function warnsOnLeave() {
    const event = new window.Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }
  Object.assign(globalThis, {
    document, window, Node: window.Node,
    location: { assign: path => redirects.push({ path, warns: warnsOnLeave() }) },
    FormData: class {
      *[Symbol.iterator]() {
        for (const field of form.elements) if (field.name) yield [field.name, field.value];
      }
    },
  });
  globalThis.signInTestAuth = { signInWithPassword: async () => ({ error: true }) };
  globalThis.signInTestProfile = { active: true, role: 'driver' };
  const mocks = {
    '/supabase-client.js': 'export const requireClient = () => ({ auth: globalThis.signInTestAuth, rpc: async () => ({ data: globalThis.signInTestMfaState }) });',
    '/session.js': 'export const getProfile = async () => globalThis.signInTestProfile; export const signOut = async () => {};',
  };
  await importLogin('navigation-test', mocks);

  form.elements.password.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(warnsOnLeave(), true);
  const submit = async () => {
    form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    await new Promise(setImmediate);
  };
  await submit();
  assert.match(form.querySelector('.form-message').textContent, /Unable to sign in/);
  assert.deepEqual(redirects, []);
  globalThis.signInTestAuth.signInWithPassword = async () => ({ error: null });
  await submit();
  assert.deepEqual(redirects, [{ path: '/driver/dashboard.html', warns: false }]);

  globalThis.signInTestProfile.role = 'admin';
  const scenarios = [
    ['off', '/admin/dashboard.html'],
    ['verify', '/login.html?mfa=verify'],
    ['recovery', '/login.html?mfa=verify'],
    ['on', '/admin/dashboard.html'],
  ];
  for (const [state, path] of scenarios) {
    globalThis.signInTestMfaState = state;
    form.elements.password.dispatchEvent(new window.Event('input', { bubbles: true }));
    await submit();
    assert.deepEqual(redirects.at(-1), { path, warns: false });
  }
});

test('MFA replaces the password screen heading and hides its empty recovery footer', async () => {
  globalThis.challengeTestClient = {
    rpc: async () => ({ data: 'verify' }),
    auth: { mfa: { listFactors: async () => ({ data: { totp: [{ id: 'test-factor' }] } }) } },
  };
  const mocks = {
    '/config.js': 'export const configured = true; export const appUrl = path => "/" + path;',
    '/supabase-client.js': 'export const requireClient = () => globalThis.challengeTestClient;',
    '/session.js': 'export const getProfile = async () => ({ active: true, role: "admin" }); export const signOut = async () => {};',
  };
  for (const [page, heading] of [['login', 'Verify your sign-in'], ['reset-password', 'Verify your identity']]) {
    const { document, window } = parseHTML(readFileSync(`${page}.html`, 'utf8'));
    Object.assign(globalThis, { document, window, Node: window.Node, location: { search: '?mfa=verify' } });
    await importLogin(`challenge-test-${page}`, mocks);
    await new Promise(setImmediate);
    const card = document.querySelector('.login-card');
    assert.equal(card.querySelector('h1').textContent, heading);
    assert.equal(card.querySelector('#auth-form').hidden, true);
    assert.equal(card.querySelector('.recovery').hidden, true);
    for (const label of card.querySelectorAll(':scope > p, :scope > .callout')) assert.equal(label.hidden, true);
    const challenge = card.querySelector('.mfa-sign-in');
    assert.equal(challenge.querySelector('input').autocomplete, 'one-time-code');
    assert.equal(challenge.querySelector('button[type="submit"]').textContent, 'Verify code');
    assert.equal(challenge.querySelector('.button.link').textContent, 'Use another account');
  }
});
