begin;

create or replace function public.report_summary(p_from date,p_to date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb; start_at timestamptz:=p_from::timestamp at time zone 'Asia/Manila'; end_at timestamptz:=(p_to+1)::timestamp at time zone 'Asia/Manila';
begin
  if not private.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'Choose a range up to 367 days'; end if;
  select jsonb_build_object(
    'period_from',p_from,'period_to',p_to,'timezone','Asia/Manila','fleet_snapshot_at',now(),
    'dispatches',(select count(*) from public.dispatches where starts_at>=start_at and starts_at<end_at),
    'delivered',(select count(*) from public.dispatches where starts_at>=start_at and starts_at<end_at and status='Delivered'),
    'cancelled',(select count(*) from public.dispatches where starts_at>=start_at and starts_at<end_at and status='Cancelled'),
    'on_time',(select count(*) from public.dispatches where starts_at>=start_at and starts_at<end_at and status='Delivered' and completed_at<=ends_at),
    'avg_trip_hours',(select round(avg(extract(epoch from(completed_at-departed_at))/3600)::numeric,2) from public.dispatches where starts_at>=start_at and starts_at<end_at and status='Delivered'),
    'completed_in_period',(select count(*) from public.dispatches where status='Delivered' and completed_at>=start_at and completed_at<end_at),
    'cancelled_in_period',(select count(*) from public.dispatches where status='Cancelled' and completed_at>=start_at and completed_at<end_at),
    'maintenance_cost',(select coalesce(sum(cost),0) from public.maintenance_schedules where completed_at>=start_at and completed_at<end_at and status='Completed'),
    'repairs',(select count(*) from public.maintenance_schedules where completed_at>=start_at and completed_at<end_at and status='Completed'),
    'attendance_hours',(select round(coalesce(sum(extract(epoch from(least(time_out,end_at)-greatest(time_in,start_at))))/3600,0)::numeric,2)
      from public.attendance where time_out is not null and time_in<end_at and time_out>start_at),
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

create function public.attendance_in_period(p_from date,p_to date)
returns table(id uuid,driver_id uuid,driver_name text,local_date date,time_in timestamptz,time_out timestamptz,hours numeric,status text)
language plpgsql stable security invoker set search_path='' as $$
declare begin_at timestamptz:=p_from::timestamp at time zone 'Asia/Manila'; finish_at timestamptz:=(p_to+1)::timestamp at time zone 'Asia/Manila';
begin
  if not private.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'Choose a range up to 367 days'; end if;
  return query select a.id,a.driver_id,p.full_name,a.local_date,a.time_in,a.time_out,
    round((extract(epoch from(least(a.time_out,finish_at)-greatest(a.time_in,begin_at)))/3600)::numeric,2),'Completed'::text
  from public.attendance a join public.profiles p on p.id=a.driver_id
  where a.time_out is not null and a.time_in<finish_at and a.time_out>begin_at;
end $$;
revoke all on function public.attendance_in_period(date,date) from public,anon;
grant execute on function public.attendance_in_period(date,date) to authenticated;

-- An exception is a review task, not a silent change to a delivery or shift.
create view public.operational_attention with(security_invoker=true) as
  select 'trip-'||d.id::text as id,d.id as record_id,'dispatch'::text as kind,'Missed departure'::text as category,
    d.code||' · '||d.pickup||' → '||d.destination as title,
    'The scheduled window ended without departure. Reschedule or cancel with a reason.'::text as detail,
    d.ends_at as created_at,1 as priority,'dispatch.html'::text as page
    from public.dispatches d where private.is_admin() and d.status='Scheduled' and d.ends_at<=now()
  union all
  select 'shift-'||a.id,a.id,'attendance','Long-open shift',p.full_name,
    'Open for more than 24 hours. Verify actual times before making an audited correction.',a.time_in,2,'attendance.html'
    from public.attendance a join public.profiles p on p.id=a.driver_id
    where private.is_admin() and a.time_out is null and a.time_in<now()-interval '24 hours'
  union all
  select 'report-'||r.id,r.id,'reports','Unscheduled report',r.code||' · '||r.category,
    case when r.priority_reviewed_at is null then 'Assess the issue, then schedule work or resolve with an explanation.' else 'Assessment recorded; schedule work or explicitly resolve the issue.' end,
    r.created_at,case when r.priority in ('High','Urgent') then 1 else 3 end,'maintenance.html'
    from public.maintenance_reports r where private.is_admin() and r.status in ('Open','Reviewed')
    and not exists(select 1 from public.maintenance_schedules s where s.report_id=r.id and s.status in ('Scheduled','In Progress'))
  union all
  select 'cancel-'||r.id,r.id,'cancellation','Cancellation request',r.dispatch_code||' · '||r.driver_name,
    case when r.created_at<now()-interval '24 hours' then 'Awaiting a decision for more than 24 hours. ' else '' end||r.reason,
    r.created_at,1,'dispatch.html' from public.cancellation_requests r where private.is_admin() and r.status='Pending'
  union all
  select 'licence-'||d.id,d.id,'driver','Licence date review',p.full_name,
    case when d.license_expiry is null then 'Licence expiry is missing. Verify the document and affected bookings.'
      else 'Licence expires '||d.license_expiry||'. Review upcoming bookings; expired documents block departure.' end,
    coalesce(d.license_expiry::timestamp at time zone 'Asia/Manila',d.created_at),2,'drivers.html'
    from public.drivers d join public.profiles p on p.id=d.id cross join public.company_settings s
    where private.is_admin() and p.active and (d.license_expiry is null or d.license_expiry<=(now() at time zone 'Asia/Manila')::date+s.due_soon_days)
  union all
  select 'registration-'||t.id,t.id,'truck','Registration date review',t.code||' · '||t.plate,
    case when t.registration_expiry is null then 'Registration expiry is missing. Verify the document and affected bookings.'
      else 'Registration expires '||t.registration_expiry||'. Review upcoming bookings; expired documents block departure.' end,
    coalesce(t.registration_expiry::timestamp at time zone 'Asia/Manila',t.created_at),2,'trucks.html'
    from public.trucks t cross join public.company_settings s where private.is_admin() and t.archived_at is null
    and (t.registration_expiry is null or t.registration_expiry<=(now() at time zone 'Asia/Manila')::date+s.due_soon_days);
revoke all on public.operational_attention from public,anon,authenticated;
grant select on public.operational_attention to authenticated;
grant select on public.operational_attention to service_role;

notify pgrst,'reload schema';
commit;
