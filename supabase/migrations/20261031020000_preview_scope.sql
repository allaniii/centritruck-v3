begin;
-- Edition is owner-managed: ordinary settings commands never update this flag.
alter table public.company_settings add column preview_mode boolean not null default true;
create function private.feature_enabled(p_feature text) returns boolean
language sql stable security definer set search_path='' as $$
  select p_feature in ('dashboard','trucks','drivers','assignments','dispatch','attendance')
    or (p_feature in ('maintenance','routing','reports','notifications')
      and exists(select 1 from public.company_settings where id and not preview_mode))
$$;
revoke all on function private.feature_enabled(text) from public,anon;
grant execute on function private.feature_enabled(text) to authenticated;
create function private.require_feature(p_feature text) returns void
language plpgsql stable security definer set search_path='' as $$
begin
  if private.actor_role() is null then
    raise exception 'An active account is required' using errcode='42501';
  end if;
  if not private.feature_enabled(p_feature) then
    raise exception 'Feature Locked (60%% preview): %. Coming Soon.',p_feature using errcode='42501';
  end if;
end $$;
revoke all on function private.require_feature(text) from public,anon;
grant execute on function private.require_feature(text) to authenticated;
-- Keep the original transaction logic, with a single gate ahead of every command.
alter function private.command(text,jsonb,uuid) rename to command_full;
revoke all on function private.command_full(text,jsonb,uuid) from public,anon,authenticated,service_role;
create function private.command(p_action text,p_payload jsonb,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_action in ('report','report_review','service_save') then
    perform private.require_feature('maintenance');
  elsif p_action in ('area_save','rule_save','rule_delete') then
    perform private.require_feature('routing');
  elsif p_action='notification' then
    perform private.require_feature('notifications');
  elsif p_action='settings' and not private.feature_enabled('routing') then
    if nullif(p_payload->>'default_area','') is distinct from (select default_area from public.company_settings where id) then
      perform private.require_feature('routing');
    end if;
    if (p_payload->>'due_soon_days')::integer is distinct from (select due_soon_days from public.company_settings where id) then
      perform private.require_feature('maintenance');
    end if;
  end if;
  return private.command_full(p_action,p_payload,p_request_id);
end $$;
revoke all on function private.command(text,jsonb,uuid) from public,anon;
grant execute on function private.command(text,jsonb,uuid) to authenticated;
create or replace function public.command(p_action text,p_payload jsonb,p_request_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
  select private.command(p_action,p_payload,p_request_id)
$$;
-- No live notification rows are generated in preview mode.
alter function private.notify(uuid,text,text,uuid) rename to notify_full;
revoke all on function private.notify_full(uuid,text,text,uuid) from public,anon,authenticated,service_role;
create function private.notify(p_recipient uuid,p_title text,p_kind text,p_record uuid)
returns void language plpgsql set search_path='' as $$
begin
  if private.feature_enabled('notifications') then
    perform private.notify_full(p_recipient,p_title,p_kind,p_record);
  end if;
end $$;
revoke all on function private.notify(uuid,text,text,uuid) from public,anon,authenticated,service_role;
-- Reinstall the body after renaming its callee so cached plans use the new gate.
do $$ begin execute pg_get_functiondef('private.command_full(text,jsonb,uuid)'::regprocedure); end $$;
alter function public.report_summary(date,date) set schema private;
alter function private.report_summary(date,date) rename to report_summary_full;
revoke all on function private.report_summary_full(date,date) from public,anon,authenticated,service_role;
create function public.report_summary(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  perform private.require_feature('reports');
  return private.report_summary_full(p_from,p_to);
end $$;
revoke all on function public.report_summary(date,date) from public,anon;
grant execute on function public.report_summary(date,date) to authenticated;
-- The route Edge Function calls this gate before contacting any provider.
create or replace function public.route_allow() returns boolean
language plpgsql security invoker set search_path='' as $$
begin
  perform private.require_feature('routing');
  return private.route_allow();
end $$;
alter policy notifications_read on public.notifications
using(recipient_id=(select auth.uid()) and private.actor_role() is not null
  and private.feature_enabled('notifications'));
alter policy audit_read on public.audit_logs
using(private.is_admin() and private.feature_enabled('reports'));
-- Storage uploads must be denied even if someone bypasses the preview UI.
alter policy maintenance_image_insert on storage.objects
with check(bucket_id='maintenance-images' and private.actor_role()='driver'
  and private.feature_enabled('maintenance')
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists(select 1 from public.driver_truck_assignments where driver_id=(select auth.uid()) and ended_at is null));
commit;