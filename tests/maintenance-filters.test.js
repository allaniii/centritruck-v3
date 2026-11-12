import test from 'node:test';
import assert from 'node:assert/strict';
import { maintenanceQuery, matchingMaintenanceTrucks } from '../src/js/utils/maintenance-filters.js';

test('shared maintenance range includes the full end day in Manila and maps each date correctly', () => {
  const values = { truck_id: 'truck', search: 'Engine', from: '2026-11-30', to: '2026-11-30' };
  const alerts = maintenanceQuery(values, 'alerts');
  assert.deepEqual(alerts.filters, [['eq', 'id', 'truck'], ['gte', 'next_maintenance', '2026-11-30'], ['lt', 'next_maintenance', '2026-12-01']]);
  for (const [resource, date] of [['reports', 'created_at'], ['services', 'starts_at']]) {
    const query = maintenanceQuery(values, resource);
    assert.deepEqual(query.filters, [['eq', 'truck_id', 'truck'], ['gte', date, '2026-11-30T00:00:00+08:00'], ['lt', date, '2026-11-30T16:00:00.000Z']]);
    assert.equal(query.search, 'Engine');
    assert.ok(query.searchColumns.includes('truck_code'));
    assert.ok(query.searchColumns.includes('plate'));
  }
  assert.throws(() => maintenanceQuery({ from: '2026-11-30', to: '2026-11-29' }, 'services'), /From date/);
  assert.deepEqual(maintenanceQuery({}, 'reports').filters, []);
});

test('fleet context follows matching maintenance records without filtering out affected trips', () => {
  const trucks = [{ id: 'a', code: 'TRK-A' }, { id: 'b', code: 'TRK-B' }, { id: 'c', code: 'TRK-C' }];
  const reports = [{ truck_id: 'a', category: 'Engine', created_at: '2026-11-11T16:00:00Z' }];
  const services = [{ truck_id: 'b', service_type: 'Engine', starts_at: '2026-11-12T15:59:00Z' }, { truck_id: 'c', service_type: 'Engine', starts_at: '2026-11-12T16:00:00Z' }];
  const values = { search: 'engine', from: '2026-11-12', to: '2026-11-12' };
  assert.deepEqual(matchingMaintenanceTrucks(values, trucks, reports, services).map(row => row.id), ['a', 'b']);
  assert.deepEqual(matchingMaintenanceTrucks({ ...values, truck_id: 'b' }, trucks, reports, services).map(row => row.id), ['b']);
  assert.equal(matchingMaintenanceTrucks({}, trucks, reports, services).length, 3);
});
