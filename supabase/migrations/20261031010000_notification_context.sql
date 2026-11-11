begin;

alter table public.notifications
  add column body text not null default '' check(length(body)<=600),
  add column background_context text not null default '' check(length(background_context)<=600),
  add column tidbit text not null default '' check(length(tidbit)<=100),
  add column type text not null default 'info' check(type in ('info','warning','success'));

-- Capture facts in the operational transaction, rather than querying a linked
-- record once per inbox item or rewriting old events when the record changes.
create or replace function private.notify(p_recipient uuid,p_title text,p_kind text,p_record uuid)
returns void language plpgsql set search_path='' as $$
declare event_body text := ''; context text := ''; highlight text := ''; tone text := 'info';
begin
  if p_kind='dispatch' then
    select d.pickup || ' → ' || d.destination,
      format('%s · %s / %s · Scheduled %s (Asia/Manila).',
        p.full_name,t.code,t.plate,to_char(d.starts_at at time zone 'Asia/Manila','Mon DD, YYYY HH24:MI')),
      d.code || ' · ' || case when d.status='On the Way' then 'On Route' else d.status end,
      case when d.status='Delivered' then 'success' when d.status in ('Cancelled','Not Yet Delivered') then 'warning' else 'info' end
    into event_body,context,highlight,tone
    from public.dispatches d join public.trucks t on t.id=d.truck_id
    join public.profiles p on p.id=d.driver_id where d.id=p_record;
  elsif p_kind='reports' then
    select r.category || ': ' || case when r.status in ('Reviewed','Resolved') then r.action_taken else r.description end,
      format('Reported by %s for %s / %s. %s',p.full_name,t.code,t.plate,
        case when r.status='Resolved' then 'The reported issue has been resolved.'
          when r.status='Reviewed' then 'The report has been reviewed by an administrator.'
          else 'A driver reported an issue requiring maintenance review.' end),
      r.code || ' · ' || r.priority || ' priority',
      case when r.status='Resolved' then 'success' when r.priority in ('High','Urgent') then 'warning' else 'info' end
    into event_body,context,highlight,tone
    from public.maintenance_reports r join public.trucks t on t.id=r.truck_id
    join public.profiles p on p.id=r.driver_id where r.id=p_record;
  elsif p_kind='maintenance' then
    select s.service_type || ' · ' || s.status,
      format('%s / %s · %s Scheduled %s (Asia/Manila).',t.code,t.plate,
        case when r.id is not null then 'Linked to report ' || r.code || '. ' else '' end,
        to_char(s.starts_at at time zone 'Asia/Manila','Mon DD, YYYY HH24:MI')),
      s.code || ' · ' || s.priority || ' priority',
      case when s.status='Completed' then 'success'
        when s.status='Cancelled' or s.priority in ('High','Urgent') then 'warning' else 'info' end
    into event_body,context,highlight,tone
    from public.maintenance_schedules s join public.trucks t on t.id=s.truck_id
    left join public.maintenance_reports r on r.id=s.report_id where s.id=p_record;
  end if;
  insert into public.notifications(recipient_id,title,kind,record_id,body,background_context,tidbit,type)
  select p.id,p_title,p_kind,p_record,left(coalesce(event_body,''),600),left(coalesce(context,''),600),
    left(coalesce(highlight,''),100),coalesce(tone,'info')
  from public.profiles p left join public.notification_preferences n on n.profile_id=p.id
  where p.active and ((p_recipient is null and p.role='admin') or p.id=p_recipient)
    and case p_kind when 'maintenance' then coalesce(n.maintenance,true) when 'dispatch' then coalesce(n.dispatch,true)
      when 'reports' then coalesce(n.reports,true) else true end;
end $$;

-- Match the unread-count query without scanning a recipient's full read history.
create index notifications_recipient_unread on public.notifications(recipient_id) where read_at is null;

commit;
