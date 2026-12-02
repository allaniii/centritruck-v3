import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { testCancellations } from './cancellation-database.mjs';
import { testAccounts } from './account-database.mjs';
import { testWorkflowGaps } from './workflow-gaps.mjs';

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema storage;
  create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}');
  create table auth.mfa_factors(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade,status text not null);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
  grant usage on schema auth to authenticated,anon,service_role;
  grant execute on function auth.uid() to authenticated,anon,service_role;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant select,insert,delete on storage.objects to authenticated;
  create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$;
`);
for (const name of readdirSync('supabase/migrations')
  .filter((n) => n.endsWith('.sql'))
  .sort()) {
  await db.exec(readFileSync(`supabase/migrations/${name}`, 'utf8'));
}
console.log(
  'PASS fresh schema, functions, RLS, views, storage policies and publication installation',
);
assert.equal((await db.query(`
  select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','private') and
    (p.proname in ('feature_enabled','require_feature','command_full','notify_full','report_summary_full')
      or p.prosrc ilike '%preview_mode%' or p.prosrc ilike '%Feature Locked%')
`)).rows[0].n, 0);
assert.equal((await db.query(`
  select count(*)::int n from information_schema.columns
  where table_schema='public' and table_name='company_settings' and column_name='preview_mode'
`)).rows[0].n, 0);
assert.equal((await db.query(`
  select count(*)::int n from pg_policies
  where coalesce(qual,'')||coalesce(with_check,'') ilike '%feature_enabled%'
