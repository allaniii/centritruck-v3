import { startPage } from '../../app.js';
import { $, details, badge, empty } from '../../components/ui.js';
import { renderTable } from '../../components/table.js';
import { driverState, renderTruck, renderCoding } from '../../services/driver.js';
import { list } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { date, dateTime } from '../../utils/format.js';
const context = await startPage();
if (context)
  await liveUpdates(
    ['trucks', 'driver_truck_assignments', 'dispatches', 'maintenance_schedules', 'coding_rules'],
    async () => {
      const state = await driverState();
      renderTruck($('#assigned-truck'), state.truck);
      await renderCoding(state.truck, context.company, state.delivery);
      if (!state.truck) {
        empty($('#vehicle-details'), 'No assigned truck');
        empty($('#maintenance-notices'));
        return;
      }
      const t = state.truck;
      details($('#vehicle-details'), [
        ['Make', t.make],
        ['Model', t.model],
        ['Truck ID', t.code],
        ['Plate Number', t.plate],
        ['Status', badge(t.status)],
        ['Next Maintenance', date(t.next_maintenance)],
      ]);
      const services = await list('service_overview', {
        filters: [
          ['eq', 'truck_id', t.id],
          ['in', 'status', ['Scheduled', 'In Progress']],
        ],
        pageSize: 20,
        order: 'starts_at',
        ascending: true,
      });
      renderTable(
        $('#maintenance-notices'),
        [
          { label: 'Service', key: 'service_type' },
          { label: 'Scheduled Date', render: (r) => dateTime(r.starts_at) },
          { label: 'Status', render: (r) => badge(r.status) },
        ],
        services.rows,
      );
    },
  );
