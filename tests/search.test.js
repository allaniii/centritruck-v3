import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { searchAny } from '../src/js/utils/search.js';

test('Multi-field search reaches the server before pagination and preserves other filters', async () => {
  let request;
  const client = createClient('https://example.supabase.co', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url) => {
      request = new URL(url);
      return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '*/0' } });
    } },
  });
  const { error } = await client.from('truck_overview').select('*', { count: 'exact' })
    .is('archived_at', null).eq('maintenance_status', 'Due Soon')
    .or(searchAny(['code', 'plate', 'type', 'make', 'driver_name'], 'Charly'))
    .range(20, 39);
  assert.equal(error, null);
  assert.equal(request.searchParams.get('or'), '(code.ilike."%Charly%",plate.ilike."%Charly%",type.ilike."%Charly%",make.ilike."%Charly%",driver_name.ilike."%Charly%")');
  assert.equal(request.searchParams.get('archived_at'), 'is.null');
  assert.equal(request.searchParams.get('maintenance_status'), 'eq.Due Soon');
  assert.equal(request.searchParams.get('offset'), '20');
  assert.equal(request.searchParams.get('limit'), '20');
});

test('Search quotes punctuation and escapes wildcard input as literal text', () => {
  assert.equal(searchAny(['plate'], '  '), '');
  assert.equal(searchAny(['make'], ' ACME, Inc. (PH) '), 'make.ilike."%ACME, Inc. (PH)%"');
  assert.equal(searchAny(['plate'], '50%_'), 'plate.ilike."%50\\\\%\\\\_%"');
  assert.equal(searchAny(['notes'], 'a"b'), 'notes.ilike."%a\\"b%"');
  assert.throws(() => searchAny(['plate),id'], 'x'), /Invalid search column/);
});
