import { startPage } from '../../app.js';
import { setTouchSuggestions, validMileage } from '../../components/touch-controls.js';
import {
  $,
  el,
  badge,
  button,
  icon,
  handleForm,
  fillForm,
  showDialog,
  closeDialog,
  options,
  confirmAction,
  details,
  setText,
} from '../../components/ui.js';
import { dataTable, renderTable, filterEvents } from '../../components/table.js';
import { list, rpc, command, one, exportRows } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { date, dateTime } from '../../utils/format.js';
import { loadTruckMaintenance } from '../../components/maintenance-workflow.js';
const context = await startPage();
if (context) {
  const filters = $('#filters');
  const form = $('#truck-dialog-form');
  const assignment = $('#assign-dialog-form');
  function openTruckEditor(row = {}) {
    for (const name of ['type', 'condition']) {
      const select = form.elements[name];
      select.querySelector('[data-saved-value]')?.remove();
      const savedValue = row[name];
      if (savedValue && !Array.from(select.options).some(option => option.value === savedValue)) {
        const option = el('option', '', savedValue);
        option.value = savedValue;
        option.dataset.savedValue = '';
        select.append(option);
      }
    }
    fillForm(form, row);
    showDialog($('#truck-dialog'));
  }
  function selectTruckSection(section) {
    document.querySelectorAll('[data-truck-content]').forEach(node => { node.hidden = node.dataset.truckContent !== section; });
    document.querySelectorAll('[data-truck-section]').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.truckSection === section)));
  }
  document.querySelectorAll('[data-truck-section]').forEach(control => control.addEventListener('click', () => selectTruckSection(control.dataset.truckSection)));
  const table = dataTable($('#trucks-table'), {
    table: 'truck_overview',
    onRows: rows => {
      setTouchSuggestions(form.elements.make, rows.map(row => row.make));
      setTouchSuggestions(form.elements.model, rows.map(row => row.model));
    },
    options: () => ({
      search: filters.elements.search.value,
      searchColumns: ['code', 'plate', 'type', 'make', 'model', 'driver_name', 'condition', 'engine_number', 'notes', 'status', 'maintenance_status', 'coding_today'],
      filters: [
        filters.elements.archived.value === 'archived'
          ? ['notNull', 'archived_at', null]
          : ['is', 'archived_at', null],
        ...(filters.elements.maintenance.value
          ? [['eq', 'maintenance_status', filters.elements.maintenance.value]]
          : []),
      ],
    }),
    columns: [
      { label: 'Truck ID', key: 'code' },
      { label: 'Plate Number', sortKey: 'plate', render: (r) => el('span', 'plate', r.plate) },
      { label: 'Truck Type', key: 'type' },
      { label: 'Assigned Driver', sortKey: 'driver_name', render: (r) => r.driver_name || 'Unassigned' },
      { label: 'Maintenance', sortKey: 'maintenance_status', render: (r) => badge(r.maintenance_status) },
      { label: 'Coding Now', sortKey: 'coding_today', render: (r) => badge(r.coding_today) },
      { label: 'Next Maintenance', sortKey: 'next_maintenance', render: (r) => date(r.next_maintenance) },
      { label: 'Actions', render: actions },
    ],
  });
  function actions(row) {
    const node = el('div', 'actions');
    function action(label, fn, style = '') {
      const names = { View: 'eye', Edit: 'edit', Assign: 'user', Archive: 'archive', Restore: 'restore', Delete: 'trash' };
      const control = button('', fn, 'truck-action ' + style);
      control.setAttribute('aria-label', label + ' ' + row.plate);
      control.title = label;
      control.append(icon(names[label]));
      return control;
    }
    node.append(
      action('View', async () => {
        selectTruckSection('overview');
        $('#truck-maintenance-history').replaceChildren(el('p', 'muted', 'Loading maintenance history…'));
        details(
          $('#truck-view-details'),
          Object.entries({
            Truck: row.code,
            Plate: row.plate,
            Type: row.type,
            Make: row.make,
            Model: row.model,
            Year: row.year,
            Mileage: row.mileage,
            Status: row.status,
            Notes: row.notes,
          }),
        );
        const history = await list('driver_truck_assignments', {
          filters: [['eq', 'truck_id', row.id]],
          order: 'started_at',
          pageSize: 50,
        });
        renderTable(
          $('#assignment-history'),
          [
            { label: 'Driver ID', key: 'driver_id' },
            { label: 'From', render: (r) => dateTime(r.started_at) },
            { label: 'Until', render: (r) => dateTime(r.ended_at) },
          ],
          history.rows,
        );
        showDialog($('#truck-view'));
        try { await loadTruckMaintenance($('#truck-maintenance-history'), row.id); }
        catch (error) { $('#truck-maintenance-history').replaceChildren(el('p', 'muted', error.message), button('Retry', () => loadTruckMaintenance($('#truck-maintenance-history'), row.id))); }
      }),
    );
    if (row.archived_at)
      node.append(
        action('Restore', async () => {
          await command('truck_restore', { id: row.id });
          await refresh();
        }),
        action(
          'Delete',
          async () => {
            if (
              await confirmAction(
                'Permanently delete truck?',
                'Deletion is allowed only when the truck has no operational history.',
                'Delete',
              )
            ) {
              await command('truck_delete', { id: row.id });
              await refresh();
            }
          },
          'danger',
        ),
      );
    else
      node.append(
        action('Edit', () => openTruckEditor(row)),
        action('Assign', async () => {
          const drivers = await exportRows('driver_overview', {
            filters: [['eq', 'active', true]],
            order: 'full_name',
            ascending: true,
          });
          fillForm(assignment, { truck_id: row.id, driver_id: row.driver_id || '' });
          options(
            assignment.elements.driver_id,
            drivers,
            (r) => `${r.full_name}${r.plate ? ` · ${r.plate}` : ''}`,
            'Unassigned',
          );
          assignment.elements.driver_id.value = row.driver_id || '';
          showDialog($('#assign-dialog'));
        }),
        action('Archive', async () => {
          if (
            await confirmAction(
              'Archive truck?',
              'The truck will leave the active fleet. Its history will be preserved.',
            )
          ) {
            await command('truck_archive', { id: row.id });
            await refresh();
          }
        }),
      );
    return node;
  }
  $('#new-truck').onclick = () => openTruckEditor();
  handleForm(
    form,
    (data, id) => {
      if (data.mileage !== '' && !validMileage(data.mileage)) throw new Error('Enter mileage from 0 to 10,000,000 km without scientific notation.');
      return command('truck_save', data, id);
    },
    async () => {
      closeDialog($('#truck-dialog'));
      await refresh();
    },
  );
  handleForm(
    assignment,
    (data, id) => command('assign', data, id),
    async () => {
      closeDialog($('#assign-dialog'));
      await refresh();
    },
  );
  filterEvents(filters, () => table.load(true));
  async function refresh() {
    const [summary] = await Promise.all([
      rpc('dashboard_summary'),
      table.load(),
    ]);
    setText('#total-trucks', summary.total_trucks);
    setText('#needs-maintenance', summary.maintenance_alerts);
    setText('#available-trucks', summary.available);
  }
  await liveUpdates(
    ['trucks', 'driver_truck_assignments', 'dispatches', 'maintenance_schedules', 'coding_rules', 'coding_areas', 'company_settings'],
    refresh,
  );
  if (new URLSearchParams(location.search).get('action') === 'new') $('#new-truck').click();
  const editId = new URLSearchParams(location.search).get('edit');
  if (editId) {
    const row = await one('truck_overview', 'id', editId);
    if (row && !row.archived_at) openTruckEditor(row);
  }
}
