begin;

do $$
declare
  definition text := pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  old_value constant text := $value$coalesce(p_payload->>'engine_number','')$value$;
begin
  if strpos(definition, old_value) = 0 then
    raise exception 'Truck engine number assignment was not found in private.command';
  end if;

  -- Edits load and lock the existing truck before constructing the new values.
  execute replace(definition, old_value, $value$case
        when p_payload ? 'engine_number' then coalesce(p_payload->>'engine_number','')
        else coalesce(truck.engine_number,'')
      end$value$);
end $$;

commit;
