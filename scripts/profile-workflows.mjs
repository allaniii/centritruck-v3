import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
const db = new PGlite();
await db.exec(readFileSync('tests/database.mjs', 'utf8').match(/await db\.exec\(`([\s\S]*?)`\);/)[1]);
for (const name of readdirSync('supabase/migrations').filter(name => name.endsWith('.sql')).sort()) await db.exec(readFileSync(`supabase/migrations/${name}`, 'utf8'));
const admin = crypto.randomUUID();
await db.query("insert into auth.users(id,email,raw_user_meta_data) values($1,'profile@example.test','{\"full_name\":\"Profile fixture\"}')", [admin]);
await db.query("update public.profiles set role='admin' where id=$1", [admin]);
await db.exec("insert into public.trucks(plate,type) select 'PROFILE '||n,'Truck' from generate_series(1,2000)n");
await db.query("select set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claims',$2,false)", [admin, JSON.stringify({ aal: 'aal2' })]); await db.exec('set role authenticated');
const samples = {};
for (const [name, sql] of [
  ['fleet_first_page', "select id,code,plate,status from public.truck_overview order by code,id limit 20"],
  ['exceptions_first_page', 'select * from public.operational_attention order by priority,id limit 10'],
  ['fleet_snapshot_2000', "select public.export_snapshot('truck_overview','{\"order\":\"code\"}')"],
]) {
  const times = [];
  for (let i = 0; i < 5; i++) { const start = performance.now(); await db.query(sql); times.push(performance.now() - start); }
  times.sort((a, b) => a - b); samples[name] = { median_ms: Math.round(times[2] * 10) / 10, max_ms: Math.round(times[4] * 10) / 10 };
}
await db.close();
console.log(JSON.stringify({ environment: 'local PGlite, synthetic 2000-truck fleet, five samples; not hosted latency or lock contention', samples }, null, 2));
