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
  options,
  toast,
} from '../../components/ui.js';
import { dataTable, filterEvents } from '../../components/table.js';
import { command, invoke, exportRows, one } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { date, errorMessage } from '../../utils/format.js';
export async function setupDriverAccounts() {
  const filters = $('#driver-filters');
  const create = $('#driver-create-form');
  const edit = $('#driver-edit-form');
  let fleet = [];
  const table = dataTable($('#drivers-table'), {
    table: 'driver_overview',
    onRows: (_rows, count) => { $('#driver-account-count').textContent = count + (count === 1 ? ' account' : ' accounts'); },
    options: () => ({
      order: 'full_name',
      ascending: true,
      search: filters.elements.search.value,
      searchColumn: 'full_name',
      filters: [['eq', 'active', filters.elements.active.value !== 'false']],
    }),
    columns: [
      { label: 'Driver', sortKey: 'full_name', render: (r) => {
        const node = el('div', 'driver-identity');
        const avatar = el('span', 'driver-avatar', (r.full_name || '?').slice(0, 1).toUpperCase());
        const text = el('div');
        text.append(el('strong', '', r.full_name), el('small', '', 'ID ' + r.id.slice(0, 8)));
        node.append(avatar, text);
        return node;
      } },
      { label: 'Login', key: 'email' },
      {
        label: 'Truck / Plate',
        render: (r) => {
          const node = el('div', 'driver-assignment');
          const select = el('select');
          select.setAttribute('aria-label', 'Assigned truck for ' + r.full_name);
          options(select, fleet.filter((t) => t.driver_id === r.id || (!t.driver_id && t.base_status === 'Available')), (t) => t.code + ' / ' + t.plate, 'Unassigned');
          select.value = r.truck_id || '';
          select.disabled = !r.active;
          select.onchange = async () => {
            select.disabled = true;
            try {
              await command('assign', { truck_id: select.value || r.truck_id, driver_id: select.value ? r.id : null });
              await refresh();
            } catch (error) {
              select.value = r.truck_id || '';
              toast(errorMessage(error), true);
            } finally { select.disabled = !r.active; }
          };
          node.append(select);
          if (r.plate) node.append(el('span', 'plate', r.plate));
          return node;
        },
      },
      { label: 'License', sortKey: 'license_number', render: (r) => {
        const node = el('div', 'driver-license');
        node.append(el('span', '', r.license_number || '-'), el('small', '', r.license_expiry ? 'Exp ' + date(r.license_expiry) : 'No expiry recorded'));
        return node;
      } },
      { label: 'Status', sortKey: 'active', render: (r) => badge(r.active ? 'Active' : 'Inactive') },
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
              await refresh();
            }, r.active ? 'danger' : ''),
          );
          if (!r.active) {
            actions.append(button('Delete', async () => {
              if (!(await confirmAction(
                'Permanently delete driver?',
                'Delete ' + r.full_name + "'s account and login permanently? This cannot be undone. Drivers with operational history must remain archived.",
                'Delete',
              ))) return;
              await invoke('manage-driver', { action: 'delete', id: r.id });
              toast('Driver deleted');
              await refresh();
            }, 'danger'));
          }
          return actions;
        },
      },
    ],
  });
  const truckSelect = $('#driver-create-truck');
  async function refresh() {
    fleet = await exportRows('truck_overview', { filters: [['is', 'archived_at', null]], order: 'code', ascending: true });
    if (create) {
      const selected = truckSelect.value;
      options(truckSelect, fleet.filter((t) => !t.driver_id && t.base_status === 'Available'), (t) => t.code + ' / ' + t.plate, 'Unassigned');
      truckSelect.value = selected;
      truckSelect.onchange();
    }
    await table.load();
  }
  if (create) {
    truckSelect.onchange = () => {
      $('#driver-create-plate').value = fleet.find((t) => t.id === truckSelect.value)?.plate || '';
    };
    $('#driver-password-toggle').onclick = (event) => {
      const password = $('#driver-password');
      const visible = password.type === 'password';
      password.type = visible ? 'text' : 'password';
      event.currentTarget.setAttribute('aria-pressed', String(visible));
      event.currentTarget.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    };
    handleForm(
      create,
      async (data, id) => {
        const result = await invoke('manage-driver', { ...data, request_id: id });
        if (data.truck_id) {
          try { await command('assign', { truck_id: data.truck_id, driver_id: result.id }); }
          catch (error) { toast('Account created. Truck assignment failed: ' + errorMessage(error) + '. Assign a truck in Registered Drivers.', true); }
        }
      },
      async () => {
        create.reset();
        $('#driver-password').type = 'password';
        $('#driver-password-toggle').setAttribute('aria-pressed', 'false');
        $('#driver-password-toggle').setAttribute('aria-label', 'Show password');
        $('#driver-create-plate').value = '';
        await refresh();
      },
    );
  }
  handleForm(
    edit,
    (data, id) => command('driver_save', { ...data, active: data.active === 'true' }, id),
    async () => {
      closeDialog($('#driver-edit'));
      await refresh();
    },
  );
  filterEvents(filters, () => table.load(true));
  await liveUpdates(['drivers', 'profiles', 'trucks', 'driver_truck_assignments'], refresh);
  const editId = new URLSearchParams(location.search).get('edit');
  if (editId) { const row = await one('driver_overview', 'id', editId); if (row) { fillForm(edit, { ...row, active: String(row.active) }); showDialog($('#driver-edit')); } }
}
