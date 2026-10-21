import { startPage } from '../../app.js';
import {
  $,
  el,
  button,
  badge,
  fillForm,
  showDialog,
  closeDialog,
  handleForm,
  confirmAction,
} from '../../components/ui.js';
import { dataTable, filterEvents } from '../../components/table.js';
import { command, invoke } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { date } from '../../utils/format.js';
if (await startPage()) {
  const filters = $('#filters');
  const create = $('#driver-create-form');
  const edit = $('#driver-edit-form');
  const table = dataTable($('#drivers-table'), {
    table: 'driver_overview',
    options: () => ({
      order: 'full_name',
      ascending: true,
      search: filters.elements.search.value,
      searchColumn: 'full_name',
      filters: filters.elements.active.value
        ? [['eq', 'active', filters.elements.active.value === 'true']]
        : [],
    }),
    columns: [
      { label: 'Driver', key: 'full_name' },
      { label: 'Email', key: 'email' },
      {
        label: 'Truck / Plate',
        render: (r) => (r.plate ? `${r.truck_code} · ${r.plate}` : 'Unassigned'),
      },
      { label: 'License', key: 'license_number' },
      { label: 'Expiry', render: (r) => date(r.license_expiry) },
      { label: 'Status', render: (r) => badge(r.active ? 'Active' : 'Inactive') },
      {
        label: 'Actions',
        render: (r) => {
          const actions = el('div', 'actions');
          actions.append(
            button('Edit', () => {
              fillForm(edit, { ...r, active: String(r.active) });
              showDialog($('#driver-edit'));
            }),
            button(r.active ? 'Archive' : 'Restore', async () => {
              const action = r.active ? 'Archive' : 'Restore';
              if (!(await confirmAction(action + ' driver?', action + ' ' + r.full_name + "'s account?", action))) return;
              await command('driver_save', { ...r, active: !r.active });
              await table.load();
            }, r.active ? 'danger' : ''),
          );
          return actions;
        },
      },
    ],
  });
  $('#new-driver').onclick = () => {
    fillForm(create);
    showDialog($('#driver-create'));
  };
  handleForm(
    create,
    (data, id) => invoke('manage-driver', { ...data, request_id: id }),
    async () => {
      create.reset();
      closeDialog($('#driver-create'));
      await table.load();
    },
  );
  handleForm(
    edit,
    (data, id) => command('driver_save', { ...data, active: data.active === 'true' }, id),
    async () => {
      closeDialog($('#driver-edit'));
      await table.load();
    },
  );
  filterEvents(filters, () => table.load(true));
  await liveUpdates(['drivers', 'profiles', 'driver_truck_assignments'], () => table.load());
}