`)).rows[0].n, 0);
assert.equal((await db.query(`select prosecdef from pg_proc where oid='public.report_summary(date,date)'::regprocedure`)).rows[0].prosecdef, false);
console.log('PASS preview gates, switch and policy restrictions removed; reports retain caller permissions');
await db.exec('begin');
const provisionedDriver = crypto.randomUUID();
const provisionKey = crypto.randomUUID();
await db.query("insert into auth.users(id,email,raw_user_meta_data) values($1,'provision-test@example.test',$2::jsonb)", [provisionedDriver, JSON.stringify({ full_name: 'Provision Test' })]);
await db.query('update auth.users set raw_app_meta_data=$2::jsonb where id=$1', [provisionedDriver, JSON.stringify({ provision_key: provisionKey, phone: '09171234567', license_number: 'N01-23-456789', license_expiry: '2030-12-31' })]);
const savedDriver = (await db.query('select phone,license_number,license_expiry::text from public.drivers where id=$1', [provisionedDriver])).rows[0];
assert.deepEqual(savedDriver, { phone: '09171234567', license_number: 'N01-23-456789', license_expiry: '2030-12-31' });
assert.equal((await db.query('select provision_key::text from public.profiles where id=$1', [provisionedDriver])).rows[0].provision_key, provisionKey);
await db.query("update public.drivers set phone='09999999999',license_number='EDITED',license_expiry='2031-01-01' where id=$1", [provisionedDriver]);
await db.query("update auth.users set raw_app_meta_data=raw_app_meta_data || '{\"provider\":\"email\"}'::jsonb where id=$1", [provisionedDriver]);
assert.equal((await db.query('select phone,license_number from public.drivers where id=$1', [provisionedDriver])).rows[0].phone, '09999999999');
assert.equal((await db.query('select license_number from public.drivers where id=$1', [provisionedDriver])).rows[0].license_number, 'EDITED');
await db.exec('rollback');
console.log('PASS staged Auth provisioning saves contact/license details and request key without overwriting later edits');

const admin = '00000000-0000-4000-8000-000000000001',
  driver = '00000000-0000-4000-8000-000000000002',
  other = '00000000-0000-4000-8000-000000000003';
await db.query(
  `insert into auth.users(id,email,raw_user_meta_data) values($1,'admin@example.test','{"full_name":"Test Admin"}'),($2,'driver@example.test','{"full_name":"Driver One","role":"admin"}'),($3,'other@example.test','{"full_name":"Driver Two"}')`,
  [admin, driver, other],
);
await db.query(`update public.profiles set role='admin' where id=$1`, [admin]);
let current = admin;
async function as(id, role = 'authenticated', aal = id === admin ? 'aal2' : 'aal1', amr = []) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claims',$2,false)`, [id || '', JSON.stringify({ aal, amr })]);
  await db.exec(`set role ${role}`);
  current = id;
}
async function cmd(action, payload, key = crypto.randomUUID()) {
  return (
    await db.query('select public.command($1,$2::jsonb,$3::uuid) as result', [
      action,
      JSON.stringify(payload),
      key,
    ])
  ).rows[0].result;
}
async function fails(fn, pattern) {
  let failed = false;
  try {
    await fn();
  } catch (e) {
    failed = true;
    if (pattern) assert.match(e.message, pattern);
  }
  assert.ok(failed, 'Expected rejection');
}
await db.query("insert into storage.objects(bucket_id,name) values('maintenance-images',$1)", [`${driver}/mfa-fixture.png`]);
const mfaState = async () => (await db.query('select public.admin_mfa_state() as state')).rows[0].state;
const primaryFactor = (await db.query("insert into auth.mfa_factors(user_id,status) values($1,'unverified') returning id", [admin])).rows[0].id;
await as(admin, 'authenticated', 'aal1');
assert.equal(await mfaState(), 'off');
assert.equal((await db.query('select count(*)::int n from public.profiles')).rows[0].n, 3);
await db.exec('reset role');
await db.query("update auth.mfa_factors set status='verified' where id=$1", [primaryFactor]);
for (const aal of ['aal1', null]) {
  await as(admin, 'authenticated', aal);
  assert.equal(await mfaState(), 'verify');
  assert.deepEqual((await db.query('select id from public.profiles')).rows, [{ id: admin }]);
  assert.equal((await db.query('select count(*)::int n from public.company_settings')).rows[0].n, 0);
  assert.equal((await db.query('select count(*)::int n from storage.objects')).rows[0].n, 0);
  await fails(() => cmd('area_save', { name: 'MFA required', policy: 'unrestricted', active: true }), /active account is required/i);
  await fails(() => db.query("select public.export_snapshot('truck_overview')"), /Administrator access required/);
}
await as(admin);
assert.equal(await mfaState(), 'on');
assert.equal((await db.query('select count(*)::int n from public.profiles')).rows[0].n, 3);
assert.equal((await db.query("select count(*)::int n from storage.objects where name like '%mfa-fixture.png'")).rows[0].n, 1);
await db.query("delete from storage.objects where name like '%mfa-fixture.png'");
await fails(() => db.query('select public.authorize_admin_mfa_disable()'), /fresh authenticator code/);
await db.exec('reset role');
await db.query('delete from auth.mfa_factors where id=$1', [primaryFactor]);
await as(admin);
assert.equal(await mfaState(), 'recovery');
await fails(() => db.query("select public.export_snapshot('truck_overview')"), /Administrator access required/);
await db.exec('reset role');
await db.query("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [primaryFactor, admin]);
const backupFactor = (await db.query("insert into auth.mfa_factors(user_id,status) values($1,'verified') returning id", [admin])).rows[0].id;
const freshCode = [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }];
await as(driver, 'authenticated', 'aal2', freshCode);
await fails(() => db.query('select public.authorize_admin_mfa_disable()'), /active administrator/);
await as(admin, 'authenticated', 'aal2', [{ method: 'totp', timestamp: freshCode[0].timestamp - 300 }]);
await fails(() => db.query('select public.authorize_admin_mfa_disable()'), /fresh authenticator code/);
await as(admin, 'authenticated', 'aal2', freshCode);
await db.query('select public.authorize_admin_mfa_disable()');
await db.exec('reset role');
await db.query('delete from auth.mfa_factors where id=$1', [backupFactor]);
await as(admin, 'authenticated', 'aal1');
assert.equal(await mfaState(), 'verify');
await db.exec('reset role');
await db.query('delete from auth.mfa_factors where id=$1', [primaryFactor]);
await as(admin, 'authenticated', 'aal1');
assert.equal(await mfaState(), 'off');
assert.equal((await db.query('select count(*)::int n from public.profiles')).rows[0].n, 3);
console.log('PASS optional admin MFA, enrollment enforcement, lost-factor recovery, fresh verification and complete disable');
await cmd('area_save', { name: 'Test unrestricted', policy: 'unrestricted', active: true });
await cmd('settings', {
  name: 'Test Fleet',
  phone: '',
  email: '',
  address: '',
  due_soon_days: 14,
  default_area: 'Test unrestricted',
});
const truckDetails = {
  plate: 'TEST 1234',
  type: 'Cargo Truck',
  make: 'Test',
  model: 'One',
  base_status: 'Available',
};
const truck = await cmd('truck_save', { ...truckDetails, engine_number: 'TEST-ENGINE-1' });
await cmd('truck_save', { ...truckDetails, id: truck.id });
assert.equal((await db.query('select engine_number from public.trucks where id=$1', [truck.id])).rows[0].engine_number, 'TEST-ENGINE-1');
await cmd('assign', { truck_id: truck.id, driver_id: driver });
await as(driver);
assert.equal((await db.query('select role from public.profiles')).rows[0].role, 'driver');
assert.equal((await db.query('select count(*)::int n from public.profiles')).rows[0].n, 1);
await fails(() => db.exec(`update public.profiles set role='admin'`), /permission denied/);
await fails(() => cmd('truck_save', { plate: 'FORGED 9', type: 'Cargo Truck' }), /Administrator/);
await fails(
  () => db.query('insert into public.attendance(driver_id) values($1)', [other]),
  /permission denied/,
);
console.log('PASS driver role cannot be forged with metadata, direct writes or admin RPCs');
const inKey = crypto.randomUUID();
const shift = await cmd('attendance', { mode: 'in' }, inKey);
assert.deepEqual(await cmd('attendance', { mode: 'in' }, inKey), shift);
await fails(() => cmd('attendance', { mode: 'in' }), /active shift/);
await fails(() => cmd('attendance', { mode: 'out' }, inKey), /reused/);
await cmd('attendance', { mode: 'out' });
await fails(() => cmd('attendance', { mode: 'out' }), /Time in/);
assert.equal((await db.query('select count(*)::int n from public.attendance')).rows[0].n, 1);
await as(other);
assert.equal((await db.query('select count(*)::int n from public.attendance')).rows[0].n, 0);
assert.equal((await db.query('select count(*)::int n from public.trucks')).rows[0].n, 0);
console.log('PASS attendance idempotency, duplicate prevention and cross-driver isolation');
await as(admin);
const start = new Date(Date.now() - 60000).toISOString(),
  end = new Date(Date.now() + 3600000).toISOString();
