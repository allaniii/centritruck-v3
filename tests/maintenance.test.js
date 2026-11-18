import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { maintenanceSummary, reportProgress } from '../src/js/services/maintenance.js';
import { maintenanceInterval, configureServiceActions } from '../src/js/components/maintenance-service.js';
import { parseHTML } from 'linkedom';
import { readFileSync } from 'node:fs';

test('single maintenance date reserves a full Manila day, including month rollover', () => {
  assert.deepEqual(maintenanceInterval('2026-10-31'), {
    starts_at: '2026-10-30T16:00:00.000Z',
    ends_at: '2026-10-31T16:00:00.000Z',
  });
  const existing = { starts_at: '2026-10-30T23:00:00Z', ends_at: '2026-10-31T02:00:00Z' };
  assert.deepEqual(maintenanceInterval('2026-10-31', existing), existing);
  assert.deepEqual(maintenanceInterval('2026-11-01', existing), {
    starts_at: '2026-10-31T16:00:00.000Z',
    ends_at: '2026-11-01T16:00:00.000Z',
  });
});

test('external maintenance actions follow the service lifecycle and reset between records', () => {
  const { document } = parseHTML(readFileSync('admin/maintenance.html', 'utf8'));
  const dialog = document.querySelector('#service-dialog');
  const actions = [...dialog.querySelectorAll('[data-service-status]')];
  const nextMaintenance = dialog.querySelector('#next-maintenance-field');
  const nextDate = nextMaintenance.querySelector('input');
  assert.equal(dialog.querySelectorAll('input[type="datetime-local"]').length, 0);
  assert.equal(dialog.querySelector('[name="scheduled_date"]').type, 'date');
  for (const action of actions) {
    assert.equal(action.closest('.dialog-body'), null);
    assert.equal(action.getAttribute('form'), 'service-dialog-form');
    assert.equal(action.type, 'submit');
  }
  const disabled = () => actions.map(action => action.disabled);
  configureServiceActions(dialog);
  assert.deepEqual(disabled(), [false, true, true]);
  assert.equal(nextMaintenance.hidden, true);
  assert.equal(nextDate.disabled, true);
  assert.equal(dialog.querySelector('#save-service').textContent, 'Schedule service');
  configureServiceActions(dialog, { id: 'existing', status: 'Scheduled' });
  assert.deepEqual(disabled(), [false, true, false]);
  assert.equal(nextMaintenance.hidden, true);
  assert.equal(actions[1].hidden, true);
  assert.equal(actions[0].classList.contains('primary'), true);
  const future = { id: 'existing', status: 'Scheduled', starts_at: '2099-01-01T04:00:00Z' };
  configureServiceActions(dialog, future);
  assert.equal(actions[0].disabled, true);
  assert.match(dialog.querySelector('#service-action-help').textContent, /change the scheduled date/);
  configureServiceActions(dialog, future, '2099-01-01');
  assert.equal(actions[0].disabled, true);
  configureServiceActions(dialog, future, '2020-01-01');
  assert.equal(actions[0].disabled, false);
  assert.equal(actions[1].hidden, true);
  assert.match(dialog.querySelector('#service-action-help').textContent, /Start this service/);
  configureServiceActions(dialog, { id: 'existing', status: 'In Progress' });
  assert.deepEqual(disabled(), [true, false, false]);
  assert.equal(nextMaintenance.hidden, false);
  assert.equal(nextDate.disabled, false);
  assert.equal(nextDate.value, '');
  assert.equal(actions[0].hidden, true);
  assert.equal(actions[1].hidden, false);
  assert.equal(actions[1].classList.contains('primary'), true);
  for (const status of ['Completed', 'Cancelled']) {
    configureServiceActions(dialog, { id: 'existing', status });
    assert.deepEqual(disabled(), [true, true, true]);
    assert.equal(nextMaintenance.hidden, true);
    assert.equal(nextDate.disabled, true);
    assert.equal(dialog.querySelector('#save-service').disabled, true);
    assert.equal(dialog.querySelector('[name="scheduled_date"]').disabled, true);
  }
  configureServiceActions(dialog);
  assert.equal(dialog.querySelector('#save-service').disabled, false);
  assert.equal(dialog.querySelector('[name="scheduled_date"]').disabled, false);
});

