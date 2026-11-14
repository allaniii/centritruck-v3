-- Read-only checks. Run as project owner after installation and every schema update.
-- All application tables below must have RLS enabled.
select n.nspname as schema_name,c.relname as table_name,c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','private') and c.relkind='r'
order by 1,2;

-- All application views must contain security_invoker=true.
select c.relname,c.reloptions from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='v';

-- Expect zero rows: anon must not execute any CentriTruck RPC.
select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('command','truck_eligibility','dashboard_summary','report_summary','attendance_summary','route_allow','check_driver_deletion','attendance_in_period','export_snapshot')
and has_function_privilege('anon',p.oid,'execute');

-- Expect zero rows: browser role cannot write application tables directly.
select table_name,privilege_type from information_schema.role_table_grants
where grantee in ('authenticated','anon') and table_schema='public' and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE');

select bucket_id,name,public,file_size_limit from
(select id as bucket_id,name,public,file_size_limit from storage.buckets) b where bucket_id='maintenance-images';
select tablename from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' order by tablename;
