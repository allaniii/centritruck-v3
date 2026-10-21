import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRouteLocations, validRoutePoint } from '../src/js/components/route-locations.js';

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
