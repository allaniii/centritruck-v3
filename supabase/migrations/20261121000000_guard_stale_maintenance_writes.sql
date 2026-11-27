begin;

alter table public.maintenance_reports add column revision integer not null default 1;
alter table public.maintenance_schedules add column revision integer not null default 1;

create function private.bump_maintenance_revision() returns trigger
language plpgsql set search_path='' as $$ begin
  new.revision := old.revision + 1;
  return new;
end $$;
revoke all on function private.bump_maintenance_revision() from public,anon,authenticated;

create trigger bump_maintenance_revision before update on public.maintenance_reports
for each row execute function private.bump_maintenance_revision();
create trigger bump_maintenance_revision before update on public.maintenance_schedules
for each row execute function private.bump_maintenance_revision();

-- Append the revision while preserving the existing view columns and row policies.
do $$
declare view_name text; source_name text; definition text;
begin
  foreach view_name in array array['report_overview','service_overview'] loop
    source_name := case view_name when 'report_overview' then 'maintenance_reports' else 'maintenance_schedules' end;
    definition := regexp_replace(pg_get_viewdef(('public.' || view_name)::regclass, true), '[;[:space:]]+$', '');
    execute format(
      'create or replace view public.%I with(security_invoker=true) as
       select overview.*, record.revision from (%s) overview join public.%I record using (id)',
      view_name, definition, source_name
    );
  end loop;
end $$;

do $$
declare
  definition text := pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  review_guard constant text := $needle$if not found then raise exception 'Report not found'; end if;
    if p_payload->>'status' not in ('Reviewed','Resolved')$needle$;
  service_guard constant text := $needle$if not found or svc.status in ('Completed','Cancelled') then raise exception 'This service is closed'; end if;$needle$;
  linked_guard constant text := $needle$if nullif(p_payload->>'report_id','') is not null then
      select * into report from public.maintenance_reports where id=(p_payload->>'report_id')::uuid and truck_id=tid;
      if not found then raise exception 'Report does not belong to this truck'; end if;$needle$;
begin
  if strpos(definition, review_guard)=0 or strpos(definition, service_guard)=0 or strpos(definition, linked_guard)=0 then
    raise exception 'Maintenance command checks were not found';
  end if;

  -- Check the revision on the locked row, after the command's idempotency lookup.
  definition := replace(definition, review_guard, $replacement$if not found then raise exception 'Report not found'; end if;
    if (p_payload->>'expected_report_revision') is distinct from report.revision::text then
      raise exception 'This report changed. Reload Maintenance and reopen the report before saving.';
    end if;
    if report.status not in ('Open','Reviewed') then raise exception 'Only an open report can be reviewed.'; end if;
    if p_payload->>'status' not in ('Reviewed','Resolved')$replacement$);

  definition := replace(definition, service_guard, $replacement$if not found then raise exception 'Service not found'; end if;
      if (p_payload->>'expected_service_revision') is distinct from svc.revision::text then
        raise exception 'This service changed. Reload Maintenance and reopen the service before saving.';
      end if;
      if svc.status in ('Completed','Cancelled') then raise exception 'This service is closed'; end if;
      if nullif(p_payload->>'report_id','') is not null
        and (p_payload->>'report_id')::uuid is distinct from svc.report_id then
        raise exception 'A service cannot change its linked report.';
      end if;$replacement$);

  definition := replace(definition, linked_guard, $replacement$if rid is null and nullif(p_payload->>'report_id','') is not null then
      select * into report from public.maintenance_reports where id=(p_payload->>'report_id')::uuid and truck_id=tid for update;
      if not found then raise exception 'Report does not belong to this truck'; end if;
      if (p_payload->>'expected_report_revision') is distinct from report.revision::text then
        raise exception 'This report changed. Reload Maintenance and reopen the report before scheduling.';
      end if;
      if report.status not in ('Open','Reviewed') then raise exception 'Only an open report can be scheduled.'; end if;$replacement$);

  execute definition;
end $$;

notify pgrst, 'reload schema';
commit;
