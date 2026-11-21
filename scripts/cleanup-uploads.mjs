/** Review unlinked uploads older than 7 days. Uses an ADMIN USER JWT so Storage RLS
 * still blocks deletion of linked objects, including a report linked during the scan.
 * Dry-run unless --delete is supplied. No secret/service-role key is accepted. */
import { createClient } from '@supabase/supabase-js';
import { createInterface } from 'node:readline/promises';
import { adminMfaState, authenticatorFactors, verifyAuthenticator } from '../src/js/auth/mfa.js';
if (process.argv.includes('--delete') && process.env.CT_STORAGE_MAINTENANCE_WINDOW !== 'yes')
  throw new Error('Pause report submissions and review the dry run first. Set CT_STORAGE_MAINTENANCE_WINDOW=yes only for that controlled cleanup window.');
const { CT_ADMIN_EMAIL, CT_ADMIN_PASSWORD, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } =
  process.env;
if (!CT_ADMIN_EMAIL || !CT_ADMIN_PASSWORD || !VITE_SUPABASE_URL || !VITE_SUPABASE_PUBLISHABLE_KEY)
  throw new Error(
    'Set project URL, publishable key, CT_ADMIN_EMAIL and CT_ADMIN_PASSWORD in this process environment.',
  );
const client = createClient(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
try {
  const { data, error } = await client.auth.signInWithPassword({
    email: CT_ADMIN_EMAIL,
    password: CT_ADMIN_PASSWORD,
  });
  if (error) throw error;
  const profile = await client
    .from('profiles')
    .select('role,active')
    .eq('id', data.user.id)
    .single();
  if (profile.error || profile.data?.role !== 'admin' || !profile.data.active)
    throw new Error('Active administrator required.');
  const state = await adminMfaState(client);
  if (state === 'recovery') throw new Error('Contact the CentriTruck account owner to recover your MFA access.');
  if (state === 'verify') {
    const { totp } = await authenticatorFactors(client);
    if (!totp.length) throw new Error('No authenticator code is available. Contact your CentriTruck account owner.');
    if (!process.stdin.isTTY) throw new Error('Run this utility in a terminal to enter your authenticator code.');
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    try {
      let factor = totp[0];
      if (totp.length > 1) {
        totp.forEach((item, index) => console.log(`${index + 1}. ${item.friendly_name || `Authenticator ${index + 1}`}`));
        factor = totp[Number(await prompt.question('Choose an authenticator number. ')) - 1];
        if (!factor) throw new Error('Choose a valid authenticator number.');
      }
      await verifyAuthenticator(factor.id, await prompt.question('Enter your six-digit authenticator code. '), client);
    } finally {
      prompt.close();
    }
  }
  const linked = new Set();
  for (let offset = 0; ; offset += 1000) {
    const result = await client
      .from('maintenance_reports')
      .select('image_path')
      .not('image_path', 'is', null)
      .order('id')
      .range(offset, offset + 999);
    if (result.error) throw result.error;
    result.data.forEach((r) => linked.add(r.image_path));
    if (result.data.length < 1000) break;
  }
  const storage = client.storage.from('maintenance-images');
  const cutoff = Date.now() - 7 * 86400000;
  const candidates = [];
  async function entries(prefix) {
    const rows = [];
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await storage.list(prefix, {
        limit: 100,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      });
      if (error) throw error;
      rows.push(...data);
      if (data.length < 100) break;
    }
    return rows;
  }
  for (const folder of await entries('')) {
    if (folder.id || !/^[0-9a-f-]{36}$/i.test(folder.name)) continue;
    for (const file of await entries(folder.name)) {
      const path = `${folder.name}/${file.name}`;
      if (file.id && new Date(file.created_at).getTime() < cutoff && !linked.has(path))
        candidates.push(path);
    }
  }
  console.log(`${candidates.length} unlinked uploads older than seven days.`);
  for (const path of candidates) console.log(path);
  if (process.argv.includes('--delete')) {
    for (const path of candidates) {
      const { error } = await storage.remove([path]);
      if (error) throw error;
    }
    console.log('Cleanup requests completed. Linked objects remain protected by Storage policies.');
  } else console.log('Dry run only. Review the paths before adding --delete.');
} finally {
  await client.auth.signOut();
}
