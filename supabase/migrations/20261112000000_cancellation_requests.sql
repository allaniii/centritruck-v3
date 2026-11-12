begin;

create table public.cancellation_requests (
  id uuid primary key default gen_random_uuid(),
  dispatch_id uuid not null references public.dispatches(id),
  driver_id uuid not null references public.profiles(id),
  truck_id uuid not null references public.trucks(id),
  report_id uuid references public.maintenance_reports(id),
  reason text not null check(reason in ('Maintenance / vehicle problem','Blocked route','Customer unavailable','Personal emergency','Other')),
  explanation text not null check(length(trim(explanation)) between 5 and 4000),
  status text not null default 'Pending' check(status in ('Pending','Approved','Declined','Withdrawn','No longer needed')),
  decision_note text not null default '' check(length(decision_note)<=4000),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  dispatch_code text not null,
  truck_code text not null,
  plate text not null,
  driver_name text not null,
  pickup text not null,
  destination text not null,
  check ((reason='Maintenance / vehicle problem') = (report_id is not null))
);
create unique index cancellation_one_pending on public.cancellation_requests(dispatch_id) where status='Pending';
create index cancellation_driver_created on public.cancellation_requests(driver_id,created_at desc);
alter table public.cancellation_requests enable row level security;
grant select on public.cancellation_requests to authenticated;
grant all on public.cancellation_requests to service_role;
create policy cancellation_read on public.cancellation_requests for select to authenticated
using(private.is_admin() or (driver_id=auth.uid() and private.actor_role()='driver'));

create function private.notify_cancellation(p_id uuid) returns void
language plpgsql set search_path='' as $$
declare r public.cancellation_requests;
begin
  select * into strict r from public.cancellation_requests where id=p_id;
  insert into public.notifications(recipient_id,title,kind,record_id,body,background_context,tidbit,type)
  select p.id,'Cancellation request: '||r.status,'dispatch',r.dispatch_id,
    left(r.reason||': '||r.explanation,600),
    left(case when r.decision_note<>'' then r.decision_note when r.status='Withdrawn' then 'The driver withdrew this request. The delivery has not been cancelled.' else 'Awaiting administrator review. The delivery is not cancelled yet.' end,600),
    left(r.dispatch_code||' · '||r.driver_name,100),
    case when r.status='Pending' then 'warning' else 'info' end
  from public.profiles p left join public.notification_preferences n on n.profile_id=p.id
  where p.active and (p.role='admin' or p.id=r.driver_id) and coalesce(n.dispatch,true);
end $$;
revoke all on function private.notify_cancellation(uuid) from public,anon,authenticated;

create function private.cancellation_command(p_action text,p_payload jsonb) returns uuid
language plpgsql set search_path='' as $$
declare actor uuid:=auth.uid(); role_name text:=private.actor_role(); d public.dispatches;
  r public.cancellation_requests; rid uuid; report_id uuid; reason text:=p_payload->>'reason';
  report public.maintenance_reports; outcome text:=p_payload->>'status';
