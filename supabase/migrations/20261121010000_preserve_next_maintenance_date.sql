begin;

do $$
declare
  definition text := pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  previous constant text := $old$next_maintenance=nullif(p_payload->>'next_maintenance','')::date$old$;
begin
  if strpos(definition, previous)=0 then
    raise exception 'The service completion date update was not found';
  end if;

  execute replace(definition, previous,
    $new$next_maintenance=coalesce(nullif(p_payload->>'next_maintenance','')::date,next_maintenance)$new$);
end $$;

commit;
