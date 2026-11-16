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
  options,
  tabs,
  confirmAction,
  setText,
  toast,
} from '../../components/ui.js';
import { renderTruckChoices, truckStatus, updateTruckChoices, assignedDriverId } from '../../components/truck-choices.js';
import { dataTable, filterEvents } from '../../components/table.js';
import { command, list, rpc, exportRows, one } from '../../services/api.js';
import { renderTruckBookings } from '../../components/dispatch-bookings.js';
import { cancellationReview } from '../../components/cancellation-review.js';
import { reasonAction } from '../../components/reason-action.js';
import { liveUpdates } from '../../services/realtime.js';
import { routeMap, geocode } from '../../components/route-map.js';
import { dateTime, localInput, toInstant, localDay, errorMessage } from '../../utils/format.js';
const context = await startPage();
if (context) {
  const filters = $('#filters');
  const form = $('#dispatch-dialog-form');
  const cancellations = cancellationReview($('#cancellation-requests'), refresh);
  let tab = 'schedule';
  let trucks = [];
  let reservations = [];
  let routeRows = [];
  let locations = {};
  let eligibilityRequest = 0;
  const showRoute = routeMap($('#route-map'), $('#route-message'));
  const table = dataTable($('#dispatch-table'), {
    table: 'dispatch_overview',
    options: () => ({
      order: 'starts_at',
      ascending: tab === 'schedule',
      search: filters.elements.search.value,
      searchColumns: ['code', 'destination', 'pickup', 'plate', 'truck_code', 'driver_name'],
      filters: [
        [
          'in',
          'status',
          tab === 'schedule'
            ? ['Scheduled', 'On the Way', 'Not Yet Delivered']
            : ['Delivered', 'Cancelled'],
        ],
        ...(filters.elements.status.value === 'on-route' ? [['in', 'status', ['On the Way', 'Not Yet Delivered']]]
          : filters.elements.status.value ? [['eq', 'status', filters.elements.status.value]] : []),
        ...(filters.elements.truck_id.value ? [['eq', 'truck_id', filters.elements.truck_id.value]] : []),
        ...(filters.elements.date.value
          ? [
              ['gte', 'starts_at', `${filters.elements.date.value}T00:00:00+08:00`],
              [
                'lt',
                'starts_at',
                new Date(
                  new Date(`${filters.elements.date.value}T00:00:00+08:00`).getTime() + 86400000,
                ).toISOString(),
              ],
            ]
          : []),
      ],
    }),
    columns: [
      { label: 'Dispatch ID', key: 'code' },
      { label: 'Driver', key: 'driver_name' },
      { label: 'Plate Number', sortKey: 'plate', render: (r) => el('span', 'plate', r.plate) },
      { label: 'Destination', key: 'destination' },
      { label: 'Schedule', sortKey: 'starts_at', render: (r) => `${dateTime(r.starts_at)} – ${dateTime(r.ends_at)}` },
      { label: 'Status', sortKey: 'status', render: (r) => badge(r.status) },
      {
        label: 'Actions',
        render: (r) => {
          const actions = el('div', 'actions');
          actions.append(
            button('Show Route', async () => {
              if (!routeRows.some((dispatch) => dispatch.id === r.id)) {
                routeRows.push(r);
                $('#route-select').add(new Option(r.code + ' - ' + r.destination, r.id));
              }
              $('#route-select').value = r.id;
              $('#show-route').disabled = false;
              $('#route-map').scrollIntoView({ behavior: 'smooth', block: 'center' });
              await displaySelectedRoute();
            }),
          );
          if (r.status === 'Scheduled') actions.append(button('Edit', () => open(r)));
          if (!['Delivered', 'Cancelled'].includes(r.status))
            actions.append(
              button(
                'Cancel',
                () => reasonAction(`Cancel ${r.code}`, 'This closes the trip, releases its reservation, and keeps its history. Explain why it cannot proceed.',
                  (data, key) => command('dispatch_cancel', { id: r.id, reason: data.reason }, key), refresh),
                'danger',
              ),
            );
          return actions;
        },
      },
    ],
  });
  async function open(row = {}) {
    let reason = form.querySelector('[name="reason"]');
    if (!reason) {
      const label = el('label', '', 'Reason for changing this dispatch');
      reason = el('textarea'); reason.name = 'reason'; reason.minLength = 5; reason.maxLength = 4000;
      label.append(reason); form.querySelector('.form-message').before(label);
    }
    reason.required = Boolean(row.id); reason.closest('label').hidden = !row.id;
    const [t, a, bookings] = await Promise.all([
      exportRows('truck_overview', {
        filters: [['is', 'archived_at', null]],
        order: 'code',
      }),
      exportRows('coding_areas', { filters: [['eq', 'active', true]], order: 'name' }),
      exportRows('dispatch_overview', { select: 'id,code,truck_id,driver_id,starts_at,ends_at,status', filters: [['in', 'status', ['Scheduled', 'On the Way', 'Not Yet Delivered']]], order: 'starts_at', ascending: true }),
    ]);
    reservations = bookings;
    trucks = t.map((truck) => ({ ...truck, eligibility_status: 'Checking...' }));
    options(form.elements.truck_id, trucks, (r) => `${r.code} · ${r.plate} · ${r.status}`);
    options(form.elements.area, a, 'name', 'Select area', 'name');
    const departure = row.starts_at || new Date().toISOString();
    const plannedEnd = row.ends_at || new Date(new Date(departure).getTime() + 8 * 3600000).toISOString();
    fillForm(form, {
      ...row,
      area: row.area || context.company?.default_area || a[0]?.name || '',
      starts_at: localInput(departure),
      ends_at: localInput(plannedEnd),
    });
    $('#dispatch-date').value = form.elements.starts_at.value.slice(0, 10);
    $('#dispatch-dialog-title').textContent = row.id ? 'Edit Dispatch' : 'Add New Dispatch';
    $('#dispatch-submit-label').textContent = row.id ? 'Save Dispatch' : 'Create Dispatch';
    $('#dispatch-initial-status').value = row.status || 'Scheduled';
    $('.dispatch-route-options', form).open = false;
    renderTruckChoices($('#truck-choices'), trucks, row.truck_id, (truck) => {
      form.elements.truck_id.value = truck.id;
      $('#dispatch-plate').value = truck.plate;
      form.dataset.requestId = crypto.randomUUID();
      showSelectedEligibility();
    });
    $('#dispatch-plate').value = trucks.find((truck) => truck.id === row.truck_id)?.plate || '';
    $('#truck-availability').textContent = 'Checking selected trip...';
    locations = {};
    $('#pickup-match').replaceChildren(new Option('Search locations first', ''));
    $('#destination-match').replaceChildren(new Option('Search locations first', ''));
    showDialog($('#dispatch-dialog'));
    await eligibility();
  }
  function showSelectedEligibility() {
    const selected = trucks.find((truck) => truck.id === form.elements.truck_id.value);
    const f = form.elements;
    renderTruckBookings($('#existing-truck-schedules'), selected, reservations, f.starts_at.value ? toInstant(f.starts_at.value) : '', f.ends_at.value ? toInstant(f.ends_at.value) : '', f.id.value);
    setText('#dispatch-eligibility', selected
      ? selected.code + ': ' + truckStatus(selected) + ' for the selected interval. Other non-overlapping schedules are allowed.' + (!selected.driver_id ? ' Assign a driver to this truck before creating a dispatch.' : '')
      : 'Select a truck. Coding is checked for the full trip in Asia/Manila.');
  }
  async function eligibility() {
    const request = ++eligibilityRequest;
    const f = form.elements;
    if (!f.area.value || !f.starts_at.value || !f.ends_at.value || f.ends_at.value <= f.starts_at.value) {
      trucks.forEach((truck) => { truck.eligibility_status = 'Choose area and travel times'; });
      updateTruckChoices($('#truck-choices'), trucks);
      setText('#truck-availability', 'Travel interval required');
      setText('#dispatch-eligibility', 'Choose an area, departure and planned end after departure.');
      return;
    }
    trucks.forEach((truck) => { truck.eligibility_status = 'Checking...'; });
    updateTruckChoices($('#truck-choices'), trucks);
    setText('#truck-availability', 'Checking selected trip...');
    showSelectedEligibility();
    try {
      const results = await rpc('dispatch_truck_options', {
        p_area: f.area.value,
        p_start: toInstant(f.starts_at.value),
        p_end: toInstant(f.ends_at.value),
        p_dispatch: f.id.value || null,
      });
      if (request !== eligibilityRequest) return;
      const byId = new Map(results.map((result) => [result.truck_id, result]));
      trucks.forEach((truck) => {
        truck.eligibility_status = byId.get(truck.id)?.status || 'Unavailable';
      });
      updateTruckChoices($('#truck-choices'), trucks);
      const count = trucks.filter((truck) => truckStatus(truck) === 'Available').length;
      setText('#truck-availability', count + ' available for selected trip');
      showSelectedEligibility();
    } catch (error) {
      if (request !== eligibilityRequest) return;
      trucks.forEach((truck) => { truck.eligibility_status = 'Check unavailable'; });
      updateTruckChoices($('#truck-choices'), trucks);
      setText('#truck-availability', 'Unable to check availability');
      setText('#dispatch-eligibility', errorMessage(error));
    }
  }
  $('#dispatch-date').addEventListener('change', () => {
    const day = $('#dispatch-date').value;
    if (!day) return;
    form.elements.starts_at.value = day + 'T' + (form.elements.starts_at.value.split('T')[1] || '08:00');
    updateTravelWindow();
  });
  function updateTravelWindow() {
    const start = form.elements.starts_at.value;
    if (!start) return;
    $('#dispatch-date').value = start.slice(0, 10);
    if (!form.elements.id.value || !form.elements.ends_at.value || form.elements.ends_at.value <= start) {
      form.elements.ends_at.value = localInput(new Date(new Date(toInstant(start)).getTime() + 8 * 3600000).toISOString());
    }
  }
  form.elements.starts_at.addEventListener('change', updateTravelWindow);
  form.elements.ends_at.addEventListener('invalid', () => {
    $('.dispatch-route-options', form).open = true;
  });
  form.addEventListener('change', (event) => {
    if (['area', 'dispatch-date', 'starts_at', 'ends_at'].includes(event.target.id)) void eligibility();
  });
  $('#new-dispatch').onclick = () => open().catch((e) => toast(errorMessage(e), true));
  $('#lookup-locations').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      for (const key of ['pickup', 'destination']) {
        locations[key] = await geocode(form.elements[key].value);
        const select = $(`#${key}-match`);
        select.replaceChildren(new Option('Choose a location', ''));
        locations[key].forEach((item, index) =>
          select.add(new Option(item.properties.label, String(index))),
        );
      }
    } catch (error) {
      $('.form-message', form).textContent = errorMessage(error);
    } finally {
      btn.disabled = false;
    }
  };
  for (const key of ['pickup', 'destination']) {
    form.elements[key].addEventListener('input', () => {
      form.elements[`${key}_lng`].value = '';
      form.elements[`${key}_lat`].value = '';
      locations[key] = [];
      $(`#${key}-match`).replaceChildren(new Option('Address changed — look up a new match', ''));
    });
    $(`#${key}-match`).onchange = (e) => {
      if (e.target.value === '') return;
      const point = locations[key]?.[Number(e.target.value)];
      if (!point) return;
      form.elements[`${key}_lng`].value = point.geometry.coordinates[0];
      form.elements[`${key}_lat`].value = point.geometry.coordinates[1];
      form.dataset.requestId = crypto.randomUUID();
    };
  }
  handleForm(
    form,
    (data, id) =>
      command(
        'dispatch_save',
        { ...data, driver_id: assignedDriverId(trucks, data.truck_id), starts_at: toInstant(data.starts_at), ends_at: toInstant(data.ends_at) },
        id,
      ),
    async () => {
      closeDialog($('#dispatch-dialog'));
      await refresh();
    },
  );
  async function displaySelectedRoute() {
    const row = routeRows.find((dispatch) => dispatch.id === $('#route-select').value);
    setText('#route-context', row
      ? row.pickup + ' to ' + row.destination + ' - ' + row.plate + ' - ' + row.area
      : 'Choose a dispatch to view its route.');
    $('#show-route').disabled = true;
    try {
      await showRoute(row);
    } finally {
      $('#show-route').disabled = !$('#route-select').value;
    }
  }
  $('#show-route').onclick = displaySelectedRoute;
  $('#route-select').onchange = () => {
    void displaySelectedRoute();
  };
  tabs((value) => {
    tab = value;
    table.load(true).catch(() => {});
  });
  filterEvents(filters, () => table.load(true));
  function renderFleet(key, rows, count, description, empty, detail) {
    setText('#' + key, count);
    setText('#' + key + '-description', count + (count === 1 ? ' truck ' : ' trucks ') + description);
    const records = $('#' + key + '-records');
    records.replaceChildren();
    for (const row of rows) {
      const item = el('li', 'fleet-record');
      item.append(el('strong', 'fleet-plate', row.plate), el('span', 'fleet-detail', detail(row)), el('span', 'fleet-driver', row.driver_name || 'Unassigned'));
      records.append(item);
    }
    if (!count) records.append(el('li', 'fleet-empty', empty));
    if (count > rows.length) records.append(el('li', 'fleet-empty', 'Showing ' + rows.length + ' of ' + count + ' records.'));
  }
  async function refresh() {
    const [restricted, routes, available, active, scheduled, fleet] = await Promise.all([
      list('truck_overview', { filters: [['is', 'archived_at', null], ['eq', 'coding_today', 'Coding Restriction']], pageSize: 50, order: 'code', ascending: true }),
      list('dispatch_overview', { pageSize: 100, order: 'starts_at' }),
      list('truck_overview', { filters: [['is', 'archived_at', null], ['eq', 'status', 'Available'], ['eq', 'coding_today', 'Allowed']], pageSize: 50, order: 'code', ascending: true }),
      list('dispatch_overview', { filters: [['in', 'status', ['On the Way', 'Not Yet Delivered']]], pageSize: 50, order: 'starts_at' }),
      list('dispatch_overview', { filters: [['eq', 'status', 'Scheduled']], pageSize: 50, order: 'starts_at', ascending: true }),
      exportRows('truck_overview', { order: 'code', ascending: true }).then(rows => ({ rows, count: rows.length })),
    ]);
    options(filters.elements.truck_id, fleet.rows, row => `${row.code} · ${row.plate}`, 'All trucks');
    if (!filters.dataset.scopeLoaded) {
      filters.elements.truck_id.value = new URLSearchParams(location.search).get('truck') || '';
      if (new URLSearchParams(location.search).get('status') === 'on-route') filters.elements.status.value = 'on-route';
      filters.dataset.scopeLoaded = 'true';
    }
    renderFleet('scheduled', scheduled.rows, scheduled.count, 'scheduled trips', 'No trips are scheduled.', row => `${dateTime(row.starts_at)} · ${row.destination}`);
    setText('#scheduled-description', `${scheduled.count} scheduled ${scheduled.count === 1 ? 'trip' : 'trips'}`);
    renderFleet('on-route', active.rows, active.count, 'currently dispatched', 'No trucks are currently on route.', (r) => r.pickup + ' ? ' + r.destination);
    renderFleet('available', available.rows, available.count, 'ready to dispatch', 'No trucks are available to dispatch.', (r) => r.code);
    renderFleet('restricted', restricted.rows, restricted.count, 'barred by coding schedule', 'No trucks are under coding right now.', (r) => r.code);
    routeRows = routes.rows;
    options(
      $('#route-select'),
      routeRows,
      (r) => `${r.code} · ${r.pickup} → ${r.destination}`,
      'Choose dispatch',
    );
    $('#show-route').disabled = !$('#route-select').value;
    await table.load();
    await cancellations.load();
    if ($('#dispatch-dialog').open) {
      reservations = await exportRows('dispatch_overview', { select: 'id,code,truck_id,driver_id,starts_at,ends_at,status', filters: [['in', 'status', ['Scheduled', 'On the Way', 'Not Yet Delivered']]], order: 'starts_at', ascending: true });
      await eligibility();
    }
  }
  await liveUpdates(
    ['dispatches', 'trucks', 'maintenance_schedules', 'coding_rules', 'coding_areas', 'company_settings', 'driver_truck_assignments', 'cancellation_requests'],
    refresh,
  );
  if (new URLSearchParams(location.search).get('action') === 'new') $('#new-dispatch').click();
  const editId = new URLSearchParams(location.search).get('edit');
  if (editId) { const record = await one('dispatch_overview', 'id', editId); if (record?.status === 'Scheduled') await open(record); }
  const reviewId = new URLSearchParams(location.search).get('review_cancel');
  if (reviewId) await cancellations.open(reviewId);
}
