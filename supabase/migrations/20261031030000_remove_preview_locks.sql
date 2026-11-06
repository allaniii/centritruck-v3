begin;

-- Restore the implementations retained by the hosted preview migration.
-- Copy their full definitions to preserve validation, security mode and search_path.
do $$
begin
  execute replace(
    pg_get_functiondef('private.command_full(text,jsonb,uuid)'::regprocedure),
    'FUNCTION private.command_full(', 'FUNCTION private.command('
  );
  execute replace(
    pg_get_functiondef('private.notify_full(uuid,text,text,uuid)'::regprocedure),
    'FUNCTION private.notify_full(', 'FUNCTION private.notify('
  );
  execute replace(
    pg_get_functiondef('private.report_summary_full(date,date)'::regprocedure),
    'FUNCTION private.report_summary_full(', 'FUNCTION public.report_summary('
  );
end $$;

create or replace function public.route_allow() returns boolean
language sql security invoker set search_path='' as $$
  select private.route_allow()
$$;

alter policy notifications_read on public.notifications
using(recipient_id=(select auth.uid()) and private.actor_role() is not null);

alter policy audit_read on public.audit_logs
using(private.is_admin());

alter policy maintenance_image_insert on storage.objects
with check(bucket_id='maintenance-images' and private.actor_role()='driver'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists(select 1 from public.driver_truck_assignments
    where driver_id=(select auth.uid()) and ended_at is null));

-- Remove the gate itself and its switch, so settings cannot reactivate preview locks.
drop function private.command_full(text,jsonb,uuid);
drop function private.notify_full(uuid,text,text,uuid);
drop function private.report_summary_full(date,date);
drop function private.require_feature(text);
drop function private.feature_enabled(text);
alter table public.company_settings drop column preview_mode;

notify pgrst, 'reload schema';
commit;
