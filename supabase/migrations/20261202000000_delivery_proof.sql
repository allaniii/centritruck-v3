begin;
set local search_path=pg_catalog;

alter table public.dispatches add column proof_image_path text;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('delivery-proofs','delivery-proofs',false,5242880,array['image/jpeg','image/png','image/webp']);

create policy delivery_proof_insert on storage.objects for insert to authenticated
with check (
  bucket_id='delivery-proofs' and private.actor_role()='driver'
  and exists (
    select 1 from public.dispatches d
    where d.driver_id=(select auth.uid()) and d.status in ('On the Way','Not Yet Delivered')
      and name ~ ('^'||d.driver_id::text||'/'||d.id::text||'/[0-9a-f-]{36}\.(jpg|png|webp)$')
  )
);
create policy delivery_proof_read on storage.objects for select to authenticated
using (
  bucket_id='delivery-proofs' and (
    (private.actor_role()='driver' and split_part(name,'/',1)=(select auth.uid())::text)
    or (private.is_admin() and exists (
      select 1 from public.dispatches d
      where d.id::text=split_part(name,'/',2) and d.proof_image_path=name
    ))
  )
);
-- Evidence is immutable through the application. No authenticated update or delete policy.

do $migration$
declare definition text;
  completion text := '    update public.dispatches set status=v_status,updated_at=now(),departed_at=';
begin
  definition:=pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure);
  if position(completion in definition)=0 then
    raise exception 'Delivery completion update not found';
  end if;
  definition:=replace(definition,completion,$proof$
    if v_status='Delivered' and actor_role='driver' and (
      not coalesce((p_payload->>'proof_image_path') ~ ('^'||actor::text||'/'||rid::text||'/[0-9a-f-]{36}\.(jpg|png|webp)$'),false)
      or not exists(select 1 from storage.objects where bucket_id='delivery-proofs' and name=p_payload->>'proof_image_path')
    ) then raise exception 'Upload a proof-of-delivery photo for this trip first'; end if;
    update public.dispatches set status=v_status,updated_at=now(),
      proof_image_path=case when v_status='Delivered' and actor_role='driver' then p_payload->>'proof_image_path' else proof_image_path end,
      departed_at=$proof$);
  execute definition;

  -- Append the proof path without changing the existing view columns or grants.
  definition:=pg_get_viewdef('public.dispatch_overview'::regclass,true);
  if position('FROM public.dispatches d' in definition)=0 then
    raise exception 'Dispatch overview source not found';
  end if;
  execute 'create or replace view public.dispatch_overview with(security_invoker=true) as ' ||
    replace(definition,'FROM public.dispatches d',', d.proof_image_path FROM public.dispatches d');
end $migration$;

notify pgrst,'reload schema';
commit;