const payload = {
  truck_id: truck.id,
  driver_id: driver,
  area: 'Test unrestricted',
  starts_at: start,
  ends_at: end,
  pickup: 'Cavite',
  destination: 'Manila',
};
const dispatch = await cmd('dispatch_save', payload);
await fails(() => cmd('dispatch_save', payload), /overlapping/);
await fails(
  () =>
    cmd('service_save', {
      truck_id: truck.id,
      service_type: 'Oil',
      starts_at: start,
      ends_at: end,
      status: 'Scheduled',
      priority: 'Medium',
    }),
  /conflicts/,
);
await fails(
  () => cmd('driver_save', { id: driver, full_name: 'Driver One', active: false }),
  /Close active/,
);
await fails(() => cmd('assign', { truck_id: truck.id, driver_id: other }), /Finish or cancel/);
await as(other);
assert.equal((await db.query('select count(*)::int n from public.dispatches')).rows[0].n, 0);
await fails(() => cmd('delivery', { id: dispatch.id, status: 'On the Way' }), /unavailable/);
await as(driver);
const dispatchNotice = (await db.query('select * from public.notifications where record_id=$1', [dispatch.id])).rows[0];
assert.equal(dispatchNotice.body, 'Cavite → Manila');
assert.match(dispatchNotice.background_context, /Driver One.*TRK-.*Asia\/Manila/);
assert.match(dispatchNotice.tidbit, /Scheduled/);
assert.equal(dispatchNotice.type, 'info');
await fails(() => cmd('delivery', { id: dispatch.id, status: 'Delivered' }), /On the Way/);
const departKey = crypto.randomUUID();
await cmd('delivery', { id: dispatch.id, status: 'On the Way' }, departKey);
await cmd('delivery', { id: dispatch.id, status: 'On the Way' }, departKey);
await cmd('delivery', { id: dispatch.id, status: 'Not Yet Delivered' });
assert.equal(
  (await db.query(`select status from public.dispatches`)).rows[0].status,
  'Not Yet Delivered',
);
const proofPath = `${driver}/${dispatch.id}/${crypto.randomUUID()}.png`;
const insertProof = path => db.query("insert into storage.objects(bucket_id,name) values('delivery-proofs',$1)", [path]);
const complete = { id: dispatch.id, status: 'Delivered', proof_image_path: proofPath };
await fails(() => cmd('delivery', { id: dispatch.id, status: 'Delivered' }), /proof-of-delivery photo/);
await fails(() => cmd('delivery', complete), /proof-of-delivery photo/);
await fails(() => insertProof(`${driver}/${crypto.randomUUID()}/${crypto.randomUUID()}.png`), /row-level security/);
await as(other);
await fails(() => insertProof(proofPath), /row-level security/);
await as(driver);
await insertProof(proofPath);
await fails(() => cmd('delivery', { ...complete, proof_image_path: proofPath.replace(driver, other) }), /proof-of-delivery photo/);
const finishKey = crypto.randomUUID();
assert.deepEqual(await cmd('delivery', complete, finishKey), await cmd('delivery', complete, finishKey));
assert.equal((await db.query('select proof_image_path from public.dispatch_overview where id=$1', [dispatch.id])).rows[0].proof_image_path, proofPath);
await as(other);
assert.equal((await db.query('select name from storage.objects where name=$1', [proofPath])).rows.length, 0);
await as(admin);
assert.equal((await db.query('select name from storage.objects where name=$1', [proofPath])).rows[0].name, proofPath);
assert.equal((await db.query('delete from storage.objects where name=$1 returning id', [proofPath])).rows.length, 0);
await as(driver);
await fails(() => cmd('delivery', { id: dispatch.id, status: 'On the Way' }), /already closed/);
assert.equal(
  (await db.query('select count(*)::int n from public.delivery_status_logs')).rows[0].n,
  4,
);
console.log(
  'PASS dispatch overlap, assignment/service conflicts, lifecycle and idempotent completion with private trip-scoped photo',
);
const reportKey = crypto.randomUUID();
await fails(() => cmd('report', { category: 'Brakes', description: 'Missing photo report', priority: 'Urgent' }), /photo is required/);
await fails(() => cmd('report', { category: 'Brakes', description: 'Forged photo report', image_path: `${other}/forged.jpg` }), /Upload the image/);
await db.query("insert into storage.objects(bucket_id,name) values('maintenance-images',$1)", [`${driver}/brakes.png`]);
const report = await cmd(
  'report',
  { category: 'Brakes', description: 'Test brake inspection needed', priority: 'Urgent', image_path: `${driver}/brakes.png` },
  reportKey,
);
const suggestedReport = (await db.query('select suggested_priority,priority,priority_reviewed_at from public.report_overview where id=$1', [report.id])).rows[0];
assert.deepEqual(suggestedReport, { suggested_priority: 'High', priority: 'High', priority_reviewed_at: null });
await fails(() => cmd('report_review', { id: report.id, status: 'Reviewed', priority: 'Urgent', action_taken: 'Driver cannot set final priority' }), /Administrator/);
assert.equal(
  (await db.query('select truck_id from public.maintenance_reports')).rows[0].truck_id,
  truck.id,
);
await db.query(`insert into storage.objects(bucket_id,name) values('maintenance-images',$1)`, [
  `${driver}/sample.png`,
]);
await fails(
  () =>
    db.query(`insert into storage.objects(bucket_id,name) values('maintenance-images',$1)`, [
      `${other}/sample.png`,
    ]),
  /row-level security/,
);
await cmd('report', {
  category: 'Lights',
  description: 'Test lights problem',
  priority: 'Low',
  image_path: `${driver}/sample.png`,
});
assert.equal(
  (
    await db.query(`delete from storage.objects where name=$1 returning id`, [
      `${driver}/sample.png`,
    ])
  ).rows.length,
  0,
);
await as(other);
assert.equal((await db.query(`select * from storage.objects`)).rows.length, 0);
assert.equal(
  (await db.query('select count(*)::int n from public.maintenance_reports')).rows[0].n,
  0,
);
console.log(
  'PASS maintenance assignment resolution, private image ownership and linked-image retention',
);
await as(admin);
const deliveryNotices = (await db.query('select * from public.notifications where record_id=$1 order by created_at', [dispatch.id])).rows;
assert.equal(deliveryNotices.filter(n => n.title === 'Delivery update: On the Way').length, 1);
assert.equal(deliveryNotices.find(n => n.title === 'Delivery update: Not Yet Delivered').type, 'warning');
assert.equal(deliveryNotices.find(n => n.title === 'Delivery update: Delivered').type, 'success');
const reportNotice = (await db.query('select * from public.notifications where record_id=$1', [report.id])).rows[0];
assert.equal(reportNotice.body, 'Brakes: Test brake inspection needed');
assert.match(reportNotice.background_context, /driver reported an issue/);
assert.match(reportNotice.tidbit, /High priority/);
assert.equal(reportNotice.type, 'warning');
await cmd('notification', { id: reportNotice.id });
assert.ok((await db.query('select read_at from public.notifications where id=$1', [reportNotice.id])).rows[0].read_at);
await as(other);
assert.equal((await db.query('select count(*)::int n from public.notifications')).rows[0].n, 0);
await cmd('notification', { id: reportNotice.id });
await as(admin);
assert.equal((await db.query('select body from public.notifications where id=$1', [reportNotice.id])).rows[0].body, reportNotice.body);
await as(driver);
assert.equal((await db.query('select tidbit from public.notifications where id=$1', [dispatchNotice.id])).rows[0].tidbit, dispatchNotice.tidbit);
await as(admin);
console.log('PASS notification event snapshots, severity, idempotency, read tracking and recipient isolation');
await db.exec('begin');
await db.exec('reset role');
await db.query(`
  insert into public.notifications(recipient_id,title,kind)
  select $1::uuid, 'Bulk read fixture', 'attendance' from generate_series(1,15)
  union all select $2::uuid, 'Bulk read fixture', 'attendance'
`, [driver, other]);
const existingRead = (await db.query(`
  insert into public.notifications(recipient_id,title,kind,read_at)
  values($1,'Read before bulk action','attendance','2000-01-01T00:00:00Z') returning id
`, [driver])).rows[0];
await as(driver);
const bulkReadKey = crypto.randomUUID();
const bulkRead = await cmd('notification_read_all', {}, bulkReadKey);
assert.equal((await db.query('select count(*)::int n from public.notifications where read_at is null')).rows[0].n, 0);
assert.equal((await db.query('select extract(year from read_at)::int as year from public.notifications where id=$1', [existingRead.id])).rows[0].year, 2000);
await db.exec('reset role');
assert.equal((await db.query('select count(*)::int n from public.notifications where recipient_id=$1 and read_at is null', [other])).rows[0].n, 1);
await db.query("insert into public.notifications(recipient_id,title,kind) values($1,'Arrived after bulk action','attendance')", [driver]);
await as(driver);
assert.deepEqual(await cmd('notification_read_all', {}, bulkReadKey), bulkRead);
assert.equal((await db.query('select count(*)::int n from public.notifications where read_at is null')).rows[0].n, 1);
await db.exec('rollback');
await as(admin);
console.log('PASS bulk notification read covers every page, preserves recipient isolation and leaves newer notifications unread on retry');
const reportRevision = async () => (await db.query('select revision from public.report_overview where id=$1', [report.id])).rows[0].revision;
const assessment = { id: report.id, status: 'Reviewed', priority: 'Urgent', action_taken: 'Assessed with evidence' };
await fails(() => cmd('report_review', assessment), /report changed/);
const reviewPayload = { ...assessment, expected_report_revision: await reportRevision() };
await fails(() => cmd('report_review', { ...reviewPayload, priority: null }), /Confirm the report priority/);
const reviewKey = crypto.randomUUID();
const reviewed = await cmd('report_review', reviewPayload, reviewKey);
assert.deepEqual(await cmd('report_review', reviewPayload, reviewKey), reviewed);
await fails(() => cmd('report_review', { ...reviewPayload, action_taken: 'Older assessment' }), /report changed/);
const confirmedReport = (await db.query('select priority,suggested_priority,priority_reviewed_by from public.report_overview where id=$1', [report.id])).rows[0];
assert.deepEqual(confirmedReport, { priority: 'Urgent', suggested_priority: 'High', priority_reviewed_by: admin });
console.log('PASS maintenance photo required, driver priority ignored, admin priority confirmation and preserved suggestion');

