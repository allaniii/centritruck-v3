begin;

alter table public.profiles
  add column admin_mfa_opted_in boolean not null default false,
  add column admin_mfa_disable_until timestamptz;

update public.profiles p set admin_mfa_opted_in=true
 where p.role='admin'
   and exists(select 1 from auth.mfa_factors f where f.user_id=p.id and f.status='verified');

-- Keep opt-in across lost or externally removed factors. Only a confirmed
-- disable request followed by removal of the last verified factor turns it off.
create function private.sync_admin_mfa() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    if old.status='verified' then
      perform 1 from public.profiles where id=old.user_id and role='admin' for update;
      update public.profiles p set admin_mfa_opted_in=false,admin_mfa_disable_until=null
       where p.id=old.user_id and p.role='admin' and p.admin_mfa_disable_until>clock_timestamp()
         and not exists(select 1 from auth.mfa_factors f where f.user_id=p.id and f.status='verified');
    end if;
    return old;
  end if;

  if new.status='verified' and (tg_op='INSERT' or old.status is distinct from new.status) then
    update public.profiles set admin_mfa_opted_in=true,admin_mfa_disable_until=null
     where id=new.user_id and role='admin';
  end if;
  return new;
end $$;
revoke all on function private.sync_admin_mfa() from public,anon,authenticated;
create trigger centritruck_sync_admin_mfa
after insert or update of status or delete on auth.mfa_factors
for each row execute function private.sync_admin_mfa();

create function private.admin_mfa_state(p_id uuid,p_opted_in boolean) returns text
language sql stable set search_path='' as $$
  select case
    when exists(select 1 from auth.mfa_factors f where f.user_id=p_id and f.status='verified')
      then case when (select auth.jwt()->>'aal')='aal2' then 'on' else 'verify' end
    when p_opted_in then 'recovery'
    else 'off'
  end
$$;
revoke all on function private.admin_mfa_state(uuid,boolean) from public,anon,authenticated;

create or replace function private.actor_role() returns text
language sql stable security definer set search_path='' as $$
  select p.role from public.profiles p
   where p.id=(select auth.uid()) and p.active
     and (p.role<>'admin' or private.admin_mfa_state(p.id,p.admin_mfa_opted_in) in ('off','on'))
$$;

create function public.admin_mfa_state() returns text
language sql stable security definer set search_path='' as $$
  select private.admin_mfa_state(p.id,p.admin_mfa_opted_in)
    from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='admin'
$$;
revoke all on function public.admin_mfa_state() from public,anon;
grant execute on function public.admin_mfa_state() to authenticated;

create function public.authorize_admin_mfa_disable() returns void
language plpgsql security definer set search_path='' as $$
declare claims jsonb:=auth.jwt();
begin
  if claims->>'aal' is distinct from 'aal2' or not exists (
    select 1 from jsonb_array_elements(coalesce(claims->'amr','[]'::jsonb)) as method
     where method->>'method'='totp'
       and (method->>'timestamp')::numeric between extract(epoch from now()-interval '2 minutes') and extract(epoch from now())+5
  ) then
    raise exception 'Verify a fresh authenticator code before turning off MFA' using errcode='42501';
  end if;

  update public.profiles p set admin_mfa_disable_until=now()+interval '2 minutes'
   where p.id=(select auth.uid()) and p.active and p.role='admin'
     and private.admin_mfa_state(p.id,p.admin_mfa_opted_in)='on';
  if not found then raise exception 'An active administrator with MFA is required' using errcode='42501'; end if;
end $$;
revoke all on function public.authorize_admin_mfa_disable() from public,anon;
grant execute on function public.authorize_admin_mfa_disable() to authenticated;

commit;
