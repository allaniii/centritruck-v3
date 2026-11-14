begin;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check(kind in ('dispatch','attendance','maintenance','reports','cancellation'));

create or replace function private.notify_cancellation(p_id uuid) returns void
language plpgsql set search_path='' as $$
declare r public.cancellation_requests;
begin
  select * into strict r from public.cancellation_requests where id=p_id;
  insert into public.notifications(recipient_id,title,kind,record_id,body,background_context,tidbit,type)
  select p.id,r.dispatch_code||' · Cancellation request '||lower(r.status),'cancellation',r.id,
    left(case r.status
      when 'Approved' then 'The administrator approved '||case when p.id=r.driver_id then 'your' else 'the driver''s' end||' cancellation request. This delivery is cancelled.'
      when 'Declined' then 'The administrator declined '||case when p.id=r.driver_id then 'your' else 'the driver''s' end||' cancellation request. Review the admin note before continuing.'
      when 'Pending' then r.driver_name||' requested cancellation. Awaiting administrator review; the delivery is not cancelled yet.'
      when 'Withdrawn' then 'The driver withdrew this cancellation request. This did not cancel the delivery.'
      else 'This cancellation request closed because the delivery or its assignment changed.' end
      ||' Reason: '||r.reason||' — '||r.explanation,600),
    left(case when r.decision_note<>'' then 'Admin / outcome note: '||r.decision_note else 'Route: '||r.pickup||' → '||r.destination end,600),
    left(r.dispatch_code||' · '||r.truck_code||' / '||r.plate,100),
    case when r.status='Approved' then 'success' when r.status in ('Pending','Declined') then 'warning' else 'info' end
  from public.profiles p left join public.notification_preferences n on n.profile_id=p.id
  where p.active and (p.role='admin' or p.id=r.driver_id) and coalesce(n.dispatch,true);
end $$;

-- Approval already produces the detailed request notification in the same transaction.
-- Keep generic notifications for cancellations performed without a request.
do $$
declare definition text;
begin
  definition:=pg_get_functiondef('private.notify(uuid,text,text,uuid)'::regprocedure);
  if position('if p_kind=''dispatch'' then' in definition)=0 then raise exception 'Unexpected notify definition'; end if;
  definition:=replace(definition,'if p_kind=''dispatch'' then',$guard$
    if p_kind='dispatch' and p_title='Delivery update: Cancelled' and exists(
      select 1 from public.cancellation_requests where dispatch_id=p_record and status='Approved' and decided_at=now()
    ) then return; end if;
    if p_kind='dispatch' then
  $guard$);
  execute definition;
end $$;

-- Repair existing decision links only when the original event matches exactly.
-- Preserve their timestamps and read state; do not send replacement notifications.
update public.notifications n set kind='cancellation',record_id=r.id,
  title=r.dispatch_code||' · Cancellation request '||lower(r.status),
  body=left('The administrator '||lower(r.status)||' the cancellation request.'||
    case when r.status='Approved' then ' This delivery is cancelled.' else '' end||' Reason: '||r.reason||' — '||r.explanation,600),
  background_context=left('Admin note: '||r.decision_note,600),
  tidbit=left(r.dispatch_code||' · '||r.truck_code||' / '||r.plate,100),
  type=case when r.status='Approved' then 'success' else 'warning' end
from public.cancellation_requests r
where n.kind='dispatch' and n.record_id=r.dispatch_id and r.status in ('Approved','Declined')
  and (n.title='Cancellation request: '||r.status or (r.status='Approved' and n.title='Delivery update: Cancelled'))
  and n.created_at=r.decided_at;

notify pgrst, 'reload schema';
commit;
