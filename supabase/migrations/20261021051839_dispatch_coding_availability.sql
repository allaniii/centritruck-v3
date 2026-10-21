-- Evaluate every picker row for the selected area and full travel interval.
create function public.dispatch_truck_options(p_area text,p_start timestamptz,p_end timestamptz,p_dispatch uuid default null)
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
      when exists(select 1 from public.dispatches d where d.truck_id=t.id and d.id is distinct from p_dispatch and d.status not in ('Delivered','Cancelled') and
        ((d.starts_at<p_end and d.ends_at>p_start) or d.ends_at<now())) then 'On Delivery'
      else 'Available' end,
    c.result
  from public.trucks t
  cross join lateral (select private.coding_check(t.plate,p_area,p_start,p_end) as result) c
  where t.archived_at is null;
end $$;
revoke all on function public.dispatch_truck_options(text,timestamptz,timestamptz,uuid) from public,anon;
grant execute on function public.dispatch_truck_options(text,timestamptz,timestamptz,uuid) to authenticated;

-- A single configured area is unambiguous; preserve any existing default.
update public.company_settings set default_area=(select min(name) from public.coding_areas where active),updated_at=now()
where default_area is null and (select count(*) from public.coding_areas where active)=1;

-- Complete the requested Metro Manila split windows, retaining all existing rules.
insert into public.coding_rules(area,weekday,digits,start_time,end_time,active)
select r.area,r.weekday,r.digits,'17:00'::time,'20:00'::time,true
from public.coding_rules r
where r.area='Metro Manila' and r.active and r.weekday between 1 and 5
  and r.start_time='07:00'::time and r.end_time='10:00'::time
  and not exists(select 1 from public.coding_rules e where e.area=r.area and e.weekday=r.weekday and e.digits=r.digits
    and e.start_time='17:00'::time and e.end_time='20:00'::time);
