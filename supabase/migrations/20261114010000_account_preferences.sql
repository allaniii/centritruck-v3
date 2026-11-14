begin;

-- Profile and notification forms save independently without overwriting each other.
-- Keep the existing command's actor checks, request IDs, lock and audit trail.
do $$
declare definition text; first_pos integer; next_pos integer;
begin
  definition:=pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  first_pos:=position('when ''profile'' then' in definition);
  next_pos:=position('when ''notification'' then' in definition);
  if first_pos=0 or next_pos<=first_pos then raise exception 'Unexpected profile command definition'; end if;
  definition:=substring(definition from 1 for first_pos-1)||$branch$
    when 'profile' then
      rid:=actor;
      if not (p_payload ?| array['full_name','maintenance','dispatch','reports']) then
        raise exception 'Choose account details or notification preferences to update'; end if;
      if p_payload ? 'full_name' then
        if length(trim(coalesce(p_payload->>'full_name',''))) not between 1 and 120 then
          raise exception 'Full name must contain 1 to 120 characters'; end if;
        update public.profiles set full_name=trim(p_payload->>'full_name') where id=actor;
      end if;
      if p_payload ?| array['maintenance','dispatch','reports'] then
        if exists(select 1 from jsonb_each(p_payload) e where e.key in ('maintenance','dispatch','reports') and jsonb_typeof(e.value)<>'boolean') then
          raise exception 'Notification preferences must be true or false'; end if;
        insert into public.notification_preferences(profile_id,maintenance,dispatch,reports)
        values(actor,coalesce((p_payload->>'maintenance')::boolean,true),coalesce((p_payload->>'dispatch')::boolean,true),coalesce((p_payload->>'reports')::boolean,true))
        on conflict(profile_id) do update set
          maintenance=case when p_payload ? 'maintenance' then excluded.maintenance else public.notification_preferences.maintenance end,
          dispatch=case when p_payload ? 'dispatch' then excluded.dispatch else public.notification_preferences.dispatch end,
          reports=case when p_payload ? 'reports' then excluded.reports else public.notification_preferences.reports end;
      end if;
  $branch$||substring(definition from next_pos);
  execute definition;
end $$;

notify pgrst, 'reload schema';
commit;
