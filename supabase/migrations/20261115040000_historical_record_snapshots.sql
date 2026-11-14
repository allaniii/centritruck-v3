begin;
-- History needs the vehicle identity on the record, not ongoing permission to
-- read a former truck's mutable notes, mileage, registration and service state.
alter table public.dispatches add column truck_snapshot jsonb not null default '{}';
alter table public.maintenance_reports add column truck_snapshot jsonb not null default '{}';
alter table public.maintenance_schedules add column truck_snapshot jsonb not null default '{}';
update public.dispatches d set truck_snapshot=jsonb_build_object('code',t.code,'plate',t.plate,'type',t.type) from public.trucks t where t.id=d.truck_id;
update public.maintenance_reports r set truck_snapshot=jsonb_build_object('code',t.code,'plate',t.plate,'type',t.type) from public.trucks t where t.id=r.truck_id;
update public.maintenance_schedules s set truck_snapshot=jsonb_build_object('code',t.code,'plate',t.plate,'type',t.type) from public.trucks t where t.id=s.truck_id;

create function private.snapshot_record_truck() returns trigger
language plpgsql security definer set search_path='' as $$ begin
  if tg_op='INSERT' or new.truck_id is distinct from old.truck_id or new.truck_snapshot='{}'::jsonb then
    select jsonb_build_object('code',code,'plate',plate,'type',type) into new.truck_snapshot from public.trucks where id=new.truck_id;
  else new.truck_snapshot:=old.truck_snapshot; end if;
  return new;
end $$;
revoke all on function private.snapshot_record_truck() from public,anon,authenticated;
create trigger snapshot_record_truck before insert or update on public.dispatches for each row execute function private.snapshot_record_truck();
create trigger snapshot_record_truck before insert or update on public.maintenance_reports for each row execute function private.snapshot_record_truck();
create trigger snapshot_record_truck before insert or update on public.maintenance_schedules for each row execute function private.snapshot_record_truck();

-- Preserve the exact public column order, including review fields added by later migrations.
do $$ declare view_name text; source_name text; alias_name text; columns text; joins text; begin
  foreach view_name in array array['dispatch_overview','report_overview','service_overview'] loop
    source_name:=case view_name when 'dispatch_overview' then 'dispatches' when 'report_overview' then 'maintenance_reports' else 'maintenance_schedules' end;
    alias_name:=case view_name when 'dispatch_overview' then 'd' else 'm' end;
    select string_agg(case attname
      when 'plate' then format('coalesce(t.plate,%I.truck_snapshot->>''plate'') as plate',alias_name)
      when 'truck_code' then format('coalesce(t.code,%I.truck_snapshot->>''code'') as truck_code',alias_name)
      when 'truck_type' then format('coalesce(t.type,%I.truck_snapshot->>''type'') as truck_type',alias_name)
      when 'driver_name' then 'p.full_name as driver_name'
      when 'coding_status' then 'case when d.status in (''Delivered'',''Cancelled'') then ''Historical trip'' else private.coding_check(coalesce(t.plate,d.truck_snapshot->>''plate''),d.area,greatest(d.starts_at,now()),greatest(d.ends_at,now()+interval ''1 minute'')) end as coding_status'
      else format('%I.%I',alias_name,attname) end,',' order by attnum) into columns
      from pg_attribute where attrelid=('public.'||view_name)::regclass and attnum>0 and not attisdropped;
    joins:=format(' from public.%I %I left join public.trucks t on t.id=%I.truck_id',source_name,alias_name,alias_name);
    if view_name<>'service_overview' then joins:=joins||format(' join public.profiles p on p.id=%I.driver_id',alias_name); end if;
    execute format('create or replace view public.%I with(security_invoker=true) as select %s%s',view_name,columns,joins);
  end loop;
end $$;
create or replace function private.owns_truck(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.actor_role()='driver' and exists(select 1 from public.driver_truck_assignments
    where driver_id=auth.uid() and truck_id=p_id and ended_at is null)
$$;
notify pgrst,'reload schema';
commit;
