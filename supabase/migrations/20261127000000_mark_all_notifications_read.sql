begin;

do $$
declare
  definition text := pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  driver_actions constant text := $old$p_action not in ('attendance','delivery','report','notification','profile'$old$;
  single_read constant text := $old$when 'notification' then update public.notifications set read_at=now() where id=rid and recipient_id=actor;$old$;
begin
  if strpos(definition, driver_actions) = 0 or strpos(definition, single_read) = 0 then
    raise exception 'Notification command checks were not found';
  end if;

  definition := replace(definition, driver_actions,
    $new$p_action not in ('attendance','delivery','report','notification','notification_read_all','profile'$new$);
  execute replace(definition, single_read, single_read || $bulk$
  when 'notification_read_all' then
    update public.notifications set read_at=now()
    where recipient_id=actor and read_at is null;$bulk$);
end $$;

commit;
