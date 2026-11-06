import { startPage } from '../../app.js';
import { $, badge, handleForm, confirmAction, toast } from '../../components/ui.js';
import { renderTable } from '../../components/table.js';
import { driverState, renderDelivery, renderCoding } from '../../services/driver.js';
import { command, list } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { routeMap } from '../../components/route-map.js';
import { dateTime, errorMessage } from '../../utils/format.js';
import { configureDeliveryForm, deliveryStatus } from '../../utils/delivery.js';
import { renderUpcomingTrips, renderDeliverySchedules } from '../../components/delivery-progress.js';
const context = await startPage();
if (context) {
  const form = $('#delivery-form');
  const map = routeMap($('#route-map'), $('#route-message'));
  let state;
  let lastMapId;
  let selectedId;
  let refreshSequence = 0;
  function selectSchedule(id) {
    selectedId = id || null;
    for (const field of form.elements) field.disabled = true;
    $('#delivery-action-context').textContent = 'Loading the selected schedule…';
    return refresh();
  }
  $('#delivery-schedule').onchange = event => { void selectSchedule(event.target.value).catch(error => toast(errorMessage(error), true)); };
  $('#show-current-trip').onclick = () => { void selectSchedule(null).catch(error => toast(errorMessage(error), true)); };
  // Remove the dashboard shortcut from this page; the confirmation form is directly below.
  $('#current-delivery').nextElementSibling?.remove();
  handleForm(
    form,
    async (data, id) => {
      if (
        !(await confirmAction(
          'Confirm delivery update?',
          `Record “${deliveryStatus(data.status)}” for ${[state.activeDelivery, ...state.scheduled].find(row => row?.id === data.id)?.code || data.id}?`,
        ))
      )
        throw new Error('Update cancelled; no changes were made.');
      await command('delivery', data, id);
      selectedId = data.id;
    },
    async () => {
      form.reset();
      await refresh();
    },
  );
  async function refresh() {
    const request = ++refreshSequence;
    const next = await driverState();
    if (request !== refreshSequence) return;
    state = next;
    let delivery = selectedId ? [state.delivery, ...state.scheduled].find(row => row?.id === selectedId) : state.delivery;
    if (!delivery && selectedId) {
      const selected = await list('dispatch_overview', { filters: [['eq', 'id', selectedId]], pageSize: 1 });
      delivery = selected.rows[0];
    }
    // If no active trip remains, show the latest completed trip and its real timeline.
    if (!delivery) {
      const recent = await list('dispatch_overview', { pageSize: 1, order: 'updated_at' });
      delivery = recent.rows[0];
    }
    if (request !== refreshSequence) return;
    await renderCoding(state.truck, context.company, delivery);
    if (request !== refreshSequence) return;
    renderDelivery($('#current-delivery'), delivery);
    const previousId = form.elements.id.value;
    form.elements.id.value = delivery?.id || '';
    if (previousId !== form.elements.id.value) {
      form.dataset.requestId = crypto.randomUUID();
      for (const radio of form.querySelectorAll('[type=radio]')) radio.checked = false;
    }
    const actions = configureDeliveryForm(form, delivery, state.activeDelivery?.id);
    $('#delivery-action-context').textContent = `${delivery ? `${delivery.code}: ` : ''}${actions.reason}`;
    const schedules = [state.activeDelivery, ...state.scheduled].filter(Boolean);
    if (delivery && !schedules.some(row => row.id === delivery.id)) schedules.push(delivery);
    renderDeliverySchedules($('#delivery-schedule'), schedules, delivery?.id);
    renderUpcomingTrips($('#upcoming-trips'), state.scheduled.filter(row => row.id !== delivery?.id), row => selectSchedule(row.id));
    $('#delivery-history').replaceChildren();
    if (delivery) {
      const logs = await list('delivery_status_logs', {
        filters: [['eq', 'dispatch_id', delivery.id]],
        pageSize: 50,
        order: 'created_at',
        ascending: true,
      });
      if (request !== refreshSequence) return;
      renderTable(
        $('#delivery-history'),
        [
          { label: 'Recorded Status', sortKey: 'status', render: (r) => badge(r.status) },
          { label: 'Recorded at (Manila)', sortKey: 'created_at', render: (r) => dateTime(r.created_at) },
        ],
        logs.rows,
      );
    }
    const mapId = delivery ? `${delivery.id}:${delivery.updated_at}` : '';
    if (mapId !== lastMapId) {
      lastMapId = mapId;
      await map(delivery);
    }
  }
  await liveUpdates(
    ['dispatches', 'delivery_status_logs', 'trucks', 'coding_rules', 'driver_truck_assignments'],
    refresh,
  );
}