begin
  if actor is null or role_name is null then raise exception 'Active account required'; end if;
  if p_action='cancellation_request' then
    if role_name<>'driver' then raise exception 'Driver account required'; end if;
    select * into d from public.dispatches where id=(p_payload->>'dispatch_id')::uuid for update;
    if not found or d.driver_id<>actor then raise exception 'Dispatch unavailable' using errcode='42501'; end if;
    if d.status in ('Delivered','Cancelled') then raise exception 'This dispatch is already closed'; end if;
    if exists(select 1 from public.cancellation_requests where dispatch_id=d.id and status='Pending') then
      raise exception 'A cancellation request is already pending'; end if;
    if reason is null or reason not in ('Maintenance / vehicle problem','Blocked route','Customer unavailable','Personal emergency','Other') then
      raise exception 'Choose a cancellation reason'; end if;
    if length(trim(coalesce(p_payload->>'explanation',''))) not between 5 and 4000 then raise exception 'Explain why this delivery cannot be completed (5–4000 characters)'; end if;
    if reason='Maintenance / vehicle problem' then
      report_id:=nullif(p_payload->>'report_id','')::uuid;
      if report_id is not null then
        select * into report from public.maintenance_reports where id=report_id;
        if not found or report.driver_id<>actor or report.truck_id<>d.truck_id or report.status='Resolved' then
          raise exception 'Choose your unresolved maintenance report for this trip truck'; end if;
      else
        -- The report and request commit together. Existing photo and priority rules apply.
        insert into public.maintenance_reports(truck_id,driver_id,category,description,location,image_path,priority)
        values(d.truck_id,actor,p_payload->>'category',trim(p_payload->>'description'),coalesce(p_payload->>'location',''),
          nullif(p_payload->>'image_path',''),'Medium') returning id into report_id;
        perform private.notify(null,'New driver maintenance report','reports',report_id);
      end if;
    elsif nullif(p_payload->>'report_id','') is not null then
      raise exception 'Only maintenance requests can link a maintenance report';
    end if;
    insert into public.cancellation_requests(dispatch_id,driver_id,truck_id,report_id,reason,explanation,dispatch_code,truck_code,plate,driver_name,pickup,destination)
    select d.id,actor,d.truck_id,report_id,reason,trim(p_payload->>'explanation'),d.code,t.code,t.plate,p.full_name,d.pickup,d.destination
    from public.trucks t join public.profiles p on p.id=actor where t.id=d.truck_id returning id into rid;
  else
    select * into r from public.cancellation_requests where id=(p_payload->>'id')::uuid for update;
    if not found then raise exception 'Cancellation request unavailable'; end if;
    select * into d from public.dispatches where id=r.dispatch_id for update;
    if p_action='cancellation_withdraw' then
      if role_name<>'driver' or r.driver_id<>actor then raise exception 'Request unavailable' using errcode='42501'; end if;
      outcome:='Withdrawn';
    elsif p_action='cancellation_review' then
      if role_name<>'admin' then raise exception 'Administrator access required' using errcode='42501'; end if;
      if outcome is null or outcome not in ('Approved','Declined') then raise exception 'Choose Approve or Decline'; end if;
      if length(trim(coalesce(p_payload->>'decision_note',''))) not between 3 and 4000 then raise exception 'Explain the decision (3–4000 characters)'; end if;
    else raise exception 'Unknown cancellation operation'; end if;
    if r.status<>'Pending' then raise exception 'This request has already been decided'; end if;
    if d.status in ('Delivered','Cancelled') or d.driver_id<>r.driver_id or d.truck_id<>r.truck_id then
      raise exception 'The delivery has closed or its assignment changed. Refresh before reviewing'; end if;
    update public.cancellation_requests set status=outcome,decision_note=coalesce(p_payload->>'decision_note',''),
      decided_by=actor,decided_at=now(),updated_at=now() where id=r.id;
    rid:=r.id;
    if outcome='Approved' then
      -- Use the existing cancellation path for delivery logs, notifications and auditing.
      perform private.command('dispatch_cancel',jsonb_build_object('id',d.id),gen_random_uuid());
    end if;
  end if;
  perform private.notify_cancellation(rid);
  return rid;
end $$;
revoke all on function private.cancellation_command(text,jsonb) from public,anon,authenticated;

do $migration$
declare definition text;
begin
  definition:=pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  if position('''attendance'',''delivery'',''report'',''notification'',''profile''' in definition)=0
    or position('when ''truck_save'' then' in definition)=0
    or position('if v_status=''On the Way'' then' in definition)=0 then
    raise exception 'Unexpected command definition'; end if;
  definition:=replace(definition,'''attendance'',''delivery'',''report'',''notification'',''profile''',
    '''attendance'',''delivery'',''report'',''notification'',''profile'',''cancellation_request'',''cancellation_withdraw''');
  definition:=replace(definition,'when ''truck_save'' then',$branch$
    when 'cancellation_request','cancellation_withdraw','cancellation_review' then
      rid:=private.cancellation_command(p_action,p_payload);
    when 'truck_save' then
  $branch$);
  definition:=replace(definition,'if v_status=''On the Way'' then',$guard$
    if v_status='On the Way' then
      if exists(select 1 from public.cancellation_requests where dispatch_id=rid and status='Pending') then
        raise exception 'A cancellation request is pending. Withdraw it or wait for the administrator decision before departure'; end if;
  $guard$);
  execute definition;
  definition:=pg_get_functiondef('private.assert_driver_deletable(uuid)'::regprocedure);
  if position('if exists(select 1 from public.driver_truck_assignments' in definition)=0 then
    raise exception 'Unexpected driver deletion definition'; end if;
  definition:=replace(definition,'if exists(select 1 from public.driver_truck_assignments',
    'if exists(select 1 from public.cancellation_requests where driver_id=p_driver or decided_by=p_driver) or exists(select 1 from public.driver_truck_assignments');
  execute definition;
end $migration$;

create function private.close_cancellation_requests() returns trigger
language plpgsql security definer set search_path='' as $$
declare rid uuid;
begin
  if new.status in ('Delivered','Cancelled') or new.driver_id<>old.driver_id or new.truck_id<>old.truck_id then
    for rid in update public.cancellation_requests set status='No longer needed',updated_at=now(),decided_at=now(),decided_by=auth.uid(),
      decision_note=case when new.status in ('Delivered','Cancelled') then 'Delivery is now '||new.status||'.' else 'Delivery assignment changed.' end
      where dispatch_id=new.id and status='Pending' returning id loop
      perform private.notify_cancellation(rid);
    end loop;
  end if;
  return new;
end $$;
revoke all on function private.close_cancellation_requests() from public,anon,authenticated;
create trigger close_cancellation_requests after update of status,driver_id,truck_id on public.dispatches
for each row execute function private.close_cancellation_requests();

alter publication supabase_realtime add table public.cancellation_requests;
notify pgrst, 'reload schema';
commit;
