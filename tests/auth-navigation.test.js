import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { parseHTML } from 'linkedom';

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
  const mocks = {
    '/supabase-client.js': 'export const requireClient = () => ({ auth: globalThis.signInTestAuth });',
    '/session.js': 'export const getProfile = async () => ({ active: true, role: "driver" });',
  };
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      return context.parentURL?.endsWith('/auth/login.js?navigation-test') &&
        Object.keys(mocks).some(suffix => result.url.endsWith(suffix))
        ? { ...result, url: result.url + '?navigation-mock' }
        : result;
    },
    load(url, context, nextLoad) {
      const match = Object.keys(mocks).find(suffix => url.endsWith(suffix + '?navigation-mock'));
      return match ? { format: 'module', shortCircuit: true, source: mocks[match] } : nextLoad(url, context);
    },
  });
  try {
    await import('../src/js/auth/login.js?navigation-test');
  } finally {
    hooks.deregister();
  }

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
});
