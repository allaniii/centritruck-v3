begin;
create function private.dispatch_document_issue(p_truck uuid,p_driver uuid,p_end timestamptz) returns text
language sql stable security invoker set search_path='' as $$
  select case
    when exists(select 1 from public.trucks where id=p_truck and registration_expiry<(p_end at time zone 'Asia/Manila')::date) then 'Vehicle registration expires before trip completion'
    when exists(select 1 from public.drivers where id=p_driver and license_expiry<(p_end at time zone 'Asia/Manila')::date) then 'Driver licence expires before trip completion'
    else null end
$$;
revoke all on function private.dispatch_document_issue(uuid,uuid,timestamptz) from public,anon;
grant execute on function private.dispatch_document_issue(uuid,uuid,timestamptz) to authenticated;
do $$ declare definition text; begin
  definition:=pg_get_functiondef('public.dispatch_truck_options(text,timestamptz,timestamptz,uuid)'::regprocedure);
  definition:=replace(definition,$old$case when t.base_status<>'Available' then t.base_status$old$,
    $new$case when t.base_status<>'Available' then t.base_status
      when private.dispatch_document_issue(t.id,a.driver_id,p_end) is not null then private.dispatch_document_issue(t.id,a.driver_id,p_end)$new$);
  execute definition;
  definition:=pg_get_functiondef('public.truck_eligibility(uuid,text,timestamptz,timestamptz)'::regprocedure);
  definition:=replace(definition,$old$when t.base_status<>'Available' then t.base_status$old$,
    $new$when t.base_status<>'Available' then t.base_status
      when private.dispatch_document_issue(t.id,driver,p_end) is not null then private.dispatch_document_issue(t.id,driver,p_end)$new$);
  execute definition;
  definition:=pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  definition:=replace(definition,$old$if tid is null then raise exception 'No truck assigned'; end if;$old$,$new$
    if tid is null then raise exception 'No truck assigned'; end if;
    if nullif(p_payload->>'expected_truck_id','') is not null and (p_payload->>'expected_truck_id')::uuid<>tid then
      raise exception 'Truck assignment changed. Reload and review the report before submitting'; end if;$new$);
  definition:=replace(definition,$old$(upper(trim(p_payload->>'plate'))<>truck.plate or p_payload->>'base_status'<>truck.base_status)$old$,
    $new$(upper(trim(p_payload->>'plate'))<>truck.plate)$new$);
  definition:=replace(definition,$old$then raise exception 'Truck not found'; end if;
      if exists(select 1 from public.dispatches where truck_id=rid$old$,
    $new$then raise exception 'Truck not found'; end if;
      if p_payload->>'base_status'='Available' and exists(select 1 from public.maintenance_schedules where truck_id=rid and status='In Progress') then
        raise exception 'Complete in-progress maintenance before returning this truck to service'; end if;
      if exists(select 1 from public.dispatches where truck_id=rid$new$);
  execute definition;
  definition:=pg_get_functiondef('private.cancellation_command(text,jsonb)'::regprocedure);
  definition:=replace(definition,$old$if not found or d.driver_id<>actor then raise exception 'Dispatch unavailable' using errcode='42501'; end if;$old$,$new$
    if not found or d.driver_id<>actor then raise exception 'Dispatch unavailable' using errcode='42501'; end if;
    if nullif(p_payload->>'expected_truck_id','') is not null and (p_payload->>'expected_truck_id')::uuid<>d.truck_id then
      raise exception 'The trip truck changed. Reload and review the request before submitting'; end if;$new$);
  execute definition;
  definition:=pg_get_functiondef('private.notify(uuid,text,text,uuid)'::regprocedure);
  definition:=replace(definition,$old$case when r.status in ('Reviewed','Resolved') then r.action_taken$old$,
    $new$case when r.status in ('Reviewed','Resolved') or r.priority_reviewed_at is not null then r.action_taken$new$);
  definition:=replace(definition,$old$when r.status='Reviewed' then 'The report has been reviewed by an administrator.'$old$,
    $new$when r.status='Reviewed' or (r.status='Open' and r.priority_reviewed_at is not null) then 'Assessment recorded. The issue remains Open until scheduled or explicitly resolved.'$new$);
  execute definition;
  definition:=pg_get_functiondef('private.notify_cancellation(uuid)'::regprocedure);
  definition:=replace(definition,$old$'Admin / outcome note: '||r.decision_note||case when r.vehicle_disposition is null then '' else ' Vehicle: '||r.vehicle_disposition||'. '||r.vehicle_note end$old$,
    $new$case when r.vehicle_disposition is null then '' else 'Vehicle: '||r.vehicle_disposition||'. '||left(r.vehicle_note,180)||' ' end||'Admin / outcome note: '||r.decision_note$new$);
  execute definition;
end $$;

create or replace view public.truck_overview with(security_invoker=true) as
select t.*,a.driver_id,p.full_name as driver_name,
  case when t.archived_at is not null then 'Archived' when t.base_status='Out of Service' then 'Out of Service'
    when private.dispatch_document_issue(t.id,a.driver_id,now()) is not null then 'Documents expired'
    when exists(select 1 from public.maintenance_schedules m where m.truck_id=t.id and m.status in ('Scheduled','In Progress') and m.starts_at<=now()) then 'Under Maintenance'
    when exists(select 1 from public.dispatches d where d.truck_id=t.id and d.status in ('On the Way','Not Yet Delivered')) then 'On Delivery'
    else 'Available' end as status,
  case when t.next_maintenance is null then 'Not scheduled' when t.next_maintenance<(now() at time zone 'Asia/Manila')::date then 'Overdue'
    when t.next_maintenance<=(now() at time zone 'Asia/Manila')::date+s.due_soon_days then 'Due Soon' else 'Up to date' end as maintenance_status,
  private.coding_check(t.plate,s.default_area,now(),now()+interval '1 minute') as coding_today
from public.trucks t left join public.driver_truck_assignments a on a.truck_id=t.id and a.ended_at is null
left join public.profiles p on p.id=a.driver_id cross join public.company_settings s;

-- Include the other exceptions that can block a driver's next action.
do $$ declare definition text; begin
  definition:=regexp_replace(pg_get_viewdef('public.operational_attention'::regclass,true),'[;[:space:]]+$','');
  execute 'create or replace view public.operational_attention with(security_invoker=true) as '||definition||$new$
  union all select 'service-'||s.id,s.id,'maintenance','Overdue maintenance',s.code||' · '||s.service_type,
    'The planned service window has ended. Record the actual outcome or reschedule; the truck remains protected.',s.ends_at,1,'maintenance.html'
    from public.maintenance_schedules s where private.is_admin() and s.status in ('Scheduled','In Progress') and s.ends_at<=now()
  union all select 'blocked-trip-'||d.id,d.id,'dispatch','Blocked scheduled trip',d.code||' · '||d.destination,
    'Review the truck and driver documents/availability, then reschedule or reassign this trip explicitly.',d.starts_at,1,'dispatch.html'
    from public.dispatches d join public.trucks t on t.id=d.truck_id where private.is_admin() and d.status='Scheduled' and d.ends_at>now()
    and (t.base_status='Out of Service' or private.dispatch_document_issue(d.truck_id,d.driver_id,d.ends_at) is not null)
  $new$;
end $$;
notify pgrst,'reload schema';
commit;
