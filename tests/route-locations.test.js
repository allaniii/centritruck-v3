import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { parseHTML } from 'linkedom';
import { resolveRouteLocations, validRoutePoint } from '../src/js/components/route-locations.js';
import { dispatchLocation } from '../src/js/components/dispatch-location.js';

const dispatch = { pickup: 'Manila', destination: 'Makati', pickup_lng: 120.9842, pickup_lat: 14.5995, destination_lng: 121.0244, destination_lat: 14.5547 };
const match = (coordinates, label) => ({ geometry: { coordinates }, properties: { label } });

test('Saved route coordinates are used without location searches', async () => {
  const result = await resolveRouteLocations(dispatch, () => { throw Error('Unexpected lookup'); });
  assert.deepEqual(result.coordinates, [[120.9842, 14.5995], [121.0244, 14.5547]]);
  assert.equal(result.estimated, false);
});

test('Existing dispatches with names only can resolve both route endpoints', async () => {
  const searched = [];
  const result = await resolveRouteLocations({ pickup: 'Manila', destination: 'Makati' }, async (text) => {
    searched.push(text);
    return [match(text === 'Manila' ? [120.9842, 14.5995] : [121.0244, 14.5547], text + ', Philippines')];
  });
  assert.deepEqual(searched, ['Manila', 'Makati']);
  assert.deepEqual(result.coordinates, [[120.9842, 14.5995], [121.0244, 14.5547]]);
  assert.equal(result.estimated, true);
  assert.deepEqual(result.labels, ['Manila, Philippines', 'Makati, Philippines']);
});

test('Route lookup preserves exact endpoints and rejects unmatched foreign locations', async () => {
  const searched = [];
  const result = await resolveRouteLocations({ ...dispatch, destination_lat: null }, async (text) => {
    searched.push(text);
    return [match([121.0244, 14.5547], 'Makati')];
  });
  assert.deepEqual(searched, ['Makati']);
  assert.deepEqual(result.coordinates[0], [120.9842, 14.5995]);
  await assert.rejects(resolveRouteLocations({ pickup: 'Nowhere', destination: 'Unknown' }, async () => [match([-74, 40], 'Outside PH')]), /Could not locate/);
  await assert.rejects(resolveRouteLocations({ pickup: '', destination: '' }, async () => []), /Enter a pickup/);
  assert.equal(validRoutePoint(['', 14]), false);
  assert.equal(validRoutePoint([120, null]), false);
  assert.equal(validRoutePoint([120, 14]), true);
});