await db.exec('begin');
await cmd('area_save', { name: 'Weekly setup regression', policy: 'rules', active: true });
async function workflowFails(fn, pattern) {
  await db.exec('savepoint workflow_failure');
  try { await fails(fn, pattern); }
  finally { await db.exec('rollback to savepoint workflow_failure; release savepoint workflow_failure'); }
}
const weeklyKey = crypto.randomUUID();
const weeklyPayload = { area: 'Weekly setup regression', rules: [{ weekday: 1, digits: '12', start_time: '07:00', end_time: '10:00' }, { weekday: 1, digits: '12', start_time: '17:00', end_time: '20:00' }] };
await cmd('coding_schedule_save', weeklyPayload, weeklyKey);
await cmd('coding_schedule_save', weeklyPayload, weeklyKey);
assert.equal((await db.query("select count(*)::int n from public.coding_rules where area='Weekly setup regression'")).rows[0].n, 2);
await workflowFails(() => cmd('coding_schedule_save', { ...weeklyPayload, rules: [{ weekday: 1, digits: 'X', start_time: '07:00', end_time: '10:00' }] }), /check constraint/);
assert.equal((await db.query("select count(*)::int n from public.coding_rules where area='Weekly setup regression'")).rows[0].n, 2);
await as(driver);
await workflowFails(() => cmd('coding_schedule_save', weeklyPayload), /Administrator/);
await workflowFails(() => cmd('truck_availability', { id: truck.id, base_status: 'Out of Service' }), /Administrator/);
await as(admin);
const futureStart = Date.now() + 3 * 86400000;
const futureTrip = { ...payload, starts_at: new Date(futureStart).toISOString(), ends_at: new Date(futureStart + 3600000).toISOString() };
const firstReservation = await cmd('dispatch_save', futureTrip);
await cmd('dispatch_save', { ...futureTrip, starts_at: new Date(futureStart + 7200000).toISOString(), ends_at: new Date(futureStart + 10800000).toISOString() });
await workflowFails(() => cmd('dispatch_save', futureTrip), /overlapping/);
await db.exec('reset role');
await db.query("update public.dispatches set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' where id=$1", [firstReservation.id]);
await as(admin);
const additionalTrip = { ...futureTrip, starts_at: new Date(futureStart + 14400000).toISOString(), ends_at: new Date(futureStart + 18000000).toISOString() };
const pickerStatus = (await db.query("select status from public.dispatch_truck_options('Test unrestricted',$1,$2) where truck_id=$3", [additionalTrip.starts_at, additionalTrip.ends_at, truck.id])).rows[0].status;
assert.equal(pickerStatus, 'Available');
assert.equal((await db.query("select public.truck_eligibility($1,'Test unrestricted',$2,$3) as eligibility", [truck.id, additionalTrip.starts_at, additionalTrip.ends_at])).rows[0].eligibility.status, 'Available');
assert.equal((await db.query('select status from public.truck_overview where id=$1', [truck.id])).rows[0].status, 'Available');
await cmd('dispatch_save', additionalTrip);
await db.exec('reset role');
await db.query("update public.dispatches set status='On the Way',departed_at=starts_at where id=$1", [firstReservation.id]);
await as(admin);
assert.equal((await db.query("select status from public.dispatch_truck_options('Test unrestricted',now(),now()+interval '15 minutes') where truck_id=$1", [truck.id])).rows[0].status, 'Schedule conflict');
const laterTrip = { ...futureTrip, starts_at: new Date(futureStart + 21600000).toISOString(), ends_at: new Date(futureStart + 25200000).toISOString() };
assert.equal((await db.query("select status from public.dispatch_truck_options('Test unrestricted',$1,$2) where truck_id=$3", [laterTrip.starts_at, laterTrip.ends_at, truck.id])).rows[0].status, 'Available');
await cmd('dispatch_save', laterTrip);
await db.exec('reset role');
await db.query("update public.dispatches set status='Scheduled',departed_at=null where id=$1", [firstReservation.id]);
await as(admin);
await cmd('truck_availability', { id: truck.id, base_status: 'Out of Service' });
const secondTruck = await cmd('truck_save', { plate: 'OUTAGE 99', type: 'Cargo', make: 'Test', model: 'Two', base_status: 'Available' });
await cmd('truck_availability', { id: secondTruck.id, base_status: 'Out of Service' });
assert.equal((await db.query("select count(*)::int n from public.trucks where base_status='Out of Service'")).rows[0].n, 2);
assert.equal((await db.query("select count(*)::int n from public.dispatches where truck_id=$1 and status='Scheduled'", [truck.id])).rows[0].n, 4);
await workflowFails(() => cmd('dispatch_save', { ...futureTrip, starts_at: new Date(futureStart + 28800000).toISOString(), ends_at: new Date(futureStart + 32400000).toISOString() }), /out of service/);
await db.exec('rollback');
console.log('PASS atomic weekly coding setup, multiple queued trips, multiple unavailable trucks and preserved affected dispatches');
await cmd('area_save', { name: 'Test coding', policy: 'rules', active: true });
assert.equal(
  (
    await db.query(
      `select private.coding_check('TEST 1234','Missing',now(),now()+interval '1 hour') s`,
    )
  ).rows[0].s,
  'Policy not configured',
);
await cmd('rule_save', {
  area: 'Test coding',
  weekday: 1,
  digits: '4',
  start_time: '22:00',
  end_time: '02:00',
  active: true,
});
for (const [from, to, expected] of [
  ['2026-10-19T23:00:00+08:00', '2026-10-20T01:00:00+08:00', 'Coding Restriction'],
  ['2026-10-20T01:00:00+08:00', '2026-10-20T02:00:00+08:00', 'Coding Restriction'],
  ['2026-10-20T02:00:00+08:00', '2026-10-20T03:00:00+08:00', 'Allowed'],
]) {
  assert.equal(
    (await db.query(`select private.coding_check('TEST 1234','Test coding',$1,$2) s`, [from, to]))
      .rows[0].s,
    expected,
  );
}
assert.equal(
  (
    await db.query(
      `select private.coding_check('TEST 1235','Test coding','2026-10-19T23:00:00+08:00','2026-10-20T01:00:00+08:00') s`,
    )
  ).rows[0].s,
  'Allowed',
);
console.log(
  'PASS coding unknown policy, digit, weekday, midnight crossing and half-open boundaries',
);
// Check split morning/evening windows and all truck choices in one server query.
await db.exec('begin');
await db.exec('reset role');
await db.exec("insert into public.coding_areas(name,policy,active) values('Split window regression','rules',true)");
await db.exec("insert into public.coding_rules(area,weekday,digits,start_time,end_time) values('Split window regression',3,'56','07:00','10:00'),('Split window regression',3,'56','17:00','20:00')");
const matchingTruck = (await db.query("insert into public.trucks(plate,type) values('SPLIT 1235','Van') returning id")).rows[0].id;
const differentTruck = (await db.query("insert into public.trucks(plate,type) values('SPLIT 1237','Van') returning id")).rows[0].id;
await as(admin);
for (const [start, end, expected] of [
  ['2026-10-21T06:00:00+08:00', '2026-10-21T07:00:00+08:00', 'Available'],
  ['2026-10-21T07:00:00+08:00', '2026-10-21T10:00:00+08:00', 'Coding Restriction'],
  ['2026-10-21T10:00:00+08:00', '2026-10-21T17:00:00+08:00', 'Available'],
  ['2026-10-21T17:00:00+08:00', '2026-10-21T20:00:00+08:00', 'Coding Restriction'],
  ['2026-10-21T20:00:00+08:00', '2026-10-21T21:00:00+08:00', 'Available'],
  ['2026-10-22T07:00:00+08:00', '2026-10-22T10:00:00+08:00', 'Available'],
  ['2026-10-24T07:00:00+08:00', '2026-10-24T20:00:00+08:00', 'Available'],
  ['2026-10-20T23:00:00Z', '2026-10-21T00:00:00Z', 'Coding Restriction'],
  ['2026-10-21T13:00:00+08:00', '2026-10-21T21:00:00+08:00', 'Coding Restriction'],
]) {
  const rows = (await db.query('select * from public.dispatch_truck_options($1,$2,$3)', ['Split window regression', start, end])).rows;
  assert.equal(rows.find((row) => row.truck_id === matchingTruck).status, expected, start);
  assert.equal(rows.find((row) => row.truck_id === differentTruck).status, 'Available', start);
}
const unknownPolicy = (await db.query("select * from public.dispatch_truck_options('Unknown area','2026-10-21T12:00:00+08:00','2026-10-21T13:00:00+08:00')")).rows;
assert.equal(unknownPolicy.find((row) => row.truck_id === matchingTruck).status, 'Policy not configured');
await as(driver);
await fails(() => db.query("select * from public.dispatch_truck_options('Split window regression',now(),now()+interval '1 hour')"), /Administrator/);
await db.exec('rollback');
await as(admin);
console.log('PASS selected-trip truck options: split windows, gaps, plate suffix, weekday/weekend, Manila timezone and unknown-policy distinction');

