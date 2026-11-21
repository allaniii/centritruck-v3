begin;

-- All operational role checks share this helper, including commands, views,
-- and Storage. A password-only administrator has no operational role.
create or replace function private.actor_role() returns text
language sql stable security definer set search_path='' as $$
  select p.role
    from public.profiles p
   where p.id=(select auth.uid()) and p.active
     and (p.role<>'admin' or (select auth.jwt()->>'aal')='aal2')
$$;

-- Sign-in needs the caller's own active identity to route to setup or challenge.
-- Cross-account profile reads still require the administrator's elevated session.
alter policy profiles_read on public.profiles
  using (private.is_admin() or (id=(select auth.uid()) and active));

commit;
