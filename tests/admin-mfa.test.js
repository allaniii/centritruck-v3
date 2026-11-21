import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { parseHTML } from 'linkedom';
import { mountMfaChallenge, mountMfaEnrollment } from '../src/js/components/admin-mfa.js';

test('administrator enrollment verifies the code, upgrades the session and clears the setup secret', async () => {
  const { document, window } = parseHTML('<html><body><main></main></body></html>');
  globalThis.document = document;
  const target = document.querySelector('main');
  let verified = false;
  const calls = [];
  const client = { auth: { mfa: {
    listFactors: async () => {
      const factors = verified ? [{ id: 'test-factor', friendly_name: 'Authenticator 1' }] : [];
      return { data: { all: factors, totp: factors } };
    },
    enroll: async (options) => {
      calls.push(options);
      return { data: { id: 'test-factor', totp: { qr_code: 'data:image/svg+xml,test', secret: 'SYNTHETICSETUPKEY' } } };
    },
    challengeAndVerify: async ({ factorId, code }) => {
      calls.push({ factorId, code });
      if (code !== '654321') return { error: new Error('Invalid code') };
      verified = true;
      return { error: null };
    },
    getAuthenticatorAssuranceLevel: async () => ({
      data: { currentLevel: verified ? 'aal2' : 'aal1', nextLevel: verified ? 'aal2' : 'aal1' },
    }),
  } } };
  const next = () => new Promise(setImmediate);
  const submit = async code => {
    const form = target.querySelector('form');
    form.querySelector('input').value = code;
    form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    await next();
  };
  let continued = 0;
  await mountMfaEnrollment(target, client);
  assert.match(target.textContent, /MFA is off/);
  target.querySelector('button').click();
  await next();
  assert.deepEqual(calls[0], { factorType: 'totp', friendlyName: 'Authenticator 1' });
  assert.match(target.textContent, /SYNTHETICSETUPKEY/);
  await submit('111111');
  assert.doesNotMatch(target.textContent, /MFA is on/);
  assert.match(target.querySelector('form [role="alert"]').textContent, /Could not verify/);
  await submit('654321');
  assert.deepEqual(calls.at(-1), { factorId: 'test-factor', code: '654321' });
  assert.match(target.textContent, /MFA is on/);
  assert.equal(target.querySelector('img, code'), null);

  verified = false;
  client.auth.mfa.listFactors = async () => ({ data: { totp: [{ id: 'test-factor' }] } });
  await mountMfaChallenge(target, () => { continued++; }, client);
  await submit('654321');
  assert.equal(continued, 1);
});

test('backup enrollment uses a distinct name and explains provider limits', async () => {
  const { document } = parseHTML('<html><body><main></main></body></html>');
  globalThis.document = document;
  const target = document.querySelector('main');
  const primary = { id: 'primary', friendly_name: '' };
  let providerError;
  const calls = [];
  const client = { auth: { mfa: {
    listFactors: async () => ({ data: { all: [primary, { friendly_name: 'Authenticator 3' }], totp: [primary] } }),
    enroll: async options => {
      calls.push(options);
      if (providerError) return { error: providerError };
      return { data: { id: 'backup', totp: { qr_code: 'data:image/svg+xml,test', secret: 'TESTBACKUPKEY' } } };
    },
  } } };
  await mountMfaEnrollment(target, client);
  assert.match(target.textContent, /MFA is on\. 1 authenticator verified/);
  assert.match(target.textContent, /separate device/);
  const start = target.querySelector('button');
  providerError = { code: 'too_many_enrolled_mfa_factors' };
  start.click();
  await new Promise(setImmediate);
  assert.match(target.querySelector('[role="alert"]').textContent, /reached its authenticator limit/);
  providerError = null;
  start.click();
  await new Promise(setImmediate);
  assert.deepEqual(calls.at(-1), { factorType: 'totp', friendlyName: 'Authenticator 4' });
  assert.ok(target.querySelector('img'));
  assert.equal(target.querySelector('[role="alert"]').textContent, '');
});

