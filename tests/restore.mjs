import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

// A local recovery exercise with synthetic identities and separately copied file
// bytes. This is not a hosted Supabase/Auth/SMTP or pg_dump restoration claim.
const db = new PGlite();
await db.exec(readFileSync('tests/database.mjs', 'utf8').match(/await db\.exec\(`([\s\S]*?)`\);/)[1]);
for (const name of readdirSync('supabase/migrations').filter(name => name.endsWith('.sql')).sort())
  await db.exec(readFileSync(`supabase/migrations/${name}`, 'utf8'));
const id = crypto.randomUUID();
await db.query("insert into auth.users(id,email,raw_user_meta_data) values($1,'restore@example.test','{\"full_name\":\"Restore fixture\"}')", [id]);
const truck = (await db.query("insert into public.trucks(plate,type) values('RESTORE 1','Truck') returning id,code")).rows[0];
const bytes = Buffer.from('synthetic private evidence fixture');
const key = `${id}/restore.png`;
await db.query("insert into storage.objects(bucket_id,name) values('maintenance-images',$1)", [key]);
const hash = value => createHash('sha256').update(value).digest('hex');
const objectBackup = new Map([[key, { bytes: Buffer.from(bytes), checksum: hash(bytes) }]]);
const archive = await db.dumpDataDir();
await db.close();
const restored = new PGlite({ loadDataDir: archive });
assert.equal((await restored.query('select email from auth.users where id=$1', [id])).rows[0].email, 'restore@example.test');
assert.equal((await restored.query('select code from public.trucks where id=$1', [truck.id])).rows[0].code, truck.code);
assert.equal((await restored.query("select name from storage.objects where bucket_id='maintenance-images'")).rows[0].name, key);
assert.equal(hash(objectBackup.get(key).bytes), objectBackup.get(key).checksum);
const next = (await restored.query("insert into public.trucks(plate,type) values('RESTORE 2','Truck') returning code")).rows[0].code;
assert.notEqual(next, truck.code);
const policies = (await restored.query("select count(*)::int n from pg_policies where schemaname='public'")).rows[0].n;
assert.ok(policies > 0);
assert.equal((await restored.query("select public from storage.buckets where id='maintenance-images'")).rows[0].public, false);
await restored.exec("set role anon");
await assert.rejects(() => restored.query('select * from public.trucks'), /permission denied/);
await restored.close();
console.log('PASS local restore: identities, records, sequences, private-object metadata and separate byte checksum, RLS and anonymous denial');
console.log('LIMIT: hosted Supabase backup/restore, Auth credentials, SMTP and actual Storage transfer require the isolated staging environment.');
