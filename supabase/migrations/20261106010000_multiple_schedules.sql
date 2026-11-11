begin;

-- Reservations are interval-specific. A missed, unstarted schedule is not a
-- perpetual lock. An overdue running trip still occupies the current interval.
create function private.dispatch_interval_conflict(p_truck uuid,p_driver uuid,p_start timestamptz,p_end timestamptz,p_exclude uuid default null)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.dispatches d
    where (d.truck_id=p_truck or d.driver_id=p_driver) and d.id is distinct from p_exclude
      and d.status in ('Scheduled','On the Way','Not Yet Delivered')
      and d.starts_at<p_end
      and (case when d.status in ('On the Way','Not Yet Delivered')
        then greatest(d.ends_at,now()+interval '1 minute') else d.ends_at end)>p_start)
$$;
revoke all on function private.dispatch_interval_conflict(uuid,uuid,timestamptz,timestamptz,uuid) from public,anon;
grant execute on function private.dispatch_interval_conflict(uuid,uuid,timestamptz,timestamptz,uuid) to authenticated;

create or replace function public.dispatch_truck_options(p_area text,p_start timestamptz,p_end timestamptz,p_dispatch uuid default null)
returns table(truck_id uuid,status text,coding text)
language plpgsql stable security invoker set search_path='' as $$
begin
  if private.actor_role() is distinct from 'admin' then raise exception 'Administrator required'; end if;
  return query
  select t.id,
    case when t.base_status<>'Available' then t.base_status
      when exists(select 1 from public.maintenance_schedules m where m.truck_id=t.id and m.status in ('Scheduled','In Progress') and
        ((m.starts_at<p_end and m.ends_at>p_start) or (m.starts_at<now() and m.ends_at<now()))) then 'Under Maintenance'
      when c.result<>'Allowed' then c.result
      when private.dispatch_interval_conflict(t.id,a.driver_id,p_start,p_end,p_dispatch) then 'Schedule conflict'
      else 'Available' end,
    c.result
  from public.trucks t
  left join public.driver_truck_assignments a on a.truck_id=t.id and a.ended_at is null
  cross join lateral (select private.coding_check(t.plate,p_area,p_start,p_end) as result) c
  where t.archived_at is null;
end $$;

create or replace function public.truck_eligibility(p_truck uuid,p_area text,p_start timestamptz,p_end timestamptz)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare t public.trucks; coding text; reason text; driver uuid;
begin
  select * into t from public.trucks where id=p_truck;
  if not found or private.actor_role() is null then raise exception 'Vehicle unavailable'; end if;
  select a.driver_id into driver from public.driver_truck_assignments a where a.truck_id=p_truck and a.ended_at is null;
  coding:=private.coding_check(t.plate,p_area,p_start,p_end);
  reason:=case when t.archived_at is not null then 'Archived' when t.base_status<>'Available' then t.base_status
    when exists(select 1 from public.maintenance_schedules m where m.truck_id=t.id and m.status in ('Scheduled','In Progress') and
      ((m.starts_at<p_end and m.ends_at>p_start) or (m.starts_at<now() and m.ends_at<now()))) then 'Under Maintenance'
    when coding<>'Allowed' then coding
    when private.dispatch_interval_conflict(t.id,driver,p_start,p_end) then 'Schedule conflict'
    else 'Available' end;
  return jsonb_build_object('status',reason,'coding',coding,'area',p_area,'start',p_start,'end',p_end,'timezone','Asia/Manila');
end $$;

do $migration$
declare definition text;
  old_booking text:=$old$if exists(select 1 from public.dispatches where (truck_id=tid or driver_id=did) and id<>coalesce(rid,'00000000-0000-0000-0000-000000000000') and status not in ('Delivered','Cancelled') and
      ((starts_at<v_end and ends_at>v_start) or ends_at<now())) then raise exception 'Truck or driver has an overlapping or overdue unfinished dispatch'; end if;$old$;
  old_departure text:=$old$if exists(select 1 from public.dispatches where id<>old_dispatch.id and (truck_id=old_dispatch.truck_id or driver_id=old_dispatch.driver_id)
        and status not in ('Delivered','Cancelled') and ((starts_at<greatest(old_dispatch.ends_at,now()+interval '1 minute') and ends_at>now()) or ends_at<now())) then
        raise exception 'Another dispatch is active or overdue. Contact your administrator'; end if;$old$;
begin
  definition:=pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  if position(old_booking in definition)=0 or position(old_departure in definition)=0 then
    raise exception 'Unexpected scheduling implementation; migration was not applied';
  end if;
  definition:=replace(definition,old_booking,$new$
    if private.dispatch_interval_conflict(tid,did,v_start,v_end,rid) then
      raise exception 'Truck or driver has an overlapping dispatch in this time window'; end if;
  $new$);
  definition:=replace(definition,old_departure,$new$
    if old_dispatch.status='Scheduled' and now()>=old_dispatch.ends_at then
      raise exception 'This scheduled window has ended. Ask the administrator to reschedule this trip'; end if;
    if exists(select 1 from public.dispatches where id<>old_dispatch.id
      and (truck_id=old_dispatch.truck_id or driver_id=old_dispatch.driver_id)
      and status in ('On the Way','Not Yet Delivered')) then
      raise exception 'Another trip is already On Route. Complete or cancel it before starting this schedule'; end if;
    if private.dispatch_interval_conflict(old_dispatch.truck_id,old_dispatch.driver_id,now(),greatest(old_dispatch.ends_at,now()+interval '1 minute'),old_dispatch.id) then
      raise exception 'Another scheduled trip overlaps the remaining delivery window'; end if;
  $new$);
  execute definition;
end $migration$;

-- A reservation alone does not mean the truck has actually departed.
create or replace view public.truck_overview with(security_invoker=true) as
select t.*,a.driver_id,p.full_name as driver_name,
  case when t.archived_at is not null then 'Archived' when t.base_status='Out of Service' then 'Out of Service'
    when exists(select 1 from public.maintenance_schedules m where m.truck_id=t.id and m.status in ('Scheduled','In Progress') and m.starts_at<=now()) then 'Under Maintenance'
    when exists(select 1 from public.dispatches d where d.truck_id=t.id and d.status in ('On the Way','Not Yet Delivered')) then 'On Delivery'
    else 'Available' end as status,
  case when t.next_maintenance is null then 'Not scheduled' when t.next_maintenance<(now() at time zone 'Asia/Manila')::date then 'Overdue'
    when t.next_maintenance<=(now() at time zone 'Asia/Manila')::date+s.due_soon_days then 'Due Soon' else 'Up to date' end as maintenance_status,
  private.coding_check(t.plate,s.default_area,now(),now()+interval '1 minute') as coding_today
from public.trucks t
left join public.driver_truck_assignments a on a.truck_id=t.id and a.ended_at is null
left join public.profiles p on p.id=a.driver_id
cross join public.company_settings s;

notify pgrst,'reload schema';
commit;
