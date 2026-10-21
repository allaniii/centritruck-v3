/** Isolated hosted TEST project only. Uses real anonymous/driver API credentials, never service_role.
 * This test creates attendance records. See docs/TESTING.md. */
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
const env = process.env;
const names = [
  'CT_TEST_URL',
  'CT_TEST_PUBLISHABLE_KEY',
  'CT_TEST_DRIVER_EMAIL',
  'CT_TEST_DRIVER_PASSWORD',
  'CT_TEST_OTHER_DRIVER_ID',
];
for (const name of names)
  if (!env[name])
    throw new Error(`Set ${name}. Use a dedicated test project, never company production.`);
if (env.CT_ALLOW_TEST_WRITES !== 'yes')
  throw new Error(
    'Set CT_ALLOW_TEST_WRITES=yes to authorize attendance test records in the isolated test project.',
  );
const client = createClient(env.CT_TEST_URL, env.CT_TEST_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const anon = await client.from('profiles').select('*');
assert.ok(anon.error || anon.data.length === 0);
const anonRpc = await client.rpc('command', {
  p_action: 'attendance',
  p_payload: { mode: 'in' },
  p_request_id: crypto.randomUUID(),
});
assert.ok(anonRpc.error);
const login = await client.auth.signInWithPassword({
  email: env.CT_TEST_DRIVER_EMAIL,
  password: env.CT_TEST_DRIVER_PASSWORD,
});
assert.ifError(login.error);
const uid = login.data.user.id;
const profile = await client.from('profiles').select('*');
assert.ifError(profile.error);
assert.equal(profile.data.length, 1);
assert.equal(profile.data[0].id, uid);
assert.equal(profile.data[0].role, 'driver');
assert.ok((await client.from('profiles').update({ role: 'admin' }).eq('id', uid)).error);
assert.ok(
  (await client.from('attendance').insert({ driver_id: env.CT_TEST_OTHER_DRIVER_ID })).error,
);
const cross = await client
  .from('attendance')
  .select('*')
  .eq('driver_id', env.CT_TEST_OTHER_DRIVER_ID);
assert.ifError(cross.error);
assert.equal(cross.data.length, 0);
assert.ok(
  (
    await client.storage
      .from('maintenance-images')
      .upload(
        `${env.CT_TEST_OTHER_DRIVER_ID}/${crypto.randomUUID()}.png`,
        new Blob(['test'], { type: 'image/png' }),
      )
  ).error,
);
const { data: open, error } = await client.from('attendance').select('id').is('time_out', null);
assert.ifError(error);
assert.equal(open.length, 0, 'Close the test driver’s shift before running.');
const requests = await Promise.all(
  Array.from({ length: 5 }, () =>
    client.rpc('command', {
      p_action: 'attendance',
      p_payload: { mode: 'in' },
      p_request_id: crypto.randomUUID(),
    }),
  ),
);
assert.equal(
  requests.filter((r) => !r.error).length,
  1,
  'Exactly one simultaneous time-in must succeed',
);
const params = {
  p_action: 'attendance',
  p_payload: { mode: 'out' },
  p_request_id: crypto.randomUUID(),
};
const first = await client.rpc('command', params);
assert.ifError(first.error);
const retry = await client.rpc('command', params);
assert.ifError(retry.error);
assert.deepEqual(retry.data, first.data);
assert.ok(
  (
    await client.functions.invoke('manage-driver', {
      body: {},
      headers: { Authorization: `Bearer ${login.data.session.access_token}` },
    })
  ).error,
);
await client.auth.signOut();
console.log(
  'PASS hosted anonymous denial, driver RLS, cross-driver storage denial, admin Edge denial and simultaneous attendance/idempotency.',
);
