begin;

do $$
declare
  definition text := pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  guard constant text := $guard$if svc.status='In Progress' and v_status='Scheduled' then raise exception 'Cannot return an ongoing service to Scheduled'; end if;$guard$;
begin
  if strpos(definition, guard) = 0 then
    raise exception 'Maintenance transition checks were not found in private.command';
  end if;

  -- The existing command holds a row lock on svc before checking transitions.
  execute replace(definition, guard, guard || $completion$
      if v_status='Completed' and svc.status<>'In Progress' then
        raise exception 'Start the service before marking it complete';
      end if;$completion$);
end $$;

commit;