test('turning off MFA requires a code and removes each factor before showing it off', async () => {
  const { document, window } = parseHTML('<html><body><main></main></body></html>');
  globalThis.document = document;
  const target = document.querySelector('main');
  let factors = [{ id: 'primary' }, { id: 'backup' }];
  let failRemoval = true;
  const calls = [];
  const client = {
    rpc: async name => {
      calls.push(name);
      return { data: name === 'admin_mfa_state' ? factors.length ? 'on' : 'off' : null };
    },
    auth: {
      refreshSession: async () => { calls.push('refresh'); },
      mfa: {
        listFactors: async () => ({ data: { all: factors, totp: factors } }),
        challengeAndVerify: async ({ code }) => {
          calls.push('verify');
          return { error: code === '654321' ? null : new Error('Invalid code') };
        },
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' } }),
        unenroll: async ({ factorId }) => {
          calls.push(factorId);
          if (failRemoval && factorId === 'primary') return { error: { code: 'request_timeout' } };
          factors = factors.filter(factor => factor.id !== factorId);
          return { error: null };
        },
      },
    },
  };
  await mountMfaEnrollment(target, client);
  const turnOff = () => [...target.querySelectorAll('button')].find(node => node.textContent.includes('Turn off MFA')).click();
  turnOff();
  [...target.querySelectorAll('button')].find(node => node.textContent.includes('Cancel')).click();
  await new Promise(setImmediate);
  assert.deepEqual(calls, []);
  turnOff();
  const submit = async code => {
    const form = target.querySelector('form');
    form.querySelector('input').value = code;
    form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    await new Promise(setImmediate);
  };
  await submit('111111');
  assert.deepEqual(calls, ['verify']);
  await submit('654321');
  assert.deepEqual(calls.slice(1), ['verify', 'authorize_admin_mfa_disable', 'backup', 'primary', 'admin_mfa_state']);
  assert.match(target.querySelector('form [role="alert"]').textContent, /still requires verification/);
  failRemoval = false;
  await submit('654321');
  assert.deepEqual(calls.slice(-4), ['authorize_admin_mfa_disable', 'primary', 'admin_mfa_state', 'refresh']);
  assert.match(target.textContent, /MFA is off/);
});

test('Edge authentication requires verified MFA before granting administrator access', async () => {
  let role = 'admin';
  let state = 'verify';
  const stateChecks = [];
  globalThis.__mfaEdgeClient = {
    auth: { getUser: async () => ({ data: { user: { id: 'test-user' } } }) },
    rpc: async name => {
      stateChecks.push(name);
      return { data: state };
    },
    from: () => ({ select: () => ({ eq: () => ({
      single: async () => ({ data: { id: 'test-user', active: true, role } }),
    }) }) }),
  };
  globalThis.Deno = { env: { get: key => ({
    SUPABASE_URL: 'https://example.test',
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"test-key"}',
  })[key] } };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'npm:@supabase/supabase-js@2.118.0') {
        return { url: 'data:text/javascript,export const createClient = () => globalThis.__mfaEdgeClient;', shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.endsWith('/_shared/http.ts')) return next(url, context);
      return {
        format: 'module', shortCircuit: true,
        source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }),
      };
    },
  });
  try {
    const { authenticate } = await import('../supabase/functions/_shared/http.ts');
    const request = new Request('https://example.test/manage-driver', { headers: { Authorization: 'Bearer test-token' } });
    await assert.rejects(authenticate(request, true), { status: 403, message: /Verify your authenticator/ });
    state = 'recovery';
    await assert.rejects(authenticate(request, true), { status: 403 });
    state = 'on';
    assert.equal((await authenticate(request, true)).user.id, 'test-user');
    state = 'off';
    assert.equal((await authenticate(request, true)).user.id, 'test-user');
    role = 'driver';
    await assert.rejects(authenticate(request, true), { status: 403, message: 'Access denied' });
    assert.equal((await authenticate(request)).user.id, 'test-user');
    assert.deepEqual(stateChecks, Array(4).fill('admin_mfa_state'));
  } finally {
    hooks.deregister();
    delete globalThis.Deno;
    delete globalThis.__mfaEdgeClient;
  }
});