await db.exec('begin');
const scheduledRepair = {
  truck_id: truck.id,
  report_id: report.id,
  expected_report_revision: await reportRevision(),
  service_type: 'Brakes',
  starts_at: start,
  ends_at: end,
  status: 'Scheduled',
  priority: 'Urgent',
};
const serviceRevision = async id => (await db.query('select revision from public.service_overview where id=$1', [id])).rows[0].revision;
const scheduledService = await cmd('service_save', scheduledRepair);
const scheduledEdit = { ...scheduledRepair, id: scheduledService.id, expected_service_revision: await serviceRevision(scheduledService.id) };
assert.equal((await db.query('select status from public.maintenance_reports where id=$1', [report.id])).rows[0].status, 'Scheduled');
assert.equal((await db.query("select count(*)::int n from public.report_overview where id=$1 and status in ('Open','Reviewed')", [report.id])).rows[0].n, 0);
await db.exec('savepoint completion_before_start');
await fails(() => cmd('service_save', {
  ...scheduledEdit, status: 'Completed',
}), /Start the service before marking it complete/);
await db.exec('rollback to savepoint completion_before_start');
assert.equal((await db.query('select status from public.maintenance_schedules where id=$1', [scheduledService.id])).rows[0].status, 'Scheduled');
assert.equal((await db.query('select status from public.maintenance_reports where id=$1', [report.id])).rows[0].status, 'Scheduled');
await cmd('service_save', { ...scheduledEdit, status: 'Cancelled' });
assert.equal((await db.query("select count(*)::int n from public.report_overview where id=$1 and status in ('Open','Reviewed')", [report.id])).rows[0].n, 1);
await db.exec('savepoint old_booking');
await fails(() => cmd('service_save', scheduledRepair), /report changed/);
await db.exec('rollback to savepoint old_booking');
await db.exec('rollback');
console.log('PASS scheduling removes reports from the pending queue; cancellation restores them');

