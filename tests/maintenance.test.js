import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { maintenanceSummary } from '../src/js/services/maintenance.js';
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
  assert.equal(dialog.querySelectorAll('input[type="datetime-local"]').length, 0);
  assert.equal(dialog.querySelector('[name="scheduled_date"]').type, 'date');
  for (const action of actions) {
    assert.equal(action.closest('.dialog-body'), null);
    assert.equal(action.getAttribute('form'), 'service-dialog-form');
    assert.equal(action.type, 'submit');
  }
  const disabled = () => actions.map(action => action.disabled);
  configureServiceActions(dialog);
  assert.deepEqual(disabled(), [true, false, true, true]);
  configureServiceActions(dialog, { id: 'existing', status: 'Scheduled' });
  assert.deepEqual(disabled(), [true, false, false, false]);
  configureServiceActions(dialog, { id: 'existing', status: 'In Progress' });
  assert.deepEqual(disabled(), [true, true, false, false]);
  for (const status of ['Completed', 'Cancelled']) {
    configureServiceActions(dialog, { id: 'existing', status });
    assert.deepEqual(disabled(), [true, true, true, true]);
    assert.equal(dialog.querySelector('#save-service').disabled, true);
    assert.equal(dialog.querySelector('[name="scheduled_date"]').disabled, true);
  }
  configureServiceActions(dialog);
  assert.equal(dialog.querySelector('#save-service').disabled, false);
  assert.equal(dialog.querySelector('[name="scheduled_date"]').disabled, false);
});

test('maintenance totals follow pending, scheduled, cancelled and completed repairs', async () => {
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
  async function expect(scheduled, open, urgent) {
    assert.deepEqual(await maintenanceSummary(client), {
      scheduled_services: scheduled, open_repairs: open, urgent_maintenance: urgent,
    });
  }
  await expect(0, 1, 1);
  rows.maintenance_reports[0].status = 'Scheduled';
  rows.maintenance_schedules.push({ status: 'Scheduled', priority: 'Urgent' });
  await expect(1, 1, 1); // Linked report and service count once.
  rows.maintenance_schedules[0].status = 'In Progress';
  await expect(0, 1, 1);
  rows.maintenance_schedules[0].status = 'Cancelled';
  rows.maintenance_reports[0].status = 'Reviewed';
  await expect(0, 1, 1);
  rows.maintenance_schedules[0].status = 'Completed';
  rows.maintenance_reports[0].status = 'Resolved';
  await expect(0, 0, 0);
  // Standalone services count even with no driver report.
  rows.maintenance_schedules.push({ status: 'Scheduled', priority: 'Urgent' });
  await expect(1, 1, 1);
  rows.maintenance_reports.push(...Array.from({ length: 30 }, () => ({
    status: 'Open', priority: 'Low',
  })));
  await expect(1, 31, 1); // Totals exceed a table page and ignore its filters.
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
