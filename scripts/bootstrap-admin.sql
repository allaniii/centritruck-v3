-- Run once in the NEW project's SQL Editor, after applying the migration and
-- creating your account in Authentication > Users. Replace the email below.
-- Never put an Auth password or server secret in this file.
do $$
declare admin_id uuid;
begin
  if exists(select 1 from public.profiles where role='admin') then
    raise exception 'An administrator already exists. This first-admin script is intentionally blocked.';
  end if;
  select id into admin_id from auth.users where lower(email)=lower('REPLACE_WITH_YOUR_ADMIN_EMAIL');
  if admin_id is null then raise exception 'Create the Auth account first and replace the email placeholder'; end if;
  update public.profiles set role='admin', active=true where id=admin_id;
  if not found then raise exception 'Profile missing. Apply the migration BEFORE creating the Auth user'; end if;
end $$;