const service = await cmd('service_save', scheduledRepair);
const serviceEdit = { ...scheduledRepair, id: service.id, expected_service_revision: await serviceRevision(service.id) };
await fails(() => cmd('service_save', { ...serviceEdit, expected_service_revision: undefined }), /service changed/);
await cmd('service_save', { ...serviceEdit, mechanic: 'Assigned mechanic' });
await fails(() => cmd('service_save', { ...serviceEdit, notes: 'Older service edit' }), /service changed/);
assert.equal((await db.query('select mechanic from public.service_overview where id=$1', [service.id])).rows[0].mechanic, 'Assigned mechanic');
await cmd('service_save', { ...serviceEdit, expected_service_revision: await serviceRevision(service.id), status: 'In Progress' });
await fails(() => cmd('dispatch_save', payload), /maintenance/);
const nextMaintenanceDate = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
await cmd('service_save', {
  id: service.id,
  expected_service_revision: await serviceRevision(service.id),
  truck_id: truck.id,
  report_id: report.id,
  service_type: 'Brakes',
  starts_at: start,
  ends_at: end,
  status: 'Completed',
  priority: 'Urgent',
  cost: 1200,
  notes: 'Repaired',
  next_maintenance: nextMaintenanceDate,
});
await as(driver);
const serviceNotices = (await db.query('select * from public.notifications where record_id=$1', [service.id])).rows;
assert.equal(serviceNotices.find(n => n.body === 'Brakes · In Progress').type, 'warning');
assert.equal(serviceNotices.find(n => n.body === 'Brakes · Completed').type, 'success');
assert.match(serviceNotices[0].background_context, /Linked to report MR-/);
await as(admin);
assert.equal((await db.query('select next_maintenance::text from public.trucks where id=$1', [truck.id])).rows[0].next_maintenance, nextMaintenanceDate);
await fails(() => cmd('report_review', { ...assessment, expected_report_revision: scheduledRepair.expected_report_revision }), /report changed/);
await fails(() => cmd('service_save', scheduledRepair), /report changed/);
const resolvedRevision = await reportRevision();
await fails(() => cmd('report_review', { ...assessment, expected_report_revision: resolvedRevision }), /Only an open report/);
await fails(() => cmd('service_save', { ...scheduledRepair, expected_report_revision: resolvedRevision }), /Only an open report/);
const resolution = (await db.query('select status,action_taken,resolved_at from public.report_overview where id=$1', [report.id])).rows[0];
assert.equal(resolution.status, 'Resolved');
assert.equal(resolution.action_taken, 'Repaired');
assert.ok(resolution.resolved_at);
console.log('PASS stale maintenance assessments, bookings and edits are rejected without changing the newest state');
for (const nextDate of ['', undefined]) {
  const standalone = { ...scheduledRepair, report_id: undefined, status: 'In Progress' };
  const repair = await cmd('service_save', standalone);
  await cmd('service_save', {
    ...standalone,
    id: repair.id,
    expected_service_revision: await serviceRevision(repair.id),
    status: 'Completed',
    next_maintenance: nextDate,
  });
  const { next_maintenance } = (await db.query('select next_maintenance::text from public.trucks where id=$1', [truck.id])).rows[0];
  assert.equal(next_maintenance, nextMaintenanceDate);
}
console.log('PASS service completion preserves the current next maintenance date when the field is blank or omitted');
await cmd('truck_archive', { id: truck.id });
await fails(() => cmd('truck_delete', { id: truck.id }), /operational history/);
await cmd('truck_restore', { id: truck.id });
await cmd('driver_save', { id: driver, full_name: 'Driver One', active: false });
await as(driver);
assert.equal((await db.query('select count(*)::int n from public.profiles')).rows[0].n, 0);
await fails(() => cmd('attendance', { mode: 'in' }), /active account/);
console.log(
  'PASS maintenance must start before completion, preserved history, archive/restore and immediate deactivation',
);
await as(admin);
const summary = (await db.query('select public.dashboard_summary() s')).rows[0].s;
assert.equal(summary.total_trucks, 1);
assert.equal(summary.active_dispatches, 0);
const metrics = (
  await db.query(
    `select public.report_summary((now() at time zone 'Asia/Manila')::date-1,(now() at time zone 'Asia/Manila')::date+1) s`,
  )
).rows[0].s;
assert.equal(metrics.delivered, 1);
assert.equal(Number(metrics.maintenance_cost), 1200);
await as(other);
await fails(
  () => db.query(`select public.report_summary(current_date,current_date)`),
  /Administrator/,
);
await as(admin);
await cmd('driver_save', { id: driver, full_name: 'Driver One', active: true });
await cmd('assign', { truck_id: truck.id, driver_id: driver });
const hour = 3600000;
const instant = (delta) => new Date(Date.now() + delta * hour).toISOString();
const planned = { ...payload, starts_at: instant(1), ends_at: instant(2) };
const firstPlanned = await cmd('dispatch_save', planned);
const secondPlanned = await cmd('dispatch_save', {
  ...planned,
  starts_at: instant(3),
  ends_at: instant(4),
});
await fails(
  () =>
    cmd('dispatch_save', {
      ...planned,
      id: secondPlanned.id,
      reason: 'Adjusting the planned delivery window',
      starts_at: instant(1.5),
      ends_at: instant(3.5),
    }),
  /overlapping/,
);
await fails(
  () => cmd('dispatch_save', { ...planned, area: 'Unknown area' }),
  /Policy not configured/,
);
await fails(() => cmd('dispatch_save', { ...planned, ends_at: planned.starts_at }), /valid future/);
await as(driver);
await fails(() => cmd('delivery', { id: firstPlanned.id, status: 'On the Way' }), /departure time/);
// A missed, unstarted reservation must not lock the driver's other due schedules.
await db.exec('reset role');
await db.query(
  `update public.dispatches set starts_at=now()-interval '2 hours', ends_at=now()-interval '1 hour' where id=$1`,
  [firstPlanned.id],
);
await db.query(
  `update public.dispatches set starts_at=now()-interval '1 minute', ends_at=now()+interval '1 hour' where id=$1`,
  [secondPlanned.id],
);
await as(driver);
await fails(
  () => cmd('delivery', { id: firstPlanned.id, status: 'On the Way' }),
  /window has ended/,
);
await cmd('delivery', { id: secondPlanned.id, status: 'On the Way' });
assert.equal((await db.query('select status from public.dispatches where id=$1', [firstPlanned.id])).rows[0].status, 'Scheduled');
await db.exec('reset role');
await db.query("update public.dispatches set ends_at=now()+interval '2 hours' where id=$1", [firstPlanned.id]);
await as(driver);
await fails(() => cmd('delivery', { id: firstPlanned.id, status: 'On the Way' }), /already On Route/);
await as(admin);
await cmd('dispatch_cancel', { id: firstPlanned.id, reason: 'Planned trip no longer required' });
await cmd('dispatch_cancel', { id: secondPlanned.id, reason: 'Planned trip no longer required' });
await db.exec('reset role');
await db.query(
  `insert into public.attendance(driver_id,time_in,time_out) values($1,'2026-10-19T22:00:00+08:00','2026-10-20T08:00:00+08:00')`,
  [driver],
);
await as(driver);
const overnight = (
  await db.query(
    `select hours,local_date::text from public.attendance_overview where local_date='2026-10-19'`,
  )
).rows[0];
assert.equal(Number(overnight.hours), 10);
assert.equal(overnight.local_date, '2026-10-19');
await as(admin);
assert.equal((await db.query(`select private.padded_counter(100000,5) s`)).rows[0].s, '100000');
console.log(
  'PASS rescheduling, selected-schedule departure, missed reservations, one ongoing trip, overnight duration and nontruncating identifiers',
);
await db.exec('reset role');
const removableDriver = crypto.randomUUID();
await db.query("insert into auth.users(id,email) values($1,'delete-test@example.test')", [removableDriver]);
await as(admin);
await fails(() => db.query('select public.check_driver_deletion($1)', [removableDriver]), /Archive the driver first/);
await fails(() => db.query('select public.check_driver_deletion($1)', [admin]), /Driver not found/);
await as(removableDriver);
await fails(() => db.query('select public.check_driver_deletion($1)', [other]), /Administrator/);
await fails(() => db.query('delete from auth.users where id=$1', [removableDriver]), /permission denied/);
await cmd('profile', { full_name: 'Delete Test' });
await db.query('select public.route_allow()');
await as(admin);
await cmd('driver_save', { id: removableDriver, full_name: 'Delete Test', active: false });
await db.query('select public.check_driver_deletion($1)', [removableDriver]);
await db.exec('reset role');
await db.query("insert into public.notifications(recipient_id,title,kind) values($1,'Delete test','attendance')", [removableDriver]);
// Auth runs its DELETE as a separate role without the administrator's user JWT.
await db.exec('create role auth_delete_test; grant usage on schema auth to auth_delete_test; grant select,delete on auth.users to auth_delete_test');
await as(null, 'auth_delete_test');
await db.query('delete from auth.users where id=$1', [removableDriver]);
await db.exec('reset role');
for (const table of ['auth.users', 'public.profiles', 'public.drivers']) {
  assert.equal((await db.query(`select count(*)::int n from ${table} where id=$1`, [removableDriver])).rows[0].n, 0);
}
for (const [table, column] of [
  ['public.notification_preferences', 'profile_id'], ['public.notifications', 'recipient_id'],
  ['private.requests', 'actor_id'], ['private.rate_limits', 'actor_id'],
]) {
  assert.equal((await db.query(`select count(*)::int n from ${table} where ${column}=$1`, [removableDriver])).rows[0].n, 0);
}
assert.equal((await db.query("select count(*)::int n from public.audit_logs where action='driver_delete' and record_id=$1", [removableDriver])).rows[0].n, 1);
assert.equal((await db.query("select count(*)::int n from public.audit_logs where action='profile' and record_id=$1 and actor_id is null", [removableDriver])).rows[0].n, 1);
// The email can be used again after the login and profile are both removed.
await db.query("insert into auth.users(id,email) values($1,'delete-test@example.test')", [crypto.randomUUID()]);

