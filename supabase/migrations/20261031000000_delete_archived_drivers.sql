begin;

-- Share the command lock so restoring/assigning a driver cannot race deletion.
create function private.assert_driver_deletable(p_driver uuid) returns void
language plpgsql security definer set search_path='' as $$
declare driver public.profiles;
begin
  perform pg_advisory_xact_lock(481712401);
  select * into driver from public.profiles where id=p_driver and role='driver' for update;
  if not found then raise exception 'Driver not found'; end if;
  if driver.active then raise exception 'Archive the driver first'; end if;
  if exists(select 1 from public.driver_truck_assignments where driver_id=p_driver or actor_id=p_driver)
    or exists(select 1 from public.dispatches where driver_id=p_driver or created_by=p_driver)
    or exists(select 1 from public.attendance where driver_id=p_driver)
    or exists(select 1 from public.maintenance_reports where driver_id=p_driver)
    or exists(select 1 from public.delivery_status_logs where actor_id=p_driver) then
    raise exception 'This driver has operational history. Keep the account archived to preserve those records';
  end if;
end $$;
revoke all on function private.assert_driver_deletable(uuid) from public,anon,authenticated,service_role;

-- Called with the administrator's user JWT to return readable eligibility errors.
create function public.check_driver_deletion(p_driver uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  perform private.assert_driver_deletable(p_driver);
end $$;
revoke all on function public.check_driver_deletion(uuid) from public,anon;
grant execute on function public.check_driver_deletion(uuid) to authenticated;

-- Auth's admin.deleteUser owns the transaction: any failure rolls back both
-- the login removal and this cleanup. Operational foreign keys remain restrictive.
create function private.on_auth_driver_delete() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.profiles where id=old.id) then return old; end if;
  perform private.assert_driver_deletable(old.id);
  delete from public.notifications where recipient_id=old.id;
  delete from public.notification_preferences where profile_id=old.id;
  delete from private.requests where actor_id=old.id;
  delete from private.rate_limits where actor_id=old.id;
  -- Retain audit events after the account is gone.
  update public.audit_logs set actor_id=null where actor_id=old.id;
  delete from public.drivers where id=old.id;
  delete from public.profiles where id=old.id;
  insert into public.audit_logs(action,record_id) values('driver_delete',old.id);
  return old;
end $$;
revoke all on function private.on_auth_driver_delete() from public,anon,authenticated,service_role;
create trigger centritruck_auth_driver_delete before delete on auth.users
for each row execute function private.on_auth_driver_delete();

commit;
