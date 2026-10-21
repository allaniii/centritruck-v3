-- Auth may attach app_metadata in an UPDATE after the initial INSERT.
-- Complete provisioning inside that same Auth transaction, before createUser returns.
create or replace function private.on_auth_user() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if TG_OP = 'INSERT' then
    insert into public.profiles(id,email,full_name,provision_key)
    values(new.id,lower(new.email),coalesce(nullif(new.raw_user_meta_data->>'full_name',''),split_part(new.email,'@',1)),
      nullif(new.raw_app_meta_data->>'provision_key','')::uuid);
    insert into public.drivers(id,phone,license_number,license_expiry)
    values(new.id,coalesce(new.raw_app_meta_data->>'phone',''),coalesce(new.raw_app_meta_data->>'license_number',''),nullif(new.raw_app_meta_data->>'license_expiry','')::date);
    insert into public.notification_preferences(profile_id) values(new.id);
  elsif nullif(old.raw_app_meta_data->>'provision_key','') is null
    and nullif(new.raw_app_meta_data->>'provision_key','') is not null then
    update public.profiles set provision_key=(new.raw_app_meta_data->>'provision_key')::uuid
      where id=new.id and provision_key is null;
    update public.drivers set
      phone=coalesce(new.raw_app_meta_data->>'phone',''),
      license_number=coalesce(new.raw_app_meta_data->>'license_number',''),
      license_expiry=nullif(new.raw_app_meta_data->>'license_expiry','')::date
      where id=new.id;
  end if;
  return new;
end $$;
revoke all on function private.on_auth_user() from public,anon,authenticated;

create trigger centritruck_auth_user_provisioned
  after update of raw_app_meta_data on auth.users
  for each row
  when (nullif(old.raw_app_meta_data->>'provision_key','') is null
    and nullif(new.raw_app_meta_data->>'provision_key','') is not null)
  execute function private.on_auth_user();

-- Recover missing values from previously affected accounts. Preserve later edits.
update public.drivers d set
  phone=case when d.phone='' then coalesce(u.raw_app_meta_data->>'phone','') else d.phone end,
  license_number=case when d.license_number='' then coalesce(u.raw_app_meta_data->>'license_number','') else d.license_number end,
  license_expiry=coalesce(d.license_expiry,nullif(u.raw_app_meta_data->>'license_expiry','')::date)
from auth.users u
join public.profiles p on p.id=u.id
where d.id=u.id and p.provision_key is null
  and nullif(u.raw_app_meta_data->>'provision_key','') is not null;

update public.profiles p set provision_key=(u.raw_app_meta_data->>'provision_key')::uuid
from auth.users u
where p.id=u.id and p.provision_key is null
  and nullif(u.raw_app_meta_data->>'provision_key','') is not null;
