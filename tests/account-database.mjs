import assert from 'node:assert/strict';

export async function testAccounts({ db, as, cmd, fails, admin, driver, other }) {
  await as(admin);
  const otherBefore = (await db.query('select full_name,role,active,email from public.profiles where id=$1', [other])).rows[0];
  await as(driver);
  const before = (await db.query('select full_name,role,active,email from public.profiles where id=$1', [driver])).rows[0];
  await cmd('profile', { maintenance: false, dispatch: false, reports: true });
  assert.equal((await db.query('select full_name from public.profiles where id=$1', [driver])).rows[0].full_name, before.full_name);
  const key = crypto.randomUUID();
  await cmd('profile', { full_name: '  Updated Driver  ', id: other, role: 'admin', active: false, email: 'forged@example.test', phone: 'forged' }, key);
  await cmd('profile', { full_name: '  Updated Driver  ', id: other, role: 'admin', active: false, email: 'forged@example.test', phone: 'forged' }, key);
  const saved = (await db.query('select full_name,role,active,email from public.profiles where id=$1', [driver])).rows[0];
  assert.deepEqual(saved, { ...before, full_name: 'Updated Driver' });
  let prefs = (await db.query('select maintenance,dispatch,reports from public.notification_preferences where profile_id=$1', [driver])).rows[0];
  assert.deepEqual(prefs, { maintenance: false, dispatch: false, reports: true });
  await cmd('profile', { reports: false });
  prefs = (await db.query('select maintenance,dispatch,reports from public.notification_preferences where profile_id=$1', [driver])).rows[0];
  assert.deepEqual(prefs, { maintenance: false, dispatch: false, reports: false });
  await fails(() => cmd('profile', { full_name: ' ', dispatch: true }), /Full name/);
  await fails(() => cmd('profile', { full_name: 'x'.repeat(121) }), /Full name/);
  await fails(() => cmd('profile', { dispatch: 'false' }), /true or false/);
  await fails(() => cmd('profile', { reports: null }), /true or false/);
  await fails(() => cmd('profile', { role: 'admin' }), /Choose account/);
  assert.equal((await db.query('select dispatch from public.notification_preferences where profile_id=$1', [driver])).rows[0].dispatch, false);
  await fails(() => db.query('update public.profiles set full_name=$1 where id=$2', ['Direct write', driver]), /permission denied/);
  await as(admin);
  assert.deepEqual((await db.query('select full_name,role,active,email from public.profiles where id=$1', [other])).rows[0], otherBefore);
  await cmd('profile', { full_name: 'Updated Admin' });
  assert.equal((await db.query('select full_name from public.profiles where id=$1', [admin])).rows[0].full_name, 'Updated Admin');
  await db.exec('reset role');
  await db.query('delete from public.notification_preferences where profile_id=$1', [driver]);
  await as(driver);
  await cmd('profile', { dispatch: false });
  assert.deepEqual((await db.query('select maintenance,dispatch,reports from public.notification_preferences where profile_id=$1', [driver])).rows[0], { maintenance: true, dispatch: false, reports: true });
  console.log('PASS personal account isolation, partial preference saves, protected role/email fields, validation and idempotency');
}
