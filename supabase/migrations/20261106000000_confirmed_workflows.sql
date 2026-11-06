begin;

alter table public.maintenance_reports
  add column suggested_priority text check(suggested_priority in ('Low','Medium','High','Urgent')),
  add column priority_reviewed_at timestamptz,
  add column priority_reviewed_by uuid references public.profiles(id);

-- Preserve existing decisions; unreviewed legacy reports remain visible for review.
update public.maintenance_reports set suggested_priority=priority,
  priority_reviewed_at=case when status<>'Open' then created_at end;

create function private.report_submission_rules() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if nullif(new.image_path,'') is null then raise exception 'A maintenance photo is required'; end if;
  if split_part(new.image_path,'/',1)<>new.driver_id::text or not exists(
    select 1 from storage.objects where bucket_id='maintenance-images' and name=new.image_path
  ) then raise exception 'Upload a maintenance photo to your own folder first'; end if;
  new.suggested_priority:=case new.category
    when 'Brakes' then 'High' when 'Engine' then 'High' when 'Tires' then 'High'
    when 'Transmission' then 'High' when 'Lights' then 'Low' else 'Medium' end;
  new.priority:=new.suggested_priority;
  new.priority_reviewed_at:=null;
  new.priority_reviewed_by:=null;
  return new;
end $$;
revoke all on function private.report_submission_rules() from public;
create trigger report_submission_rules before insert on public.maintenance_reports
for each row execute function private.report_submission_rules();

-- Extend the guarded command rather than creating an alternate write path.
do $migration$
declare definition text;
begin
  definition:=pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  if position('when ''truck_save'' then' in definition)=0
    or position('update public.maintenance_reports set status=p_payload->>''status'',action_taken=p_payload->>''action_taken'',' in definition)=0 then
    raise exception 'Unexpected command definition; workflow migration was not applied';
  end if;
  definition:=replace(definition, 'when ''truck_save'' then', $branch$
  when 'truck_availability' then
    if p_payload->>'base_status' not in ('Available','Out of Service') or p_payload->>'base_status' is null then
      raise exception 'Choose Available or Out of Service'; end if;
    select * into truck from public.trucks where id=rid and archived_at is null for update;
    if not found then raise exception 'Truck unavailable'; end if;
    if p_payload->>'base_status'='Available' and exists(
      select 1 from public.maintenance_schedules where truck_id=rid and status='In Progress'
    ) then raise exception 'Complete in-progress maintenance before returning this truck to service'; end if;
    update public.trucks set base_status=p_payload->>'base_status',updated_at=now() where id=rid;
  when 'coding_schedule_save' then
    if jsonb_array_length(coalesce(p_payload->'rules','[]'::jsonb)) not between 1 and 30 then
      raise exception 'Supply between 1 and 30 weekly coding rules'; end if;
    if not exists(select 1 from public.coding_areas where name=p_payload->>'area' and active) then
      raise exception 'Select an active coding area'; end if;
    update public.coding_areas set policy='rules' where name=p_payload->>'area';
    delete from public.coding_rules where area=p_payload->>'area';
    insert into public.coding_rules(area,weekday,digits,start_time,end_time,active)
    select p_payload->>'area',(r->>'weekday')::integer,regexp_replace(r->>'digits','[, ]','','g'),
      (r->>'start_time')::time,(r->>'end_time')::time,true from jsonb_array_elements(p_payload->'rules') r;
    if exists(select 1 from public.dispatches d join public.trucks t on t.id=d.truck_id
      where d.status not in ('Delivered','Cancelled') and d.area=p_payload->>'area'
      and private.coding_check(t.plate,d.area,greatest(d.starts_at,now()),greatest(d.ends_at,now()+interval '1 minute'))<>'Allowed') then
      raise exception 'Coding schedule conflicts with an active dispatch. Resolve that dispatch first'; end if;
  when 'truck_save' then
  $branch$);
  definition:=replace(definition,
    'update public.maintenance_reports set status=p_payload->>''status'',action_taken=p_payload->>''action_taken'',',
    'if coalesce(p_payload->>''priority'','''') not in (''Low'',''Medium'',''High'',''Urgent'') then raise exception ''Confirm the report priority''; end if;
    update public.maintenance_reports set priority=p_payload->>''priority'',priority_reviewed_at=now(),priority_reviewed_by=actor,
      status=p_payload->>''status'',action_taken=p_payload->>''action_taken'','
  );
  definition:=replace(definition,
    'update public.maintenance_reports set status=case when v_status=''Completed''',
    'update public.maintenance_reports set priority=p_payload->>''priority'',priority_reviewed_at=now(),priority_reviewed_by=actor,
      status=case when v_status=''Completed'''
  );
  execute definition;
end $migration$;

-- Append new review fields without changing existing view column identities.
do $$ declare definition text; begin
  definition:=regexp_replace(pg_get_viewdef('public.report_overview'::regclass,true),'[;[:space:]]+$','');
  execute 'create or replace view public.report_overview with(security_invoker=true) as
    select base.*,r.suggested_priority,r.priority_reviewed_at,r.priority_reviewed_by
    from ('||definition||') base join public.maintenance_reports r on r.id=base.id';
end $$;

notify pgrst, 'reload schema';
commit;
