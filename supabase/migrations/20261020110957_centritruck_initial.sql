begin;
-- Fresh CentriTruck schema. Internal functions and idempotency records are not exposed.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;
alter default privileges in schema private revoke execute on functions from public;


create function private.padded_counter(p_value bigint,p_width integer) returns text
language sql immutable set search_path='' as $$ select lpad(p_value::text,greatest(length(p_value::text),p_width),'0') $$;

create sequence public.truck_code_seq;
create sequence public.dispatch_code_seq;
create sequence public.report_code_seq;
create sequence public.service_code_seq;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  email text not null unique,
  full_name text not null check (length(full_name) between 1 and 120),
  role text not null default 'driver' check (role in ('admin','driver')),
  active boolean not null default true,
  provision_key uuid unique,
  created_at timestamptz not null default now()
);
create table public.drivers (
  id uuid primary key references public.profiles(id) on delete restrict,
  phone text not null default '', license_number text not null default '',
  license_expiry date, created_at timestamptz not null default now()
);
create table public.trucks (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('TRK-' || private.padded_counter(nextval('public.truck_code_seq'),5)),
  plate text not null unique check (length(plate) between 3 and 20 and plate ~ '[0-9]'),
  type text not null check (length(type) between 1 and 80),
  make text not null default '', model text not null default '', year integer check(year between 1900 and 2200),
  mileage numeric not null default 0 check (mileage >= 0),
  condition text not null default 'Good', engine_number text not null default '', registration_expiry date,
  base_status text not null default 'Available' check (base_status in ('Available','Out of Service')),
  last_maintenance date, next_maintenance date, notes text not null default '',
  archived_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.driver_truck_assignments (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers(id) on delete restrict,
  truck_id uuid not null references public.trucks(id) on delete restrict,
  started_at timestamptz not null default now(), ended_at timestamptz,
  actor_id uuid not null references public.profiles(id), check(ended_at is null or ended_at >= started_at)
);
create unique index assignments_driver_active on public.driver_truck_assignments(driver_id) where ended_at is null;
create unique index assignments_truck_active on public.driver_truck_assignments(truck_id) where ended_at is null;
create index assignments_truck_history on public.driver_truck_assignments(truck_id,started_at desc);
create table public.coding_areas (
  name text primary key check(length(name) between 1 and 100),
  policy text not null check(policy in ('rules','unrestricted')),
  active boolean not null default true
);
create table public.coding_rules (
  id uuid primary key default gen_random_uuid(), area text not null references public.coding_areas(name),
  weekday integer not null check(weekday between 0 and 6),
  digits text not null check(digits ~ '^[0-9]+$' and length(digits) <= 10),
  start_time time not null, end_time time not null,
  active boolean not null default true,
  check(start_time <> end_time)
);
create index coding_rules_area on public.coding_rules(area,weekday) where active;
create table public.dispatches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('DSP-' || private.padded_counter(nextval('public.dispatch_code_seq'),6)),
  truck_id uuid not null references public.trucks(id) on delete restrict,
  driver_id uuid not null references public.drivers(id) on delete restrict,
  area text not null references public.coding_areas(name),
  starts_at timestamptz not null, ends_at timestamptz not null,
  pickup text not null check(length(pickup) between 1 and 250),
  destination text not null check(length(destination) between 1 and 250), client text not null default '',
  pickup_lat numeric check(pickup_lat between -90 and 90), pickup_lng numeric check(pickup_lng between -180 and 180),
  destination_lat numeric check(destination_lat between -90 and 90), destination_lng numeric check(destination_lng between -180 and 180),
  status text not null default 'Scheduled' check(status in ('Scheduled','On the Way','Not Yet Delivered','Delivered','Cancelled')),
  notes text not null default '', departed_at timestamptz, completed_at timestamptz,
  created_by uuid not null references public.profiles(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check(ends_at > starts_at and ends_at <= starts_at + interval '31 days')
);
create index dispatch_truck_active on public.dispatches(truck_id,starts_at,ends_at) where status not in ('Delivered','Cancelled');
create index dispatch_driver_active on public.dispatches(driver_id,starts_at,ends_at) where status not in ('Delivered','Cancelled');
create index dispatch_created on public.dispatches(created_at desc);
create table public.delivery_status_logs (
  id uuid primary key default gen_random_uuid(), dispatch_id uuid not null references public.dispatches(id) on delete restrict,
  actor_id uuid not null references public.profiles(id), status text not null, created_at timestamptz not null default now()
);
create index delivery_logs_dispatch on public.delivery_status_logs(dispatch_id,created_at);
create table public.attendance (
  id uuid primary key default gen_random_uuid(), driver_id uuid not null references public.drivers(id),
  time_in timestamptz not null default now(), time_out timestamptz,
  local_date date generated always as ((time_in at time zone 'Asia/Manila')::date) stored,
  check(time_out is null or time_out >= time_in)
);
create unique index attendance_one_open on public.attendance(driver_id) where time_out is null;
create index attendance_day on public.attendance(local_date desc,driver_id);
create table public.maintenance_reports (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('MR-' || private.padded_counter(nextval('public.report_code_seq'),6)),
  truck_id uuid not null references public.trucks(id), driver_id uuid not null references public.drivers(id),
  category text not null check(length(category) between 1 and 100),
  description text not null check(length(description) between 5 and 4000), location text not null default '',
  priority text not null check(priority in ('Low','Medium','High','Urgent')),
  status text not null default 'Open' check(status in ('Open','Reviewed','Scheduled','Resolved')),
  image_path text, action_taken text not null default '', created_at timestamptz not null default now(), resolved_at timestamptz
);
create index maintenance_reports_driver on public.maintenance_reports(driver_id,created_at desc);
create index maintenance_reports_truck on public.maintenance_reports(truck_id,created_at desc);
create table public.maintenance_schedules (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('SVC-' || private.padded_counter(nextval('public.service_code_seq'),6)),
  truck_id uuid not null references public.trucks(id), report_id uuid references public.maintenance_reports(id),
  service_type text not null check(length(service_type) between 1 and 200), starts_at timestamptz not null, ends_at timestamptz not null,
  priority text not null check(priority in ('Low','Medium','High','Urgent')),
  status text not null default 'Scheduled' check(status in ('Scheduled','In Progress','Completed','Cancelled')),
  mechanic text not null default '', notes text not null default '', cost numeric(12,2) not null default 0 check(cost >= 0),
  completed_at timestamptz, created_at timestamptz not null default now(), check(ends_at > starts_at)
);
create index services_truck_status on public.maintenance_schedules(truck_id,status,starts_at);
create index services_report on public.maintenance_schedules(report_id);
create table public.company_settings (
  id boolean primary key default true check(id), name text not null default 'CentriTruck',
  phone text not null default '', email text not null default '', address text not null default '',
  due_soon_days integer not null default 14 check(due_soon_days between 1 and 180),
  default_area text references public.coding_areas(name), updated_at timestamptz not null default now()
);
insert into public.company_settings(id) values(true);
create table public.notification_preferences (
  profile_id uuid primary key references public.profiles(id), maintenance boolean not null default true,
  dispatch boolean not null default true, reports boolean not null default true
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(), recipient_id uuid not null references public.profiles(id),
  title text not null, kind text not null check(kind in ('dispatch','attendance','maintenance','reports')),
  record_id uuid, read_at timestamptz, created_at timestamptz not null default now()
);
create index notifications_recipient on public.notifications(recipient_id,created_at desc);
create table public.audit_logs (
  id bigint generated always as identity primary key, actor_id uuid references public.profiles(id),
  action text not null, record_id uuid, created_at timestamptz not null default now()
);
create index audit_actor on public.audit_logs(actor_id,created_at desc);
create table private.requests (
  actor_id uuid not null references public.profiles(id), request_id uuid not null,
  action text not null, payload jsonb not null, result jsonb not null, created_at timestamptz not null default now(),
  primary key(actor_id,request_id)
);
create table private.rate_limits (
  actor_id uuid not null references public.profiles(id), bucket timestamptz not null, count integer not null,
  primary key(actor_id,bucket)
);
alter table private.requests enable row level security;
alter table private.rate_limits enable row level security;

-- Auth trigger is intentionally privileged: Auth creation and default DRIVER rows commit together.
-- This never trusts user_metadata for roles or active status.
create function private.on_auth_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles(id,email,full_name,provision_key)
  values(new.id,lower(new.email),coalesce(nullif(new.raw_user_meta_data->>'full_name',''),split_part(new.email,'@',1)),
    nullif(new.raw_app_meta_data->>'provision_key','')::uuid);
  insert into public.drivers(id,phone,license_number,license_expiry)
  values(new.id,coalesce(new.raw_app_meta_data->>'phone',''),coalesce(new.raw_app_meta_data->>'license_number',''),nullif(new.raw_app_meta_data->>'license_expiry','')::date);
  insert into public.notification_preferences(profile_id) values(new.id);
  return new;
end $$;
revoke all on function private.on_auth_user() from public,anon,authenticated;
create trigger centritruck_auth_user after insert on auth.users for each row execute function private.on_auth_user();

create function private.actor_role() returns text language sql stable security definer set search_path='' as $$
  select role from public.profiles where id=(select auth.uid()) and active and auth.uid() is not null
$$;
create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(private.actor_role()='admin',false)
$$;
create function private.owns_truck(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and private.actor_role()='driver' and (
    exists(select 1 from public.driver_truck_assignments where driver_id=auth.uid() and truck_id=p_id and ended_at is null)
    or exists(select 1 from public.dispatches where driver_id=auth.uid() and truck_id=p_id)
    or exists(select 1 from public.maintenance_reports where driver_id=auth.uid() and truck_id=p_id))
$$;
grant execute on function private.actor_role(),private.is_admin(),private.owns_truck(uuid) to authenticated;

-- Tables are read-only to browser roles. Mutations enter through guarded atomic command RPC.
do $$ declare t text; begin
  foreach t in array array['profiles','drivers','trucks','driver_truck_assignments','coding_areas','coding_rules','dispatches','delivery_status_logs','attendance','maintenance_reports','maintenance_schedules','company_settings','notification_preferences','notifications','audit_logs'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon,authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('grant all on public.%I to service_role',t);
  end loop;
end $$;
create policy profiles_read on public.profiles for select to authenticated using (private.is_admin() or (id=(select auth.uid()) and private.actor_role() is not null));
create policy drivers_read on public.drivers for select to authenticated using (private.is_admin() or (id=(select auth.uid()) and private.actor_role()='driver'));
create policy trucks_read on public.trucks for select to authenticated using (private.is_admin() or private.owns_truck(id));
create policy assignments_read on public.driver_truck_assignments for select to authenticated using (private.is_admin() or (driver_id=(select auth.uid()) and private.actor_role()='driver'));
create policy dispatches_read on public.dispatches for select to authenticated using (private.is_admin() or (driver_id=(select auth.uid()) and private.actor_role()='driver'));
create policy delivery_read on public.delivery_status_logs for select to authenticated using (exists(select 1 from public.dispatches d where d.id=dispatch_id));
create policy attendance_read on public.attendance for select to authenticated using (private.is_admin() or (driver_id=(select auth.uid()) and private.actor_role()='driver'));
create policy reports_read on public.maintenance_reports for select to authenticated using (private.is_admin() or (driver_id=(select auth.uid()) and private.actor_role()='driver'));
create policy services_read on public.maintenance_schedules for select to authenticated using (private.is_admin() or private.owns_truck(truck_id));
create policy areas_read on public.coding_areas for select to authenticated using (private.actor_role() is not null);
create policy rules_read on public.coding_rules for select to authenticated using (private.actor_role() is not null);
create policy settings_read on public.company_settings for select to authenticated using (private.actor_role() is not null);
create policy preferences_read on public.notification_preferences for select to authenticated using (profile_id=(select auth.uid()) and private.actor_role() is not null);
create policy notifications_read on public.notifications for select to authenticated using (recipient_id=(select auth.uid()) and private.actor_role() is not null);
create policy audit_read on public.audit_logs for select to authenticated using (private.is_admin());
revoke all on all sequences in schema public from anon,authenticated;
grant usage,select on all sequences in schema public to service_role;

-- A policy covers an area. 'rules' means unrestricted outside the configured windows;
-- 'unrestricted' is an explicit administrator decision. No configured area = unknown.
create function private.coding_check(p_plate text,p_area text,p_start timestamptz,p_end timestamptz)
returns text language plpgsql stable set search_path='' as $$
declare policy_mode text; digit text; day date; r record; window_start timestamp; window_end timestamp;
  local_start timestamp := p_start at time zone 'Asia/Manila'; local_end timestamp := p_end at time zone 'Asia/Manila';
begin
  if p_start is null or p_end is null or p_end<=p_start or p_end>p_start+interval '31 days' then raise exception 'Invalid travel interval (maximum 31 days)'; end if;
  select policy into policy_mode from public.coding_areas where name=p_area and active;
  if policy_mode is null then return 'Policy not configured'; end if;
  if policy_mode='unrestricted' then return 'Allowed'; end if;
  if not exists(select 1 from public.coding_rules where area=p_area and active) then return 'Policy not configured'; end if;
  digit := right(regexp_replace(p_plate,'[^0-9]','','g'),1);
  if digit='' then return 'Plate digit missing'; end if;
  for day in select generate_series(local_start::date-1,local_end::date,interval '1 day')::date loop
    for r in select * from public.coding_rules where area=p_area and active and weekday=extract(dow from day) and position(digit in digits)>0 loop
      window_start := day+r.start_time;
      window_end := day+r.end_time+case when r.end_time<r.start_time then interval '1 day' else interval '0 day' end;
      if window_start<local_end and window_end>local_start then return 'Coding Restriction'; end if;
    end loop;
  end loop;
  return 'Allowed';
end $$;
grant execute on function private.coding_check(text,text,timestamptz,timestamptz) to authenticated;
create function public.truck_eligibility(p_truck uuid,p_area text,p_start timestamptz,p_end timestamptz)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare t public.trucks; coding text; reason text;
begin
  select * into t from public.trucks where id=p_truck;
  if not found or private.actor_role() is null then raise exception 'Vehicle unavailable'; end if;
  coding := private.coding_check(t.plate,p_area,p_start,p_end);
  reason := case when t.archived_at is not null then 'Archived' when t.base_status<>'Available' then t.base_status
    when exists(select 1 from public.maintenance_schedules m where m.truck_id=t.id and m.status in ('Scheduled','In Progress') and
      ((m.starts_at<p_end and m.ends_at>p_start) or (m.starts_at<now() and m.ends_at<now()))) then 'Under Maintenance'
    when coding<>'Allowed' then coding
    when exists(select 1 from public.dispatches d where d.truck_id=t.id and d.status not in ('Delivered','Cancelled') and
      ((d.starts_at<p_end and d.ends_at>p_start) or (d.ends_at<now()))) then 'On Delivery'
    else 'Available' end;
  return jsonb_build_object('status',reason,'coding',coding,'area',p_area,'start',p_start,'end',p_end,'timezone','Asia/Manila');
end $$;
revoke all on function public.truck_eligibility(uuid,text,timestamptz,timestamptz) from public,anon;
grant execute on function public.truck_eligibility(uuid,text,timestamptz,timestamptz) to authenticated;

create function private.notify(p_recipient uuid,p_title text,p_kind text,p_record uuid)
returns void language plpgsql set search_path='' as $$
begin
  insert into public.notifications(recipient_id,title,kind,record_id)
  select p.id,p_title,p_kind,p_record from public.profiles p
  left join public.notification_preferences n on n.profile_id=p.id
  where p.active and ((p_recipient is null and p.role='admin') or p.id=p_recipient)
    and case p_kind when 'maintenance' then coalesce(n.maintenance,true) when 'dispatch' then coalesce(n.dispatch,true)
      when 'reports' then coalesce(n.reports,true) else true end;
end $$;

-- One small fleet: serialize writes with a transaction advisory lock. This prevents races
-- across dispatch, maintenance, assignment, deactivation and policy edits. Row locks below
-- additionally document resource ownership. Scale by replacing the global lock only after
-- implementing a single deterministic lock order across ALL these workflows.
create function private.command(p_action text,p_payload jsonb,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); actor_role text; cached private.requests;
  rid uuid; tid uuid; did uuid; old_dispatch public.dispatches; truck public.trucks;
  svc public.maintenance_schedules; report public.maintenance_reports;
  v_start timestamptz; v_end timestamptz; v_status text; result jsonb; prev_status text; new_active boolean;
begin
  actor_role := private.actor_role();
  if actor is null or actor_role is null then raise exception 'An active account is required' using errcode='42501'; end if;
  if p_request_id is null or p_payload is null then raise exception 'Request ID and payload are required'; end if;
  perform pg_advisory_xact_lock(481712401);
  -- Recheck after waiting for other writes, particularly deactivation.
  actor_role := private.actor_role();
  if actor_role is null then raise exception 'Account inactive' using errcode='42501'; end if;
  select * into cached from private.requests where actor_id=actor and request_id=p_request_id;
  if found then
    if cached.action<>p_action or cached.payload<>p_payload then raise exception 'Request ID was reused with different input'; end if;
    return cached.result;
  end if;
  if p_action not in ('attendance','delivery','report','notification','profile') and actor_role<>'admin' then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  rid := nullif(p_payload->>'id','')::uuid;

  case p_action
  when 'truck_save' then
    tid := coalesce(rid,gen_random_uuid());
    if rid is not null then
      select * into truck from public.trucks where id=rid for update;
      if not found then raise exception 'Truck not found'; end if;
      if exists(select 1 from public.dispatches where truck_id=rid and status not in ('Delivered','Cancelled')) and
        (upper(trim(p_payload->>'plate'))<>truck.plate or p_payload->>'base_status'<>truck.base_status) then
        raise exception 'Finish or cancel active dispatches before changing the plate or availability';
      end if;
    end if;
    insert into public.trucks(id,code,plate,type,make,model,year,mileage,condition,engine_number,registration_expiry,base_status,last_maintenance,next_maintenance,notes)
    values(tid,coalesce(nullif(trim(p_payload->>'code'),''),truck.code,'TRK-'||private.padded_counter(nextval('public.truck_code_seq'),5)),
      upper(trim(p_payload->>'plate')),trim(p_payload->>'type'),coalesce(p_payload->>'make',''),coalesce(p_payload->>'model',''),
      nullif(p_payload->>'year','')::integer,coalesce(nullif(p_payload->>'mileage','')::numeric,0),coalesce(p_payload->>'condition','Good'),
      coalesce(p_payload->>'engine_number',''),nullif(p_payload->>'registration_expiry','')::date,coalesce(p_payload->>'base_status','Available'),
      nullif(p_payload->>'last_maintenance','')::date,nullif(p_payload->>'next_maintenance','')::date,coalesce(p_payload->>'notes',''))
    on conflict(id) do update set code=excluded.code,plate=excluded.plate,type=excluded.type,make=excluded.make,model=excluded.model,year=excluded.year,
      mileage=excluded.mileage,condition=excluded.condition,engine_number=excluded.engine_number,registration_expiry=excluded.registration_expiry,
      base_status=excluded.base_status,last_maintenance=excluded.last_maintenance,next_maintenance=excluded.next_maintenance,notes=excluded.notes,updated_at=now();
    rid:=tid;
  when 'truck_archive','truck_restore','truck_delete' then
    select * into truck from public.trucks where id=rid for update;
    if not found then raise exception 'Truck not found'; end if;
    if p_action='truck_restore' then update public.trucks set archived_at=null,updated_at=now() where id=rid;
    else
      if exists(select 1 from public.dispatches where truck_id=rid and status not in ('Delivered','Cancelled')) or
        exists(select 1 from public.maintenance_schedules where truck_id=rid and status in ('Scheduled','In Progress')) then
        raise exception 'Complete or cancel active dispatches and services first'; end if;
      if p_action='truck_archive' then
        update public.trucks set archived_at=now(),updated_at=now() where id=rid;
        update public.driver_truck_assignments set ended_at=now() where truck_id=rid and ended_at is null;
      else
        if truck.archived_at is null then raise exception 'Archive the truck first'; end if;
        if exists(select 1 from public.driver_truck_assignments where truck_id=rid) or exists(select 1 from public.dispatches where truck_id=rid) or
          exists(select 1 from public.maintenance_reports where truck_id=rid) or exists(select 1 from public.maintenance_schedules where truck_id=rid) then
          raise exception 'This truck has operational history. Keep it archived to preserve those records'; end if;
        delete from public.trucks where id=rid;
      end if;
    end if;
  when 'assign' then
    tid := (p_payload->>'truck_id')::uuid; did := nullif(p_payload->>'driver_id','')::uuid;
    select * into truck from public.trucks where id=tid and archived_at is null for update;
    if not found then raise exception 'Choose an active truck'; end if;
    if did is not null then
      perform 1 from public.drivers d join public.profiles p on p.id=d.id where d.id=did and p.active and p.role='driver' for update of d;
      if not found then raise exception 'Choose an active driver'; end if;
      if truck.base_status<>'Available' or exists(select 1 from public.maintenance_schedules where truck_id=tid and status='In Progress') then raise exception 'Truck unavailable for assignment'; end if;
    end if;
    if exists(select 1 from public.dispatches where (truck_id=tid or driver_id=did or driver_id in
      (select driver_id from public.driver_truck_assignments where truck_id=tid and ended_at is null)) and status not in ('Delivered','Cancelled')) then
      raise exception 'Finish or cancel dispatches before changing assignments'; end if;
    update public.driver_truck_assignments set ended_at=now() where ended_at is null and (truck_id=tid or driver_id=did);
    if did is not null then insert into public.driver_truck_assignments(driver_id,truck_id,actor_id) values(did,tid,actor) returning id into rid; end if;
  when 'dispatch_save' then
    tid := (p_payload->>'truck_id')::uuid; did := (p_payload->>'driver_id')::uuid;
    v_start := (p_payload->>'starts_at')::timestamptz; v_end := (p_payload->>'ends_at')::timestamptz;
    if rid is not null then
      select * into old_dispatch from public.dispatches where id=rid for update;
      if not found or old_dispatch.status<>'Scheduled' then raise exception 'Only a scheduled dispatch can be rescheduled'; end if;
    end if;
    if v_start is null or v_end is null or v_end<=v_start or v_end>v_start+interval '31 days' or v_end<=now() then raise exception 'Choose a valid future travel interval (maximum 31 days)'; end if;
    select * into truck from public.trucks where id=tid and archived_at is null for update;
    if not found or truck.base_status<>'Available' then raise exception 'Truck is archived or out of service'; end if;
    perform 1 from public.drivers d join public.profiles p on p.id=d.id where d.id=did and p.active and p.role='driver'
      and (d.license_expiry is null or d.license_expiry >= (v_end at time zone 'Asia/Manila')::date) for update of d;
    if not found then raise exception 'Driver is inactive or license expires before trip completion'; end if;
    if not exists(select 1 from public.driver_truck_assignments where truck_id=tid and driver_id=did and ended_at is null) then raise exception 'Assign this driver to this truck first'; end if;
    v_status := private.coding_check(truck.plate,p_payload->>'area',v_start,v_end);
    if v_status<>'Allowed' then raise exception '%: check the area, dates and policy in Settings',v_status; end if;
    if exists(select 1 from public.maintenance_schedules where truck_id=tid and status in ('Scheduled','In Progress') and
      ((starts_at<v_end and ends_at>v_start) or (starts_at<now() and ends_at<now()))) then raise exception 'Truck has overlapping or overdue unfinished maintenance'; end if;
    if exists(select 1 from public.dispatches where (truck_id=tid or driver_id=did) and id<>coalesce(rid,'00000000-0000-0000-0000-000000000000') and status not in ('Delivered','Cancelled') and
      ((starts_at<v_end and ends_at>v_start) or ends_at<now())) then raise exception 'Truck or driver has an overlapping or overdue unfinished dispatch'; end if;
    insert into public.dispatches(id,code,truck_id,driver_id,area,starts_at,ends_at,pickup,destination,client,notes,pickup_lat,pickup_lng,destination_lat,destination_lng,created_by)
    values(coalesce(rid,gen_random_uuid()),coalesce(nullif(trim(p_payload->>'code'),''),old_dispatch.code,'DSP-'||private.padded_counter(nextval('public.dispatch_code_seq'),6)),
      tid,did,p_payload->>'area',v_start,v_end,trim(p_payload->>'pickup'),trim(p_payload->>'destination'),coalesce(p_payload->>'client',''),coalesce(p_payload->>'notes',''),
      nullif(p_payload->>'pickup_lat','')::numeric,nullif(p_payload->>'pickup_lng','')::numeric,nullif(p_payload->>'destination_lat','')::numeric,nullif(p_payload->>'destination_lng','')::numeric,actor)
    on conflict(id) do update set code=excluded.code,truck_id=excluded.truck_id,driver_id=excluded.driver_id,area=excluded.area,starts_at=excluded.starts_at,
      ends_at=excluded.ends_at,pickup=excluded.pickup,destination=excluded.destination,client=excluded.client,notes=excluded.notes,
      pickup_lat=excluded.pickup_lat,pickup_lng=excluded.pickup_lng,destination_lat=excluded.destination_lat,destination_lng=excluded.destination_lng,updated_at=now()
    returning id into rid;
    if old_dispatch.id is null then insert into public.delivery_status_logs(dispatch_id,actor_id,status) values(rid,actor,'Scheduled'); end if;
    perform private.notify(did,'Dispatch assigned or updated','dispatch',rid);
  when 'delivery','dispatch_cancel' then
    select * into old_dispatch from public.dispatches where id=rid for update;
    if not found or (actor_role<>'admin' and old_dispatch.driver_id<>actor) then raise exception 'Dispatch unavailable' using errcode='42501'; end if;
    v_status := case when p_action='dispatch_cancel' then 'Cancelled' else p_payload->>'status' end;
    if v_status is null or v_status not in ('On the Way','Not Yet Delivered','Delivered','Cancelled') then raise exception 'Invalid delivery status'; end if;
    if old_dispatch.status in ('Delivered','Cancelled') then raise exception 'This dispatch is already closed'; end if;
    if v_status=old_dispatch.status then raise exception 'Status has already been recorded'; end if;
    if v_status='Cancelled' and actor_role<>'admin' then raise exception 'Only administrators can cancel dispatches'; end if;
    if v_status='Delivered' and old_dispatch.departed_at is null then raise exception 'Record On the Way before Delivered'; end if;
    if v_status='On the Way' then
      if now()<old_dispatch.starts_at then raise exception 'The scheduled departure time has not arrived'; end if;
      select * into truck from public.trucks where id=old_dispatch.truck_id for update;
      if truck.archived_at is not null or truck.base_status<>'Available' then raise exception 'Truck unavailable'; end if;
      if exists(select 1 from public.maintenance_schedules where truck_id=truck.id and status in ('Scheduled','In Progress') and
        ((starts_at<greatest(old_dispatch.ends_at,now()+interval '1 minute') and ends_at>now()) or status='In Progress' or ends_at<now())) then raise exception 'Truck is under maintenance'; end if;
      if exists(select 1 from public.dispatches where id<>old_dispatch.id and (truck_id=old_dispatch.truck_id or driver_id=old_dispatch.driver_id)
        and status not in ('Delivered','Cancelled') and ((starts_at<greatest(old_dispatch.ends_at,now()+interval '1 minute') and ends_at>now()) or ends_at<now())) then
        raise exception 'Another dispatch is active or overdue. Contact your administrator'; end if;
      v_status := private.coding_check(truck.plate,old_dispatch.area,now(),greatest(old_dispatch.ends_at,now()+interval '1 minute'));
      if v_status<>'Allowed' then raise exception '%',v_status; end if;
      v_status := 'On the Way';
    end if;
    update public.dispatches set status=v_status,updated_at=now(),departed_at=case when v_status='On the Way' then coalesce(departed_at,now()) else departed_at end,
      completed_at=case when v_status in ('Delivered','Cancelled') then now() else null end where id=rid;
    insert into public.delivery_status_logs(dispatch_id,actor_id,status) values(rid,actor,v_status);
    perform private.notify(null,'Delivery update: '||v_status,'dispatch',rid);
    if actor_role='admin' then perform private.notify(old_dispatch.driver_id,'Delivery update: '||v_status,'dispatch',rid); end if;
  when 'attendance' then
    if actor_role<>'driver' then raise exception 'Driver account required'; end if;
    perform 1 from public.drivers where id=actor for update;
    if p_payload->>'mode'='in' then
      if exists(select 1 from public.attendance where driver_id=actor and time_out is null) then raise exception 'You already have an active shift'; end if;
      insert into public.attendance(driver_id) values(actor) returning id into rid;
    elsif p_payload->>'mode'='out' then
      update public.attendance set time_out=now() where driver_id=actor and time_out is null returning id into rid;
      if not found then raise exception 'Time in before timing out'; end if;
    else raise exception 'Choose time in or time out'; end if;
  when 'report' then
    if actor_role<>'driver' then raise exception 'Driver account required'; end if;
    select truck_id into tid from public.driver_truck_assignments where driver_id=actor and ended_at is null;
    if tid is null then raise exception 'No truck assigned'; end if;
    if nullif(p_payload->>'image_path','') is not null and (
      split_part(p_payload->>'image_path','/',1)<>actor::text or not exists(select 1 from storage.objects where bucket_id='maintenance-images' and name=p_payload->>'image_path')) then
      raise exception 'Upload the image to your private folder first'; end if;
    insert into public.maintenance_reports(truck_id,driver_id,category,description,location,priority,image_path)
    values(tid,actor,p_payload->>'category',trim(p_payload->>'description'),coalesce(p_payload->>'location',''),p_payload->>'priority',nullif(p_payload->>'image_path','')) returning id into rid;
    perform private.notify(null,'New driver maintenance report','reports',rid);
  when 'report_review' then
    select * into report from public.maintenance_reports where id=rid for update;
    if not found then raise exception 'Report not found'; end if;
    if p_payload->>'status' not in ('Reviewed','Resolved') then raise exception 'Choose Reviewed or Resolved'; end if;
    if exists(select 1 from public.maintenance_schedules where report_id=rid and status in ('Scheduled','In Progress')) then raise exception 'Complete the linked service first'; end if;
    if length(trim(coalesce(p_payload->>'action_taken','')))<3 then raise exception 'Describe the action taken'; end if;
    update public.maintenance_reports set status=p_payload->>'status',action_taken=p_payload->>'action_taken',
      resolved_at=case when p_payload->>'status'='Resolved' then now() else null end where id=rid;
    perform private.notify(report.driver_id,'Maintenance report reviewed','reports',rid);
  when 'service_save' then
    tid := (p_payload->>'truck_id')::uuid;
    v_start := (p_payload->>'starts_at')::timestamptz; v_end := (p_payload->>'ends_at')::timestamptz; v_status := coalesce(p_payload->>'status','Scheduled');
    select * into truck from public.trucks where id=tid and archived_at is null for update;
    if not found then raise exception 'Choose an active truck'; end if;
    if v_start is null or v_end is null or v_end<=v_start then raise exception 'Invalid maintenance interval'; end if;
    if rid is not null then
      select * into svc from public.maintenance_schedules where id=rid for update;
      if not found or svc.status in ('Completed','Cancelled') then raise exception 'This service is closed'; end if;
      if svc.truck_id<>tid then raise exception 'A service cannot move to another truck'; end if;
      if svc.status='In Progress' and v_status='Scheduled' then raise exception 'Cannot return an ongoing service to Scheduled'; end if;
    elsif v_status not in ('Scheduled','In Progress') then raise exception 'Create a scheduled or in-progress service'; end if;
    if v_status in ('Scheduled','In Progress') and exists(select 1 from public.dispatches where truck_id=tid and status not in ('Delivered','Cancelled') and
      ((starts_at<v_end and ends_at>v_start) or ends_at<now() or (v_status='In Progress' and departed_at is not null))) then
      raise exception 'Maintenance conflicts with a dispatch. Reschedule or cancel it explicitly first'; end if;
    if v_status in ('Scheduled','In Progress') and exists(select 1 from public.maintenance_schedules where truck_id=tid and status in ('Scheduled','In Progress') and
      id<>coalesce(rid,'00000000-0000-0000-0000-000000000000') and starts_at<v_end and ends_at>v_start) then raise exception 'Another service overlaps this interval'; end if;
    if nullif(p_payload->>'report_id','') is not null then
      select * into report from public.maintenance_reports where id=(p_payload->>'report_id')::uuid and truck_id=tid;
      if not found then raise exception 'Report does not belong to this truck'; end if;
      if exists(select 1 from public.maintenance_schedules where report_id=report.id and status in ('Scheduled','In Progress') and id<>coalesce(rid,'00000000-0000-0000-0000-000000000000')) then raise exception 'This report already has an active service'; end if;
    end if;
    insert into public.maintenance_schedules(id,truck_id,report_id,service_type,starts_at,ends_at,priority,status,mechanic,notes,cost,completed_at)
    values(coalesce(rid,gen_random_uuid()),tid,nullif(p_payload->>'report_id','')::uuid,p_payload->>'service_type',v_start,v_end,p_payload->>'priority',v_status,
      coalesce(p_payload->>'mechanic',''),coalesce(p_payload->>'notes',''),coalesce(nullif(p_payload->>'cost','')::numeric,0),case when v_status='Completed' then now() else null end)
    on conflict(id) do update set service_type=excluded.service_type,starts_at=excluded.starts_at,ends_at=excluded.ends_at,priority=excluded.priority,status=excluded.status,
      mechanic=excluded.mechanic,notes=excluded.notes,cost=excluded.cost,completed_at=excluded.completed_at returning id into rid;
    if v_status='Completed' then
      update public.trucks set last_maintenance=(now() at time zone 'Asia/Manila')::date,next_maintenance=nullif(p_payload->>'next_maintenance','')::date,updated_at=now() where id=tid;
    end if;
    did:=coalesce(svc.report_id,nullif(p_payload->>'report_id','')::uuid);
    if did is not null then
      update public.maintenance_reports set status=case when v_status='Completed' then 'Resolved' when v_status='Cancelled' then 'Reviewed' else 'Scheduled' end,
        action_taken=coalesce(p_payload->>'notes',''),resolved_at=case when v_status='Completed' then now() else null end where id=did;
    end if;
    perform private.notify((select driver_id from public.driver_truck_assignments where truck_id=tid and ended_at is null),'Vehicle maintenance updated','maintenance',rid);
  when 'driver_save' then
    if not exists(select 1 from public.profiles where id=rid and role='driver') then raise exception 'Driver not found'; end if;
    new_active := coalesce((p_payload->>'active')::boolean,true);
    if not new_active and (exists(select 1 from public.dispatches where driver_id=rid and status not in ('Delivered','Cancelled')) or
      exists(select 1 from public.attendance where driver_id=rid and time_out is null)) then raise exception 'Close active dispatches and shift before deactivation'; end if;
    update public.profiles set full_name=trim(p_payload->>'full_name'),active=new_active where id=rid;
    update public.drivers set phone=coalesce(p_payload->>'phone',''),license_number=coalesce(p_payload->>'license_number',''),license_expiry=nullif(p_payload->>'license_expiry','')::date where id=rid;
    if not new_active then update public.driver_truck_assignments set ended_at=now() where driver_id=rid and ended_at is null; end if;
  when 'settings' then
    update public.company_settings set name=trim(p_payload->>'name'),phone=coalesce(p_payload->>'phone',''),email=coalesce(p_payload->>'email',''),address=coalesce(p_payload->>'address',''),
      due_soon_days=(p_payload->>'due_soon_days')::integer,default_area=nullif(p_payload->>'default_area',''),updated_at=now() where id;
  when 'area_save','rule_save','rule_delete' then
    if p_action='area_save' then
      insert into public.coding_areas(name,policy,active) values(trim(p_payload->>'name'),p_payload->>'policy',coalesce((p_payload->>'active')::boolean,true))
      on conflict(name) do update set policy=excluded.policy,active=excluded.active;
    elsif p_action='rule_delete' then delete from public.coding_rules where id=rid;
    else
      insert into public.coding_rules(id,area,weekday,digits,start_time,end_time,active)
      values(coalesce(rid,gen_random_uuid()),p_payload->>'area',(p_payload->>'weekday')::integer,regexp_replace(p_payload->>'digits','[, ]','','g'),
        (p_payload->>'start_time')::time,(p_payload->>'end_time')::time,coalesce((p_payload->>'active')::boolean,true))
      on conflict(id) do update set area=excluded.area,weekday=excluded.weekday,digits=excluded.digits,start_time=excluded.start_time,end_time=excluded.end_time,active=excluded.active returning id into rid;
    end if;
    if exists(select 1 from public.dispatches d join public.trucks t on t.id=d.truck_id where d.status not in ('Delivered','Cancelled') and
      private.coding_check(t.plate,d.area,greatest(d.starts_at,now()),greatest(d.ends_at,now()+interval '1 minute'))<>'Allowed') then
      raise exception 'Policy change conflicts with an active dispatch. Resolve that dispatch first'; end if;
  when 'profile' then
    rid:=actor;
    update public.profiles set full_name=trim(p_payload->>'full_name') where id=actor;
    insert into public.notification_preferences(profile_id,maintenance,dispatch,reports)
    values(actor,coalesce((p_payload->>'maintenance')::boolean,true),coalesce((p_payload->>'dispatch')::boolean,true),coalesce((p_payload->>'reports')::boolean,true))
    on conflict(profile_id) do update set maintenance=excluded.maintenance,dispatch=excluded.dispatch,reports=excluded.reports;
  when 'notification' then update public.notifications set read_at=now() where id=rid and recipient_id=actor;
  else raise exception 'Unknown operation';
  end case;
  result := jsonb_build_object('id',rid,'ok',true,'server_time',now());
  insert into private.requests(actor_id,request_id,action,payload,result) values(actor,p_request_id,p_action,p_payload,result);
  insert into public.audit_logs(actor_id,action,record_id) values(actor,p_action,rid);
  return result;
end $$;
grant execute on function private.command(text,jsonb,uuid) to authenticated;
create function public.command(p_action text,p_payload jsonb,p_request_id uuid)
returns jsonb language sql security invoker set search_path='' as $$ select private.command(p_action,p_payload,p_request_id) $$;
revoke all on function public.command(text,jsonb,uuid) from public,anon;
grant execute on function public.command(text,jsonb,uuid) to authenticated;

create function private.route_allow() returns boolean language plpgsql security definer set search_path='' as $$
declare n integer; bucket_time timestamptz := date_trunc('minute',now());
begin
  if auth.uid() is null or private.actor_role() is null then raise exception 'Active account required'; end if;
  insert into private.rate_limits(actor_id,bucket,count) values(auth.uid(),bucket_time,1)
    on conflict(actor_id,bucket) do update set count=private.rate_limits.count+1 returning count into n;
  delete from private.rate_limits where actor_id=auth.uid() and bucket<now()-interval '1 day';
  return n<=20;
end $$;
grant execute on function private.route_allow() to authenticated;
create function public.route_allow() returns boolean language sql security invoker set search_path='' as $$ select private.route_allow() $$;
revoke all on function public.route_allow() from public,anon;
grant execute on function public.route_allow() to authenticated;

create view public.truck_overview with(security_invoker=true) as
select t.*,a.driver_id,p.full_name as driver_name,
  case when t.archived_at is not null then 'Archived' when t.base_status='Out of Service' then 'Out of Service'
    when exists(select 1 from public.maintenance_schedules m where m.truck_id=t.id and m.status in ('Scheduled','In Progress') and m.starts_at<=now()) then 'Under Maintenance'
    when exists(select 1 from public.dispatches d where d.truck_id=t.id and d.status not in ('Delivered','Cancelled') and d.starts_at<=now()) then 'On Delivery'
    else 'Available' end as status,
  case when t.next_maintenance is null then 'Not scheduled' when t.next_maintenance<(now() at time zone 'Asia/Manila')::date then 'Overdue'
    when t.next_maintenance<=(now() at time zone 'Asia/Manila')::date+s.due_soon_days then 'Due Soon' else 'Up to date' end as maintenance_status,
  private.coding_check(t.plate,s.default_area,now(),now()+interval '1 minute') as coding_today
from public.trucks t
left join public.driver_truck_assignments a on a.truck_id=t.id and a.ended_at is null
left join public.profiles p on p.id=a.driver_id
cross join public.company_settings s;
create view public.dispatch_overview with(security_invoker=true) as
select d.*,p.full_name as driver_name,t.plate,t.code as truck_code,t.type as truck_type,
  private.coding_check(t.plate,d.area,greatest(d.starts_at,now()),greatest(d.ends_at,now()+interval '1 minute')) as coding_status
from public.dispatches d join public.profiles p on p.id=d.driver_id join public.trucks t on t.id=d.truck_id;
create view public.attendance_overview with(security_invoker=true) as
select a.*,p.full_name as driver_name,extract(epoch from (coalesce(a.time_out,now())-a.time_in))/3600 as hours,
  case when a.time_out is null then 'Active' else 'Completed' end as status
from public.attendance a join public.profiles p on p.id=a.driver_id;
create view public.report_overview with(security_invoker=true) as
select m.*,p.full_name as driver_name,t.plate,t.code as truck_code from public.maintenance_reports m
join public.profiles p on p.id=m.driver_id join public.trucks t on t.id=m.truck_id;
create view public.service_overview with(security_invoker=true) as
select m.*,t.plate,t.code as truck_code from public.maintenance_schedules m join public.trucks t on t.id=m.truck_id;
create view public.driver_overview with(security_invoker=true) as
select d.*,p.full_name,p.email,p.active,a.truck_id,t.plate,t.code as truck_code
from public.drivers d join public.profiles p on p.id=d.id left join public.driver_truck_assignments a on a.driver_id=d.id and a.ended_at is null
left join public.trucks t on t.id=a.truck_id where p.role='driver';
grant select on public.truck_overview,public.dispatch_overview,public.attendance_overview,public.report_overview,public.service_overview,public.driver_overview to authenticated;
revoke all on public.truck_overview,public.dispatch_overview,public.attendance_overview,public.report_overview,public.service_overview,public.driver_overview from anon;

-- Bounded date ranges, aggregate in PostgreSQL, respect the caller's RLS.
create function public.dashboard_summary() returns jsonb language sql stable security invoker set search_path='' as $$
select jsonb_build_object(
  'server_time',now(),
  'total_trucks',(select count(*) from public.trucks where archived_at is null),
  'available',(select count(*) from public.truck_overview where status='Available'),
  'restricted',(select count(*) from public.truck_overview where archived_at is null and coding_today='Coding Restriction'),
  'active_dispatches',(select count(*) from public.dispatches where status not in ('Delivered','Cancelled')),
  'maintenance_alerts',(select count(*) from public.truck_overview where archived_at is null and maintenance_status in ('Overdue','Due Soon')),
  'scheduled_services',(select count(*) from public.maintenance_schedules where status='Scheduled'),
  'open_repairs',(select count(*) from public.maintenance_schedules where status='In Progress'),
  'urgent_reports',(select count(*) from public.maintenance_reports where priority='Urgent' and status<>'Resolved'),
  'weekly',coalesce((select jsonb_agg(x order by day) from (
    select day::date as day,count(d.id) as trips from generate_series((now() at time zone 'Asia/Manila')::date-6,(now() at time zone 'Asia/Manila')::date,interval '1 day') day
    left join public.dispatches d on (d.starts_at at time zone 'Asia/Manila')::date=day::date and d.status<>'Cancelled' group by day) x),'[]'::jsonb))
$$;
create function public.report_summary(p_from date,p_to date) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb; start_at timestamptz:=p_from::timestamp at time zone 'Asia/Manila'; end_at timestamptz:=(p_to+1)::timestamp at time zone 'Asia/Manila';
begin
  if not private.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'Choose a range up to 367 days'; end if;
  select jsonb_build_object(
    'dispatches',(select count(*) from public.dispatches where starts_at>=start_at and starts_at<end_at),
    'delivered',(select count(*) from public.dispatches where starts_at>=start_at and starts_at<end_at and status='Delivered'),
    'cancelled',(select count(*) from public.dispatches where starts_at>=start_at and starts_at<end_at and status='Cancelled'),
    'on_time',(select count(*) from public.dispatches where starts_at>=start_at and starts_at<end_at and status='Delivered' and completed_at<=ends_at),
    'avg_trip_hours',(select round(avg(extract(epoch from(completed_at-departed_at))/3600)::numeric,2) from public.dispatches where starts_at>=start_at and starts_at<end_at and status='Delivered'),
    'maintenance_cost',(select coalesce(sum(cost),0) from public.maintenance_schedules where completed_at>=start_at and completed_at<end_at and status='Completed'),
    'repairs',(select count(*) from public.maintenance_schedules where completed_at>=start_at and completed_at<end_at and status='Completed'),
    'attendance_hours',(select round(coalesce(sum(extract(epoch from(time_out-time_in))/3600),0)::numeric,2) from public.attendance where local_date between p_from and p_to and time_out is not null),
    'available',(select count(*) from public.truck_overview where status='Available'),
    'fleet',(select count(*) from public.trucks where archived_at is null),
    'categories',coalesce((select jsonb_agg(x) from(select category,count(*) as count from public.maintenance_reports where created_at>=start_at and created_at<end_at group by category order by count(*) desc limit 20)x),'[]'::jsonb),
    'repairs_by_truck',coalesce((select jsonb_agg(x) from(select t.code,t.plate,count(m.id) as repairs from public.trucks t join public.maintenance_schedules m on m.truck_id=t.id where m.status='Completed' and m.completed_at>=start_at and m.completed_at<end_at group by t.id order by count(m.id) desc limit 50)x),'[]'::jsonb),
    'monthly',coalesce((select jsonb_agg(x order by month) from(select date_trunc('month',starts_at at time zone 'Asia/Manila')::date as month,
      count(*) filter(where status='Delivered') as delivered,count(*) filter(where status='Cancelled') as cancelled from public.dispatches where starts_at>=start_at and starts_at<end_at group by 1)x),'[]'::jsonb),
    'costs',coalesce((select jsonb_agg(x order by month) from(select date_trunc('month',completed_at at time zone 'Asia/Manila')::date as month,sum(cost) as cost from public.maintenance_schedules where completed_at>=start_at and completed_at<end_at and status='Completed' group by 1)x),'[]'::jsonb)
  ) into result;
  return result;
end $$;
revoke all on function public.dashboard_summary(),public.report_summary(date,date) from public,anon;
grant execute on function public.dashboard_summary(),public.report_summary(date,date) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('maintenance-images','maintenance-images',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy maintenance_image_insert on storage.objects for insert to authenticated
with check(bucket_id='maintenance-images' and private.actor_role()='driver' and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists(select 1 from public.driver_truck_assignments where driver_id=(select auth.uid()) and ended_at is null));
create policy maintenance_image_read on storage.objects for select to authenticated
using(bucket_id='maintenance-images' and (private.is_admin() or (private.actor_role()='driver' and (storage.foldername(name))[1]=(select auth.uid())::text)));
-- Immutable uploaded images. Only unlinked objects can be removed by their owner/admin.
create policy maintenance_image_cleanup on storage.objects for delete to authenticated
using(bucket_id='maintenance-images' and (private.is_admin() or (private.actor_role()='driver' and (storage.foldername(name))[1]=(select auth.uid())::text))
  and not exists(select 1 from public.maintenance_reports where image_path=name));
-- Postgres Changes uses table SELECT policies. No public broadcasts or realtime schema changes.
do $$ declare t text; begin
  if not exists(select 1 from pg_publication where pubname='supabase_realtime') then create publication supabase_realtime; end if;
  foreach t in array array['profiles','trucks','drivers','driver_truck_assignments','dispatches','delivery_status_logs','attendance','maintenance_reports','maintenance_schedules','notifications','company_settings','coding_rules','coding_areas'] loop
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
      execute format('alter publication supabase_realtime add table public.%I',t);
    end if;
  end loop;
end $$;

-- Accurate filtered attendance totals without downloading all records.
create function public.attendance_summary(p_day date default null,p_driver uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('records',count(*),'drivers',count(distinct driver_id))
  from public.attendance where (p_day is null or local_date=p_day) and (p_driver is null or driver_id=p_driver)
$$;
revoke all on function public.attendance_summary(date,uuid) from public,anon;
grant execute on function public.attendance_summary(date,uuid) to authenticated;

commit;