test('driver reports show assessment, current service, reopening, and resolution', () => {
  const report = { status: 'Open' };
  const assessed = { ...report, priority_reviewed_at: '2026-11-18T02:00:00Z' };
  const cancelled = { status: 'Cancelled' };
  const scheduled = { status: 'Scheduled', starts_at: '2026-11-18T16:00:00Z' };
  assert.equal(reportProgress(report)[0], 'Awaiting review');
  assert.equal(reportProgress(assessed)[0], 'Awaiting scheduling');
  assert.equal(reportProgress({ ...assessed, services: [cancelled] })[0], 'Report reopened');
  assert.deepEqual(reportProgress({ status: 'Scheduled', services: [cancelled, scheduled] }),
    ['Scheduled', 'Scheduled for Nov 19, 2026']);
  assert.equal(reportProgress({
    status: 'Scheduled', services: [{ ...scheduled, status: 'In Progress' }, cancelled],
  })[0], 'In Progress');
  assert.deepEqual(reportProgress({
    status: 'Resolved', services: [{ status: 'Completed', completed_at: '2026-11-19T02:00:00Z' }],
  }), ['Resolved', 'Service completed Nov 19, 2026']);
  assert.deepEqual(reportProgress({ status: 'Scheduled', serviceLookupFailed: true }),
    ['Scheduled', 'Current service details are unavailable']);
});

test('maintenance totals follow scheduled, in-progress and urgent work', async () => {
  const rows = {
    maintenance_reports: [{ status: 'Open', priority: 'Urgent' }],
    maintenance_schedules: [],
  };
  const client = createClient('https://example.supabase.co', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, options) => {
      const url = new URL(input);
      assert.equal(options.method, 'HEAD');
      assert.match(options.headers.get('Prefer'), /count=exact/);
      const records = rows[url.pathname.split('/').at(-1)].filter(row =>
        [...url.searchParams].every(([key, filter]) => {
          if (key === 'select') return true;
          if (filter.startsWith('eq.')) return row[key] === filter.slice(3);
          if (filter.startsWith('in.')) return filter.slice(4, -1).split(',')
            .map(value => value.replaceAll('"', '')).includes(row[key]);
          throw new Error(`Unexpected filter: ${filter}`);
        }));
      return new Response(null, {
        status: 200, headers: { 'content-range': `*/${records.length}` },
      });
    } },
  });
  async function expect(scheduled, inProgress, urgent) {
    assert.deepEqual(await maintenanceSummary(client), {
      scheduled_services: scheduled, in_progress_services: inProgress, urgent_maintenance: urgent,
    });
  }
  await expect(0, 0, 1);
  rows.maintenance_reports[0].status = 'Scheduled';
  rows.maintenance_schedules.push({ status: 'Scheduled', priority: 'Urgent' });
  await expect(1, 0, 1); // Linked report and service count once.
  rows.maintenance_schedules[0].status = 'In Progress';
  await expect(0, 1, 1);
  rows.maintenance_schedules[0].status = 'Cancelled';
  rows.maintenance_reports[0].status = 'Reviewed';
  await expect(0, 0, 1);
  rows.maintenance_schedules[0].status = 'Completed';
  rows.maintenance_reports[0].status = 'Resolved';
  await expect(0, 0, 0);
  // Standalone services count even with no driver report.
  rows.maintenance_schedules.push({ status: 'Scheduled', priority: 'Urgent' });
  await expect(1, 0, 1);
  rows.maintenance_reports.push(...Array.from({ length: 30 }, () => ({
    status: 'Open', priority: 'Urgent',
  })));
  await expect(1, 0, 31); // Totals exceed a table page and ignore its filters.
});

test('maintenance count failures surface instead of displaying zero', async () => {
  const client = createClient('https://example.supabase.co', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async () => new Response(JSON.stringify({ message: 'Denied' }), {
      status: 403, headers: { 'content-type': 'application/json' },
    }) },
  });
  await assert.rejects(maintenanceSummary(client), { message: 'Denied' });
});