for (const history of ['assignment', 'dispatch', 'attendance', 'report']) {
  const id = crypto.randomUUID();
  await db.query('insert into auth.users(id,email) values($1,$2)', [id, `${id}@example.test`]);
  await db.query('update public.profiles set active=false where id=$1', [id]);
  if (history === 'assignment') await db.query('insert into public.driver_truck_assignments(driver_id,truck_id,actor_id,ended_at) values($1,$2,$3,now())', [id, truck.id, admin]);
  if (history === 'attendance') await db.query('insert into public.attendance(driver_id,time_out) values($1,now())', [id]);
  if (history === 'dispatch') await db.query("insert into public.dispatches(truck_id,driver_id,area,starts_at,ends_at,pickup,destination,status,created_by) values($1,$2,'Test unrestricted',now(),now()+interval '1 hour','A','B','Cancelled',$3)", [truck.id, id, admin]);
  if (history === 'report') {
    await db.query("insert into storage.objects(bucket_id,name) values('maintenance-images',$1)", [`${id}/history.png`]);
    await db.query("insert into public.maintenance_reports(truck_id,driver_id,category,description,priority,status,image_path) values($1,$2,'Test','Test report','Low','Resolved',$3)", [truck.id, id, `${id}/history.png`]);
  }
  await as(admin);
  await fails(() => db.query('select public.check_driver_deletion($1)', [id]), /operational history/);
  await as(null, 'auth_delete_test');
  await fails(() => db.query('delete from auth.users where id=$1', [id]), /operational history/);
  await db.exec('reset role');
  assert.equal((await db.query('select count(*)::int n from public.drivers where id=$1', [id])).rows[0].n, 1);
}
// Preflight is advisory: a subsequent restore must still prevent the Auth DELETE.
await as(admin);
await cmd('driver_save', { id: other, full_name: 'Driver Two', active: false });
await db.query('select public.check_driver_deletion($1)', [other]);
await cmd('driver_save', { id: other, full_name: 'Driver Two', active: true });
await as(null, 'auth_delete_test');
await fails(() => db.query('delete from auth.users where id=$1', [other]), /Archive the driver first/);
await db.exec('reset role');
console.log('PASS archived driver deletion, admin-only preflight, Auth-transaction cleanup, preserved history and restore recheck');
await as(null, 'anon');
await fails(() => db.exec('select * from public.profiles'), /permission denied/);
await fails(
  () =>
    db.query('select public.command($1,$2,$3)', [
      'attendance',
      '{"mode":"in"}',
      crypto.randomUUID(),
    ]),
  /permission denied/,
);
console.log('PASS aggregates and anonymous RPC/table denial');
await fails(() => db.query('select public.check_driver_deletion($1)', [other]), /permission denied/);
await testCancellations({ db, as, cmd, fails, admin, driver, other });
await testAccounts({ db, as, cmd, fails, admin, driver, other });
await testWorkflowGaps({ db, as, cmd, fails });
await db.close();
console.log(
  'Database integration checks passed (PGlite PostgreSQL; hosted Auth/network/concurrency not simulated).',
);