test('Dispatch location suggestions ignore stale responses, set the matching coordinates and allow manual entry', async () => {
  const { document, window } = parseHTML(readFileSync('admin/dispatch.html', 'utf8'));
  globalThis.document = document;
  const form = document.querySelector('#dispatch-dialog-form');
  form.elements = Object.fromEntries([...form.querySelectorAll('input[name]')].map(input => [input.name, input]));
  const { pickup, pickup_lng, pickup_lat, destination, destination_lng, destination_lat } = form.elements;
  const requests = new Map();
  const lookup = query => new Promise((resolve, reject) => requests.set(query, { resolve, reject }));
  const recent = () => [{ label: 'Ayala Avenue', coordinates: [121.025, 14.555] }];
  dispatchLocation(form, 'pickup', { lookup, recent, delay: 0 });
  dispatchLocation(form, 'destination', { lookup, recent: () => [], delay: 0 });

  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const type = (input, text) => {
    input.value = text;
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  const press = (input, key) => {
    const event = new window.Event('keydown', { cancelable: true });
    event.key = key;
    input.dispatchEvent(event);
    return event;
  };
  const pickupList = document.querySelector('#pickup-suggestions');
  const destinationList = document.querySelector('#destination-suggestions');

  type(pickup, 'a');
  assert.equal(pickupList.textContent, 'Ayala Avenue');
  await tick();
  assert.equal(requests.size, 0);
  type(pickup, 'aya');
  await tick();
  type(pickup, 'ayala');
  await tick();
  requests.get('aya').resolve([match([121.3, 14.4], 'Stale result')]);
  requests.get('ayala').resolve([
    { geometry: { coordinates: [121.027, 14.55] }, properties: { name: 'One Ayala', label: 'One Ayala, Makati' } },
    match([-74, 40], 'Outside the Philippines'),
  ]);
  await tick();
  assert.deepEqual([...pickupList.children].map(option => option.textContent), ['One AyalaMakati', 'Ayala Avenue']);
  assert.equal(destinationList.hidden, true);
  press(pickup, 'ArrowDown');
  assert.equal(pickup.getAttribute('aria-activedescendant'), pickupList.firstElementChild.id);
  assert.equal(press(pickup, 'Enter').defaultPrevented, true);
  assert.equal(pickup.value, 'One Ayala, Makati');
  assert.deepEqual([pickup_lng.value, pickup_lat.value], ['121.027', '14.55']);

  type(destination, 'taguig');
  await tick();
  requests.get('taguig').resolve([match([121.05, 14.54], 'Taguig, Philippines')]);
  await tick();
  destinationList.firstElementChild.click();
  assert.equal(destination.value, 'Taguig, Philippines');
  assert.deepEqual([destination_lng.value, destination_lat.value], ['121.05', '14.54']);
  assert.equal(pickup.value, 'One Ayala, Makati');

  type(pickup, 'Manual pickup address');
  assert.deepEqual([pickup_lng.value, pickup_lat.value], ['', '']);
  await tick();
  requests.get('Manual pickup address').reject(new Error('Offline'));
  await tick();
  assert.match(pickup.parentElement.querySelector('[role="status"]').textContent, /enter the location manually/);
  press(pickup, 'Escape');
  assert.equal(pickup.value, 'Manual pickup address');
  assert.equal(pickup.parentElement.querySelector('.dispatch-place-popup').hidden, true);
});

test('Route proxy sends autocomplete to the Philippine geocoder and respects the existing limit', async t => {
  const savedFetch = globalThis.fetch;
  let serve;
  let allowed = true;
  const urls = [];
  globalThis.Deno = { serve: handler => { serve = handler; }, env: { get: () => 'test-only' } };
  globalThis.fetch = async url => {
    urls.push(url);
    return Response.json({ features: [] });
  };
  globalThis.routeProxyTest = {
    authenticate: async () => ({ client: { rpc: async name => {
      assert.equal(name, 'route_allow');
      return { data: allowed };
    } } }),
  };
  t.after(() => {
    globalThis.fetch = savedFetch;
    delete globalThis.Deno;
    delete globalThis.routeProxyTest;
  });
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      return result.url.endsWith('/_shared/http.ts') ? { ...result, url: result.url + '?route-test' } : result;
    },
    load(url, context, nextLoad) {
      if (!url.endsWith('/_shared/http.ts?route-test')) return nextLoad(url, context);
      return { format: 'module', shortCircuit: true, source: `
        export const { authenticate } = globalThis.routeProxyTest;
        export const body = req => req.json();
        export const handler = run => run;
        export class HttpError extends Error {
          constructor(status, message) { super(message); this.status = status; }
        }
      ` };
    },
  });
  try {
    await import('../supabase/functions/route-proxy/index.ts');
  } finally {
    hooks.deregister();
  }
  const request = text => new Request('https://example.test/route-proxy', {
    method: 'POST', body: JSON.stringify({ operation: 'autocomplete', text }),
  });
  await assert.rejects(() => serve(request('a')), /3–160/);
  assert.deepEqual(await serve(request('aya')), { features: [] });
  assert.equal(urls[0].origin + urls[0].pathname, 'https://api.openrouteservice.org/geocode/autocomplete');
  assert.equal(urls[0].searchParams.get('boundary.country'), 'PH');
  assert.equal(urls[0].searchParams.get('text'), 'aya');
  allowed = false;
  await assert.rejects(() => serve(request('ayala')), /Routing limit reached/);
  assert.equal(urls.length, 1);
});
