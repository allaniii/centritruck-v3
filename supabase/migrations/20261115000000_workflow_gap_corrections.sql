begin;

-- A historical delivery is evidence for that delivery, not permanent access to later service records.
create function private.can_read_service(p_truck uuid, p_report uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.actor_role()='driver' and (
    exists(select 1 from public.driver_truck_assignments where truck_id=p_truck and driver_id=auth.uid() and ended_at is null)
    or exists(select 1 from public.maintenance_reports where id=p_report and driver_id=auth.uid()))
$$;
revoke all on function private.can_read_service(uuid,uuid) from public,anon;
grant execute on function private.can_read_service(uuid,uuid) to authenticated;
drop policy services_read on public.maintenance_schedules;
create policy services_read on public.maintenance_schedules for select to authenticated
using(private.is_admin() or private.can_read_service(truck_id,report_id));

-- Preserve assessment metadata while making every unscheduled issue actionable in the Open inbox.
update public.maintenance_reports r set status='Open'
where status='Reviewed' and not exists(select 1 from public.maintenance_schedules s
  where s.report_id=r.id and s.status in ('Scheduled','In Progress'));

alter table public.audit_logs add column source_table text;
alter table public.audit_logs add column before_data jsonb;
alter table public.audit_logs add column after_data jsonb;
alter table public.audit_logs add column reason text not null default '';
create index audit_record_history on public.audit_logs(record_id,created_at desc,id desc);

create function private.audit_operational_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare previous jsonb; following jsonb; actor uuid:=auth.uid(); entry_id uuid; fields text[];
begin
  fields:=case tg_table_name
    when 'profiles' then array['id','full_name','role','active']
    when 'drivers' then array['id','license_expiry']
    when 'trucks' then array['id','code','plate','base_status','archived_at','registration_expiry','mileage','last_maintenance','next_maintenance']
    when 'driver_truck_assignments' then array['id','truck_id','driver_id','started_at','ended_at']
    when 'dispatches' then array['id','code','truck_id','driver_id','status','starts_at','ends_at','departed_at','completed_at','pickup','destination','pickup_lat','pickup_lng','destination_lat','destination_lng','area']
    when 'attendance' then array['id','driver_id','time_in','time_out']
    when 'maintenance_reports' then array['id','code','truck_id','driver_id','status','priority','priority_reviewed_by','priority_reviewed_at','resolved_at']
    when 'maintenance_schedules' then array['id','code','truck_id','report_id','status','starts_at','ends_at','completed_at','cost','mechanic','service_type']
    when 'cancellation_requests' then array['id','dispatch_id','truck_id','driver_id','status','decided_at','decided_by','vehicle_disposition','vehicle_note']
    else array['id'] end;
  if tg_op<>'INSERT' then select jsonb_object_agg(key,value) into previous from jsonb_each(to_jsonb(old)) where key=any(fields); end if;
  if tg_op<>'DELETE' then select jsonb_object_agg(key,value) into following from jsonb_each(to_jsonb(new)) where key=any(fields); end if;
  if previous is not distinct from following then return null; end if;
  entry_id:=coalesce(following->>'id',previous->>'id')::uuid;
  -- Only trusted Auth app_metadata may supply a provisioning initiator, never user_metadata.
  if actor is null then
    select nullif(raw_app_meta_data->>'provisioned_by','')::uuid into actor from auth.users
      where id=entry_id and nullif(raw_app_meta_data->>'provisioned_by','') is not null;
    if not exists(select 1 from public.profiles where id=actor and role='admin') then actor:=null; end if;
  end if;
  insert into public.audit_logs(actor_id,action,record_id,source_table,before_data,after_data,reason)
  values(actor,tg_table_name||'.'||lower(tg_op),entry_id,tg_table_name,previous,following,
    left(coalesce(current_setting('app.change_reason',true),''),4000));
  return null;
end $$;
revoke all on function private.audit_operational_change() from public,anon,authenticated;
do $$ declare t text; begin
  foreach t in array array['profiles','drivers','trucks','driver_truck_assignments','dispatches','attendance','maintenance_reports','maintenance_schedules','cancellation_requests'] loop
    execute format('create trigger audit_operational_change after insert or update or delete on public.%I for each row execute function private.audit_operational_change()',t);
  end loop;
end $$;

create function private.correct_attendance(p_payload jsonb) returns uuid
language plpgsql set search_path='' as $$
declare a public.attendance; start_time timestamptz; end_time timestamptz; explanation text:=trim(coalesce(p_payload->>'reason',''));
begin
  if not private.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  select * into a from public.attendance where id=(p_payload->>'id')::uuid for update;
  if not found then raise exception 'Attendance record unavailable'; end if;
  if not(p_payload ? 'expected_time_in' and p_payload ? 'expected_time_out') or
    a.time_in is distinct from (p_payload->>'expected_time_in')::timestamptz or
    a.time_out is distinct from nullif(p_payload->>'expected_time_out','')::timestamptz then
    raise exception 'This attendance record changed. Reload it before correcting'; end if;
  if length(explanation) not between 5 and 4000 then raise exception 'Explain the correction (5–4000 characters)'; end if;
  start_time:=(p_payload->>'time_in')::timestamptz; end_time:=nullif(p_payload->>'time_out','')::timestamptz;
  if start_time is null or start_time>now() or end_time>now() or end_time<start_time then raise exception 'Use chronological attendance times that are not in the future'; end if;
  if exists(select 1 from public.attendance where id<>a.id and driver_id=a.driver_id
    and time_in<coalesce(end_time,'infinity'::timestamptz) and coalesce(time_out,'infinity'::timestamptz)>start_time) then
    raise exception 'The corrected interval overlaps another attendance session'; end if;
  perform set_config('app.change_reason',explanation,true);
  update public.attendance set time_in=start_time,time_out=end_time where id=a.id;
  perform private.notify(a.driver_id,'Attendance corrected — review the updated times','attendance',a.id);
  return a.id;
end $$;
revoke all on function private.correct_attendance(jsonb) from public,anon,authenticated;

alter table public.cancellation_requests add column vehicle_disposition text
  check(vehicle_disposition in ('Out of Service','Available'));
alter table public.cancellation_requests add column vehicle_note text not null default '' check(length(vehicle_note)<=4000);

-- Guard replacements: migrations fail rather than silently missing a changed implementation.
create function private.replace_checked(source text, needle text, replacement text) returns text
language plpgsql set search_path='' as $$ begin
  if position(needle in source)=0 then raise exception 'Workflow migration anchor missing: %',left(needle,100); end if;
  return replace(source,needle,replacement);
end $$;
revoke all on function private.replace_checked(text,text,text) from public,anon,authenticated;
do $$ declare definition text; begin
  definition:=pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  definition:=private.replace_checked(definition,'  case p_action', $new$
  perform set_config('app.change_reason',coalesce(p_payload->>'reason',p_payload->>'decision_note',p_payload->>'action_taken',''),true);
  case p_action$new$);
  definition:=private.replace_checked(definition,'when ''attendance'' then', $new$
  when 'attendance_correct' then rid:=private.correct_attendance(p_payload);
  when 'attendance' then$new$);
  definition:=private.replace_checked(definition,'status=p_payload->>''status'',action_taken=p_payload->>''action_taken''',
    'status=case when p_payload->>''status''=''Reviewed'' then ''Open'' else ''Resolved'' end,action_taken=p_payload->>''action_taken''');
  definition:=private.replace_checked(definition,'when v_status=''Cancelled'' then ''Reviewed''','when v_status=''Cancelled'' then ''Open''');
  definition:=private.replace_checked(definition,'if v_start is null or v_end is null or v_end<=v_start then raise exception ''Invalid maintenance interval''; end if;', $new$
    if v_start is null or v_end is null or v_end<=v_start then raise exception 'Invalid maintenance interval'; end if;
    if v_status='In Progress' and v_start>now() then raise exception 'Maintenance cannot start before its scheduled start. Reschedule it first'; end if;$new$);
  definition:=private.replace_checked(definition,$old$if v_status in ('Scheduled','In Progress') and exists(select 1 from public.dispatches where truck_id=tid and status not in ('Delivered','Cancelled') and
      ((starts_at<v_end and ends_at>v_start) or ends_at<now() or (v_status='In Progress' and departed_at is not null)))$old$, $new$if v_status in ('Scheduled','In Progress') and (
      private.dispatch_interval_conflict(tid,null,v_start,v_end,null)
      or (v_status='In Progress' and exists(select 1 from public.dispatches where truck_id=tid and status in ('On the Way','Not Yet Delivered'))))$new$);
  definition:=private.replace_checked(definition,$old$if v_status='Delivered' and old_dispatch.departed_at is null then$old$, $new$
    if v_status='Not Yet Delivered' and (old_dispatch.status<>'On the Way' or old_dispatch.departed_at is null) then
      raise exception 'Record On the Way before marking a running trip undelivered'; end if;
    if v_status='On the Way' and old_dispatch.status<>'Scheduled' then raise exception 'Only a scheduled trip can depart'; end if;
    if v_status='Delivered' and (old_dispatch.status not in ('On the Way','Not Yet Delivered') or old_dispatch.departed_at is null) then$new$);
  definition:=private.replace_checked(definition,$old$if now()<old_dispatch.starts_at then$old$, $new$
    if exists(select 1 from public.drivers where id=old_dispatch.driver_id and license_expiry is not null
      and license_expiry<(greatest(old_dispatch.ends_at,now()) at time zone 'Asia/Manila')::date) then
      raise exception 'Driver licence expires before this trip ends. Ask the administrator to update it or reassign the trip'; end if;
    if exists(select 1 from public.trucks where id=old_dispatch.truck_id and registration_expiry is not null
      and registration_expiry<(greatest(old_dispatch.ends_at,now()) at time zone 'Asia/Manila')::date) then
      raise exception 'Vehicle registration expires before this trip ends. Ask the administrator to update it or reassign the trip'; end if;
    if now()<old_dispatch.starts_at then$new$);
  definition:=private.replace_checked(definition,$old$if not found or truck.base_status<>'Available' then raise exception 'Truck is archived or out of service'; end if;$old$, $new$
    if not found or truck.base_status<>'Available' then raise exception 'Truck is archived or out of service'; end if;
    if truck.registration_expiry is not null and truck.registration_expiry<(v_end at time zone 'Asia/Manila')::date then
      raise exception 'Vehicle registration expires before trip completion'; end if;$new$);
  -- Missing dates remain review warnings, preserving existing data-entry compatibility.
  execute definition;

  definition:=pg_get_functiondef('private.cancellation_command(text,jsonb)'::regprocedure);
  definition:=private.replace_checked(definition,$old$update public.cancellation_requests set status=outcome,$old$, $new$
    if outcome='Approved' and r.report_id is not null then
      if coalesce(p_payload->>'vehicle_disposition','') not in ('Out of Service','Available') then
        raise exception 'Choose whether the truck is unavailable pending assessment or assessed safe to remain available'; end if;
      if length(trim(coalesce(p_payload->>'vehicle_note',''))) not between 5 and 4000 then
        raise exception 'Explain the vehicle assessment (5–4000 characters)'; end if;
      if p_payload->>'vehicle_disposition'='Available' and exists(select 1 from public.maintenance_schedules where truck_id=r.truck_id and status='In Progress') then
        raise exception 'Complete in-progress maintenance before making the truck available'; end if;
      update public.trucks set base_status=p_payload->>'vehicle_disposition',updated_at=now() where id=r.truck_id;
      update public.cancellation_requests set vehicle_disposition=p_payload->>'vehicle_disposition',vehicle_note=trim(p_payload->>'vehicle_note') where id=r.id;
    end if;
    update public.cancellation_requests set status=outcome,$new$);
  execute definition;
  definition:=pg_get_functiondef('private.notify_cancellation(uuid)'::regprocedure);
  definition:=private.replace_checked(definition,$old$'Admin / outcome note: '||r.decision_note$old$,
    $new$'Admin / outcome note: '||r.decision_note||case when r.vehicle_disposition is null then '' else ' Vehicle: '||r.vehicle_disposition||'. '||r.vehicle_note end$new$);
  execute definition;
end $$;
drop function private.replace_checked(text,text,text);

-- Defend against stale coordinates even when dispatch edits come from a custom client.
create function private.invalidate_changed_coordinates() returns trigger language plpgsql set search_path='' as $$ begin
  if new.pickup is distinct from old.pickup and (new.pickup_lat,new.pickup_lng) is not distinct from (old.pickup_lat,old.pickup_lng) then
    new.pickup_lat:=null; new.pickup_lng:=null; end if;
  if new.destination is distinct from old.destination and (new.destination_lat,new.destination_lng) is not distinct from (old.destination_lat,old.destination_lng) then
    new.destination_lat:=null; new.destination_lng:=null; end if;
  return new;
end $$;
revoke all on function private.invalidate_changed_coordinates() from public,anon,authenticated;
create trigger invalidate_changed_coordinates before update on public.dispatches
for each row execute function private.invalidate_changed_coordinates();

-- Supabase defaults can grant writes to new relations. Commands, not browser writes, own mutations.
do $$ declare relation record; begin
  for relation in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','v','p') loop
    execute format('revoke insert,update,delete,truncate,references,trigger on public.%I from authenticated,anon',relation.relname);
  end loop;
end $$;
alter default privileges in schema public revoke insert,update,delete,truncate,references,trigger on tables from authenticated,anon;
-- Retain the unexplained legacy relation without exposing or dropping it.
do $$ begin
  if to_regclass('public.admin_id') is not null then
    execute 'alter table public.admin_id enable row level security';
    execute 'revoke all on public.admin_id from authenticated,anon';
    execute 'comment on table public.admin_id is ''Legacy production relation quarantined pending ownership review; no application dependency in this repository.''';
  end if;
end $$;

notify pgrst,'reload schema';
commit;
