import { startPage } from '../../app.js';
import { $, el, badge, handleForm, confirmAction } from '../../components/ui.js';
import { renderTable } from '../../components/table.js';
import { driverState, renderDelivery, renderCoding } from '../../services/driver.js';
import { command, list } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { routeMap } from '../../components/route-map.js';
import { dateTime } from '../../utils/format.js';
const context = await startPage();
if (context) {
  const form = $('#delivery-form');
  const map = routeMap($('#route-map'), $('#route-message'));
  let state;
  let lastMapId;
  // Remove the dashboard shortcut from this page; the confirmation form is directly below.
  $('#current-delivery').nextElementSibling?.remove();
  handleForm(
    form,
    async (data, id) => {
      if (
        !(await confirmAction(
          'Confirm delivery update?',
          `Record “${data.status}” for this dispatch?`,
        ))
      )
        throw new Error('Update cancelled; no changes were made.');
      await command('delivery', data, id);
    },
    async () => {
      form.reset();
      await refresh();
    },
  );
  async function refresh() {
    state = await driverState();
    let delivery = state.delivery;
    // If no active trip remains, show the latest completed trip and its real timeline.
    if (!delivery) {
      const recent = await list('dispatch_overview', { pageSize: 1, order: 'updated_at' });
      delivery = recent.rows[0];
    }
    renderDelivery($('#current-delivery'), delivery);
    await renderCoding(state.truck, context.company, delivery);
    const previousId = form.elements.id.value;
    form.elements.id.value = state.delivery?.id || '';
    if (previousId !== form.elements.id.value) {
      form.dataset.requestId = crypto.randomUUID();
      for (const radio of form.querySelectorAll('[type=radio]')) radio.checked = false;
    }
    for (const field of form.elements) field.disabled = !state.delivery;
    const timeline = $('#delivery-timeline');
    timeline.replaceChildren();
    if (delivery) {
      for (const [title, value, done] of [
        ['Departure', delivery.pickup, Boolean(delivery.departed_at)],
        [
          'In Transit',
          delivery.departed_at ? dateTime(delivery.departed_at) : 'Not departed',
          Boolean(delivery.departed_at),
        ],
        [
          'Destination',
          delivery.status === 'Delivered' ? dateTime(delivery.completed_at) : delivery.destination,
          delivery.status === 'Delivered',
        ],
      ]) {
        const li = el('li', done ? 'done' : '');
        li.append(el('strong', '', title), el('small', '', value));
        timeline.append(li);
      }
      const logs = await list('delivery_status_logs', {
        filters: [['eq', 'dispatch_id', delivery.id]],
        pageSize: 50,
        order: 'created_at',
        ascending: true,
      });
      renderTable(
        $('#delivery-history'),
        [
          { label: 'Recorded Status', sortKey: 'status', render: (r) => badge(r.status) },
          { label: 'Server Timestamp', sortKey: 'created_at', render: (r) => dateTime(r.created_at) },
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
