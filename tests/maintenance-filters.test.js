import test from 'node:test';
import assert from 'node:assert/strict';
import { maintenanceQuery, matchingMaintenanceTrucks, maintenanceAlertRecords, fleetAttentionTrucks, filterFleetAttention } from '../src/js/utils/maintenance-filters.js';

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

test('Alerts include exceptions and exclude routine bookings and their linked reports', () => {
  const trucks = [
    { id: 'due', maintenance_status: 'Due Soon', next_maintenance: '2026-11-20' },
    { id: 'report', next_maintenance: '2026-11-25' },
    { id: 'service' },
    { id: 'booked' },
    { id: 'working', status: 'Under Maintenance' },
    { id: 'missed', status: 'Under Maintenance' },
    { id: 'blocked', base_status: 'Out of Service' },
    { id: 'ready' },
  ];
  const reports = [
    { id: 'open', truck_id: 'report', category: 'Engine', status: 'Reviewed', priority: 'Urgent' },
    { id: 'linked', truck_id: 'booked', category: 'Brakes', status: 'Scheduled', priority: 'High' },
    { id: 'stale', truck_id: 'working', status: 'Open' },
  ];
  const services = [
    { truck_id: 'service', priority: 'Urgent', status: 'Scheduled', ends_at: '2026-11-19T16:00:00Z' },
    { truck_id: 'booked', report_id: 'linked', priority: 'High', status: 'Scheduled', ends_at: '2026-11-19T16:00:00Z' },
    { truck_id: 'working', report_id: 'stale', priority: 'High', status: 'In Progress' },
    { truck_id: 'missed', priority: 'High', status: 'Scheduled', ends_at: '2026-11-17T16:00:00Z' },
  ];
  const alertRecords = maintenanceAlertRecords(reports, services, Date.parse('2026-11-18T03:00:00Z'));
  const inputs = [trucks, alertRecords.reports, alertRecords.services];
  assert.deepEqual(fleetAttentionTrucks(...inputs).map(row => row.id), ['due', 'report', 'service', 'missed', 'blocked']);
  assert.deepEqual(filterFleetAttention({ scope: 'urgent' }, ...inputs).map(row => row.id), ['report', 'service']);
  assert.deepEqual(filterFleetAttention({ search: 'Engine' }, ...inputs).map(row => row.id), ['report']);
  assert.deepEqual(filterFleetAttention({ from: '2026-11-20', to: '2026-11-20' }, ...inputs).map(row => row.id), ['due']);
  assert.deepEqual(filterFleetAttention({ truck_id: 'blocked' }, ...inputs).map(row => row.id), ['blocked']);
  assert.throws(() => filterFleetAttention({ from: '2026-11-21', to: '2026-11-20' }, ...inputs), /From date/);
});
