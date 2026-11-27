import assert from 'node:assert/strict';

export async function testWorkflowGaps({ db, as: setActor, cmd, fails: assertFails }) {
  await db.exec('reset role; begin');
  const fails = async (operation, pattern) => {
    await db.exec('savepoint expected_rejection');
    try { await assertFails(operation, pattern); }
    finally { await db.exec('rollback to savepoint expected_rejection; release savepoint expected_rejection'); }
  };
  try {
    const admin = crypto.randomUUID(), driver = crypto.randomUUID(), former = crypto.randomUUID();
    const as = id => setActor(id, 'authenticated', id === admin ? 'aal2' : 'aal1');
    await db.query(`insert into auth.users(id,email,raw_user_meta_data) values
      ($1,'gap-admin@example.test','{"full_name":"Gap Admin"}'),($2,'gap-driver@example.test','{"full_name":"Gap Driver"}'),($3,'gap-former@example.test','{"full_name":"Former Driver"}')`, [admin, driver, former]);
    await db.query("update public.profiles set role='admin' where id=$1", [admin]);
    await db.exec("insert into public.coding_areas(name,policy) values('Gap unrestricted','unrestricted')");
    await as(admin);
    const truck = (await cmd('truck_save', { plate: 'GAP 1234', type: 'Truck', base_status: 'Available' })).id;
    await cmd('assign', { truck_id: truck, driver_id: driver });
    const instant = hours => new Date(Date.now() + hours * 3600000).toISOString();
    await db.exec('reset role');
    await db.query("insert into storage.objects(bucket_id,name) values('maintenance-images',$1)", [`${driver}/gap.png`]);
    await as(driver);
    await fails(() => cmd('report', { category: 'Engine', description: 'Wrong truck context', image_path: `${driver}/gap.png`, expected_truck_id: crypto.randomUUID() }), /Truck assignment changed/);
    const report = (await cmd('report', { category: 'Engine', description: 'Engine needs assessment', location: 'Depot', image_path: `${driver}/gap.png` })).id;
    await as(admin);
    const reportRevision = async () => (await db.query('select revision from public.report_overview where id=$1', [report])).rows[0].revision;
    const review = { id: report, status: 'Reviewed', priority: 'High', action_taken: 'Assessed; workshop booking pending', expected_report_revision: await reportRevision() };
    await cmd('report_review', review);
    const assessment = (await db.query('select status,priority_reviewed_at from public.report_overview where id=$1', [report])).rows[0];
    assert.equal(assessment.status, 'Open'); assert.ok(assessment.priority_reviewed_at);
    const servicePayload = { truck_id: truck, report_id: report, service_type: 'Engine', starts_at: instant(24), ends_at: instant(48), priority: 'High', status: 'Scheduled', expected_report_revision: await reportRevision() };
    const service = (await cmd('service_save', servicePayload)).id;
    const serviceRevision = (await db.query('select revision from public.service_overview where id=$1', [service])).rows[0].revision;
    await cmd('service_save', { ...servicePayload, id: service, status: 'Cancelled', expected_service_revision: serviceRevision });
    assert.equal((await db.query('select status from public.maintenance_reports where id=$1', [report])).rows[0].status, 'Open');
    await fails(() => cmd('service_save', { ...servicePayload, status: 'In Progress' }), /cannot start before/);
    console.log('PASS assessed reports stay actionable, cancelled services reopen issues, future services cannot start early');

    await db.exec('reset role');
    await db.query(`insert into public.dispatches(truck_id,driver_id,area,starts_at,ends_at,pickup,destination,created_by,status,departed_at,completed_at)
      values($1,$2,'Gap unrestricted',now()-interval '4 days',now()-interval '3 days','Depot','Client',$3,'Delivered',now()-interval '4 days',now()-interval '3 days')`, [truck, former, admin]);
    const laterService = (await db.query(`insert into public.maintenance_schedules(truck_id,service_type,starts_at,ends_at,priority,cost)
      values($1,'Future private work',now()+interval '3 days',now()+interval '4 days','Medium',100.50) returning id`, [truck])).rows[0].id;
    await as(former);
    assert.equal((await db.query('select id from public.maintenance_schedules where id=$1', [laterService])).rows.length, 0);
    assert.equal((await db.query('select id from public.dispatches where driver_id=$1', [former])).rows.length, 1);
    assert.equal((await db.query('select id from public.trucks where id=$1', [truck])).rows.length, 0);
    const historic = (await db.query('select plate,truck_code from public.dispatch_overview where driver_id=$1', [former])).rows[0];
    assert.equal(historic.plate, 'GAP 1234'); assert.ok(historic.truck_code);
    await as(driver);
    assert.equal((await db.query('select id from public.maintenance_schedules where id=$1', [laterService])).rows.length, 1);
    await db.exec('reset role'); await db.query('update public.profiles set active=false where id=$1', [driver]); await as(driver);
    assert.equal((await db.query('select id from public.maintenance_schedules where id=$1', [laterService])).rows.length, 0);
    await db.exec('reset role'); await db.query('update public.profiles set active=true where id=$1', [driver]);
    console.log('PASS service privacy for former/current/inactive drivers while preserving their own historical trips');

    await as(admin);
    const tripPayload = { truck_id: truck, driver_id: driver, area: 'Gap unrestricted', starts_at: instant(-0.01), ends_at: instant(1), pickup: 'Original depot', destination: 'Original client', pickup_lat: 14.3, pickup_lng: 120.9, destination_lat: 14.5, destination_lng: 121.1 };
    const trip = (await cmd('dispatch_save', tripPayload)).id;
    await fails(() => cmd('dispatch_save', { ...tripPayload, id: trip }), /Explain the dispatch change/);
    await cmd('dispatch_save', { ...tripPayload, id: trip, pickup: 'Changed depot', reason: 'Pickup moved to a different depot' });
    const endpoints = (await db.query('select pickup_lat,pickup_lng,destination_lat from public.dispatches where id=$1', [trip])).rows[0];
    assert.equal(endpoints.pickup_lat, null); assert.equal(endpoints.pickup_lng, null); assert.equal(Number(endpoints.destination_lat), 14.5);
    await cmd('driver_save', { id: driver, full_name: 'Gap Driver', active: true, license_expiry: '2000-01-01' });
    await as(driver);
    await fails(() => cmd('delivery', { id: trip, status: 'On the Way' }), /licence expires/);
    await fails(() => cmd('delivery', { id: trip, status: 'Not Yet Delivered' }), /Record On the Way/);
    await as(admin); await cmd('driver_save', { id: driver, full_name: 'Gap Driver', active: true, license_expiry: '2099-01-01' });
    await db.exec('reset role'); await db.query("update public.trucks set registration_expiry='2000-01-01' where id=$1", [truck]); await as(driver);
    await fails(() => cmd('delivery', { id: trip, status: 'On the Way' }), /registration expires/);
    await db.exec('reset role'); await db.query("update public.trucks set registration_expiry='2099-01-01' where id=$1", [truck]); await as(admin);
    await fails(() => cmd('dispatch_cancel', { id: trip }), /Explain the cancellation/);
    await cmd('dispatch_cancel', { id: trip, reason: 'Delivery postponed by the customer' });
    console.log('PASS changed-endpoint invalidation, document rechecks, milestone guards, and reschedule/cancellation reasons');

    const cancellationTrip = (await cmd('dispatch_save', { ...tripPayload, starts_at: instant(10), ends_at: instant(11) })).id;
    await as(driver);
    await fails(() => cmd('cancellation_request', { dispatch_id: cancellationTrip, expected_truck_id: crypto.randomUUID(), reason: 'Other', explanation: 'Wrong truck context' }), /trip truck changed/);
    const request = (await cmd('cancellation_request', { dispatch_id: cancellationTrip, reason: 'Maintenance / vehicle problem', explanation: 'Engine requires workshop assessment', report_id: report })).id;
    await as(admin);
    await fails(() => cmd('cancellation_review', { id: request, status: 'Approved', decision_note: 'Return to depot' }), /Choose whether the truck/);
    assert.equal((await db.query('select status from public.cancellation_requests where id=$1', [request])).rows[0].status, 'Pending');
    await cmd('cancellation_review', { id: request, status: 'Approved', decision_note: 'Return to depot', vehicle_disposition: 'Out of Service', vehicle_note: 'Awaiting engine inspection at the workshop' });
    assert.equal((await db.query('select status from public.truck_overview where id=$1', [truck])).rows[0].status, 'Out of Service');
    await as(driver);
    const notice = (await db.query("select background_context from public.notifications where recipient_id=$1 and record_id=$2 and kind='cancellation' and type='success' order by created_at desc limit 1", [driver, request])).rows[0];
    assert.match(notice.background_context, /Vehicle: Out of Service/);
    console.log('PASS atomic cancellation vehicle assessment and contextual driver confirmation');

    await db.exec('reset role');
    const missed = (await db.query(`insert into public.dispatches(truck_id,driver_id,area,starts_at,ends_at,pickup,destination,created_by)
      values($1,$2,'Gap unrestricted',now()-interval '3 days',now()-interval '2 days','Depot','Client',$3) returning id`, [truck, driver, admin])).rows[0].id;
    await as(admin); await cmd('service_save', { ...servicePayload, report_id: null });
    assert.equal((await db.query('select count(*)::int n from public.operational_attention where record_id=$1', [missed])).rows[0].n, 1);
    await as(driver); assert.equal((await db.query('select count(*)::int n from public.operational_attention')).rows[0].n, 0);
    console.log('PASS missed reservations permit nonoverlapping maintenance and remain actionable in admin-only Needs Attention');

    await db.exec('reset role');
    const attendance = (await db.query(`insert into public.attendance(driver_id,time_in) values($1,now()-interval '30 hours') returning id,time_in,time_out`, [driver])).rows[0];
    const correction = { id: attendance.id, expected_time_in: attendance.time_in, expected_time_out: null, time_in: attendance.time_in, time_out: instant(-20), reason: 'Verified forgotten check-out with the driver' };
    await db.query("insert into public.attendance(driver_id,time_in,time_out) values($1,now()-interval '12 hours',now()-interval '10 hours')", [driver]);
    await as(driver); await fails(() => cmd('attendance_correct', correction), /Administrator/);
    await as(admin); await fails(() => cmd('attendance_correct', { ...correction, time_out: instant(1) }), /not in the future/);
    await fails(() => cmd('attendance_correct', { ...correction, time_out: instant(-11) }), /overlaps/);
    await cmd('attendance_correct', correction);
    await fails(() => cmd('attendance_correct', correction), /record changed/);
    const audit = (await db.query("select before_data,after_data,reason,actor_id from public.audit_logs where record_id=$1 and source_table='attendance' and action='attendance.update' order by id desc limit 1", [attendance.id])).rows[0];
    assert.equal(audit.before_data.time_out, null); assert.ok(audit.after_data.time_out); assert.equal(audit.reason, correction.reason); assert.equal(audit.actor_id, admin);
    await as(driver); assert.ok((await db.query("select id from public.notifications where kind='attendance' and record_id=$1", [attendance.id])).rows.length);
    console.log('PASS attendance correction ownership, stale-write/future-time guards, original values, reason, admin actor, and driver notice');

    await db.exec('reset role');
    await db.query("insert into public.attendance(driver_id,time_in,time_out) values($1,'2026-10-31T23:00:00+08','2026-11-01T02:00:00+08')", [driver]);
    await db.query(`insert into public.dispatches(truck_id,driver_id,area,starts_at,ends_at,pickup,destination,created_by,status,departed_at,completed_at)
      values($1,$2,'Gap unrestricted','2026-10-31T23:00:00+08','2026-11-01T02:00:00+08','Depot','Client',$3,'Delivered','2026-10-31T23:00:00+08','2026-11-01T01:00:00+08')`, [truck, driver, admin]);
    await as(admin);
    const summary = (await db.query("select public.report_summary('2026-11-01','2026-11-01') result")).rows[0].result;
    assert.equal(Number(summary.attendance_hours), 2); assert.ok(summary.completed_in_period >= 1);
    const snapshot = (await db.query("select public.export_snapshot('attendance_in_period',$1::jsonb) result", [JSON.stringify({ order: 'time_in', rpcParams: { p_from: '2026-11-01', p_to: '2026-11-01' } })])).rows[0].result;
    assert.ok(snapshot.snapshot_at); assert.equal(Number(snapshot.rows.find(row => row.driver_id === driver).hours), 2);
    const filtered = (await db.query("select public.export_snapshot('dispatch_overview',$1::jsonb) result", [JSON.stringify({ order: 'starts_at', filters: [['eq', 'driver_id', driver], ['in', 'status', ['Delivered', 'Cancelled']]], search: 'Original', searchColumns: ['destination', 'pickup'] })])).rows[0].result;
    assert.ok(filtered.rows.length); assert.ok(filtered.rows.every(row => row.driver_id === driver));
    await fails(() => db.query("select public.export_snapshot('profiles','{}')"), /Unsupported export source/);
    await fails(() => db.query("select public.export_snapshot('dispatch_overview',$1::jsonb)", [JSON.stringify({ order: 'id; drop table public.trucks' })]), /Unsupported export ordering/);
    await as(driver); await fails(() => db.query("select public.export_snapshot('dispatch_overview','{}')"), /Administrator/);
    console.log('PASS Manila overnight clipping, completion events, snapshot export consistency, input validation and admin-only access');
    await db.exec('reset role');
    assert.equal((await db.query(`select count(*)::int n from information_schema.role_table_grants where grantee in ('authenticated','anon') and table_schema='public' and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')`)).rows[0].n, 0);
    console.log('PASS no browser direct-write grants remain on public relations');
    const provisioned = crypto.randomUUID(), provisionKey = crypto.randomUUID();
    await db.query("insert into auth.users(id,email,raw_user_meta_data) values($1,'gap-provision@example.test','{\"full_name\":\"Provision fixture\"}')", [provisioned]);
    await db.query('update auth.users set raw_app_meta_data=$2::jsonb where id=$1', [provisioned, JSON.stringify({ provision_key: provisionKey, provisioned_by: admin })]);
    assert.equal((await db.query("select actor_id from public.audit_logs where action='driver_provisioned' and record_id=$1", [provisioned])).rows[0].actor_id, admin);
    await db.query('update public.profiles set active=false where id=$1', [provisioned]);
    await as(admin); await db.query('select public.check_driver_deletion($1)', [provisioned]);
    await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub','',false)");
    await db.query('delete from auth.users where id=$1', [provisioned]);
    assert.equal((await db.query("select actor_id from public.audit_logs where action='driver_delete' and record_id=$1", [provisioned])).rows[0].actor_id, admin);
    console.log('PASS trusted provisioning and Auth deletion retain the initiating administrator in audit history');
  } finally { await db.exec('rollback; reset role'); }
}
