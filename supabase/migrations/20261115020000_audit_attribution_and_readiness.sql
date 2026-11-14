begin;
create table private.driver_deletion_initiators (
  driver_id uuid primary key,actor_id uuid not null references public.profiles(id),requested_at timestamptz not null default now()
);
revoke all on private.driver_deletion_initiators from public,anon,authenticated;
alter table private.driver_deletion_initiators enable row level security;

create or replace function public.check_driver_deletion(p_driver uuid) returns void
language plpgsql security definer set search_path='' as $$ begin
  if not private.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  perform private.assert_driver_deletable(p_driver);
  insert into private.driver_deletion_initiators(driver_id,actor_id) values(p_driver,auth.uid())
  on conflict(driver_id) do update set actor_id=excluded.actor_id,requested_at=now();
end $$;

do $$ declare definition text; begin
  definition:=pg_get_functiondef('private.on_auth_driver_delete()'::regprocedure);
  definition:=replace(definition,'perform private.assert_driver_deletable(old.id);',$new$
    perform private.assert_driver_deletable(old.id);
    perform set_config('app.operation_actor',coalesce((select actor_id::text from private.driver_deletion_initiators
      where driver_id=old.id and requested_at>now()-interval '10 minutes'),''),true);$new$);
  definition:=replace(definition,$old$insert into public.audit_logs(action,record_id) values('driver_delete',old.id);$old$,
    $new$insert into public.audit_logs(actor_id,action,record_id,source_table,reason)
      values(nullif(current_setting('app.operation_actor',true),'')::uuid,'driver_delete',old.id,'profiles','Archived account deleted after history eligibility check');
    delete from private.driver_deletion_initiators where driver_id=old.id;$new$);
  execute definition;
  definition:=pg_get_functiondef('private.audit_operational_change()'::regprocedure);
  definition:=replace(definition,'actor uuid:=auth.uid();',$new$actor uuid:=coalesce(auth.uid(),nullif(current_setting('app.operation_actor',true),'')::uuid);$new$);
  definition:=replace(definition,'if actor is null then','if actor is null and tg_op<>''DELETE'' then');
  execute definition;
end $$;

-- Auth attaches trusted app_metadata after creation. Attribute the provisioning
-- completion explicitly even if the profile's public fields did not change.
create function private.audit_driver_provisioning() returns trigger language plpgsql security definer set search_path='' as $$
declare initiator uuid:=nullif(new.raw_app_meta_data->>'provisioned_by','')::uuid;
begin
  if new.raw_app_meta_data->>'provision_key' is not null and
    new.raw_app_meta_data->>'provision_key' is distinct from old.raw_app_meta_data->>'provision_key'
    and exists(select 1 from public.profiles where id=initiator and role='admin' and active) then
    insert into public.audit_logs(actor_id,action,record_id,source_table,after_data,reason)
    values(initiator,'driver_provisioned',new.id,'profiles',jsonb_build_object('id',new.id,'active',true),'Administrator created driver account');
  end if;
  return null;
end $$;
revoke all on function private.audit_driver_provisioning() from public,anon,authenticated;
create trigger audit_driver_provisioning after update of raw_app_meta_data on auth.users for each row execute function private.audit_driver_provisioning();

create function private.notify_changed_document() returns trigger language plpgsql security definer set search_path='' as $$
declare d public.dispatches;
begin
  if tg_table_name='drivers' then
    if new.license_expiry is not distinct from old.license_expiry then return null; end if;
    for d in select * from public.dispatches where driver_id=new.id and status='Scheduled' loop
      perform private.notify(d.driver_id,'Licence date updated — verify readiness for '||d.code,'dispatch',d.id);
    end loop;
  else
    if new.registration_expiry is not distinct from old.registration_expiry then return null; end if;
    for d in select * from public.dispatches where truck_id=new.id and status='Scheduled' loop
      perform private.notify(d.driver_id,'Vehicle registration updated — verify readiness for '||d.code,'dispatch',d.id);
    end loop;
  end if;
  return null;
end $$;
revoke all on function private.notify_changed_document() from public,anon,authenticated;
create trigger notify_licence_update after update of license_expiry on public.drivers for each row execute function private.notify_changed_document();
create trigger notify_registration_update after update of registration_expiry on public.trucks for each row execute function private.notify_changed_document();

do $$ declare definition text; begin
  definition:=pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  definition:=replace(definition,$old$if not found or old_dispatch.status<>'Scheduled' then raise exception 'Only a scheduled dispatch can be rescheduled'; end if;$old$,$new$
    if not found or old_dispatch.status<>'Scheduled' then raise exception 'Only a scheduled dispatch can be rescheduled'; end if;
    if length(trim(coalesce(p_payload->>'reason','')))<5 then raise exception 'Explain the dispatch change (at least 5 characters)'; end if;$new$);
  -- The nested approval carries its already-required decision note as the cancellation reason.
  definition:=replace(definition,$old$if v_status='Cancelled' and actor_role<>'admin' then raise exception 'Only administrators can cancel dispatches'; end if;$old$,$new$
    if v_status='Cancelled' and actor_role<>'admin' then raise exception 'Only administrators can cancel dispatches'; end if;
    if v_status='Cancelled' and length(trim(coalesce(p_payload->>'reason','')))<5 then raise exception 'Explain the cancellation (at least 5 characters)'; end if;$new$);
  execute definition;
  definition:=pg_get_functiondef('private.cancellation_command(text,jsonb)'::regprocedure);
  definition:=replace(definition,$old$jsonb_build_object('id',d.id),gen_random_uuid()$old$,$new$jsonb_build_object('id',d.id,'reason','Cancellation approved: '||(p_payload->>'decision_note')),gen_random_uuid()$new$);
  execute definition;
end $$;

notify pgrst,'reload schema';
commit;
