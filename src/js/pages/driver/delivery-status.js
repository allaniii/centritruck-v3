import { startPage } from '../../app.js';
import { $, badge, handleForm, confirmAction, toast, el, button } from '../../components/ui.js';
import { renderTable } from '../../components/table.js';
import { driverState, renderDelivery, renderCoding } from '../../services/driver.js';
import { command, list } from '../../services/api.js';
import { liveUpdates } from '../../services/realtime.js';
import { routeMap } from '../../components/route-map.js';
import { dateTime, errorMessage } from '../../utils/format.js';
import { configureDeliveryForm, deliveryStatus, departureBlockReason } from '../../utils/delivery.js';
import { renderDeliveryProgress } from '../../components/delivery-progress.js';
import { deliveryStack } from '../../components/delivery-stack.js';
import { cancellationRequest } from '../../components/cancellation-request.js';
import { driverHistory } from '../../components/driver-history.js';
import { confirmDeliveryWithPhoto } from '../../components/delivery-proof.js';
const context = await startPage();
if (context) {
  const historyTarget = el('section'); $('#main').append(historyTarget);
  const records = driverHistory(historyTarget);
  const historyLink = el('a', 'button', 'Trip & Request History'); historyLink.href = '#trip-request-history';
  historyLink.onclick = () => { historyTarget.querySelector('details').open = true; };
  $('.page-header').append(historyLink);
  const form = $('#delivery-form');
  const map = routeMap($('#route-map'), $('#route-message'));
  let state, selectedId, selectedDelivery, recentDelivery, lastMapKey;
  let completedDeliveryId;
  let pendingCancellation = true;
  let selectionSequence = 0, refreshSequence = 0, saving = false;
  const historyCache = new Map();
  const stack = deliveryStack($('#delivery-stack'), selectSchedule);
  const cancellation = cancellationRequest({ target: $('#delivery-cancellation'), decisionTarget: $('#delivery-cancellation-decision'), trigger: $('#request-cancellation'), getDelivery: () => selectedDelivery, refresh, company: context.company, returnFocus: $('#show-current-trip') });
  selectedId = new URLSearchParams(window.location?.search || '').get('cancel_requested') || null;
  const schedules = () => [state?.activeDelivery, ...(state?.scheduled || [])].filter(Boolean);
  const blocked = () => departureBlockReason(selectedDelivery, state?.truck, state?.driver);
  function selectSchedule(id) {
    if (saving) return;
    selectedId = id || state?.delivery?.id;
    completedDeliveryId = null;
    $('#delivery-selection-notice').hidden = true;
    $('#delivery-selection-notice').classList.remove('delivery-completed');
    void showSelection().catch(error => toast(errorMessage(error), true));
  }
  $('#show-current-trip').onclick = () => selectSchedule(null);
  $('#retry-route').onclick = () => { void map(selectedDelivery); };
  handleForm(form, async (data, id) => {
    saving = true;
    stack.setLocked(true);
    $('#show-current-trip').disabled = true;
    try {
      const code = selectedDelivery?.code || data.id;
      if (data.status === 'Delivered') {
        const completed = await confirmDeliveryWithPhoto({ id: data.id, code }, (path, key) =>
          command('delivery', { ...data, proof_image_path: path }, key));
        if (!completed) throw new Error('Delivery update cancelled.');
      } else {
        if (!(await confirmAction('Confirm delivery update?', `Record “${deliveryStatus(data.status)}” for ${code}?`)))
          throw new Error('Update cancelled; no changes were made.');
        await command('delivery', data, id);
      }
      selectedId = data.id;
      if (data.status === 'Delivered') {
        completedDeliveryId = data.id;
        const message = `Delivery ${code} completed successfully.`;
        const notice = $('#delivery-selection-notice');
        notice.textContent = `✓ ${message}`;
        notice.classList.add('delivery-completed');
        notice.hidden = false;
        toast(message, false, 'success');
      } else {
        toast(`${code} is now ${deliveryStatus(data.status)}.`, false, 'success');
      }
    } finally {
      saving = false;
      stack.setLocked(false);
      $('#show-current-trip').disabled = false;
      // The status form unlocks after this callback returns.
      if (data.status === 'Delivered' && completedDeliveryId !== data.id)
        setTimeout(() => form.querySelector('[type="submit"]').focus(), 0);
    }
  }, async () => {
    form.reset();
    await refresh();
    // Reapply eligibility after handleForm restores its pre-submit button state.
    setTimeout(() => configureDeliveryForm(form, selectedDelivery, state?.activeDelivery?.id, new Date(), pendingCancellation, blocked()), 0);
  }, { notifySuccess: false });
  async function showSelection() {
    const request = ++selectionSequence;
    const rows = schedules();
    const delivery = rows.find(row => row.id === selectedId) || (!rows.length ? recentDelivery : null);
    selectedDelivery = delivery;
    pendingCancellation = true;
    stack.update(rows, delivery?.id);
    $('#recent-delivery').hidden = Boolean(rows.length || !delivery);
    if (!rows.length && delivery) renderDelivery($('#current-delivery'), delivery);
    const previousId = form.elements.id.value;
    form.elements.id.value = delivery?.id || '';
    if (previousId !== form.elements.id.value) {
      form.dataset.requestId = crypto.randomUUID();
      for (const radio of form.querySelectorAll('[type=radio]')) radio.checked = false;
      $('.form-message', form).textContent = '';
    }
    const actions = configureDeliveryForm(form, delivery, state?.activeDelivery?.id, new Date(), pendingCancellation, blocked());
    $('#delivery-action-context').textContent = `${delivery ? `${delivery.code}: ` : ''}${actions.reason}`;
    renderDeliveryProgress($('[data-delivery-progress]'), delivery);
    const history = $('#delivery-history');
    history.replaceChildren(el('p', 'muted', delivery ? 'Loading trip history…' : 'Select a delivery to see its history.'));
    const loadHistory = async () => {
      if (!delivery) return;
      const key = `${delivery.id}:${delivery.updated_at}`;
      try {
        let logs = historyCache.get(key);
        if (!logs) {
          logs = await list('delivery_status_logs', { filters: [['eq', 'dispatch_id', delivery.id]], pageSize: 50, order: 'created_at', ascending: true });
          historyCache.set(key, logs);
          if (historyCache.size > 30) historyCache.delete(historyCache.keys().next().value);
        }
        if (request !== selectionSequence) return;
        renderTable(history, [
          { label: 'Recorded Status', sortKey: 'status', render: row => badge(row.status) },
          { label: 'Recorded at (Manila)', sortKey: 'created_at', render: row => dateTime(row.created_at) },
        ], logs.rows);
      } catch (error) {
        if (request !== selectionSequence) return;
        const notice = el('div', 'callout error-box', errorMessage(error));
        notice.append(button('Retry history', loadHistory));
        history.replaceChildren(notice);
      }
    };
    const mapKey = delivery ? JSON.stringify([delivery.id, delivery.pickup, delivery.destination, delivery.pickup_lat, delivery.pickup_lng, delivery.destination_lat, delivery.destination_lng]) : '';
    const mapTask = mapKey !== lastMapKey ? (lastMapKey = mapKey, map(delivery)) : Promise.resolve();
    const tripTruck = delivery ? { id: delivery.truck_id, code: delivery.truck_code, plate: delivery.plate } : state?.truck;
    void Promise.all([
      loadHistory(), mapTask,
      renderCoding(tripTruck, context.company, delivery, { isCurrent: () => request === selectionSequence }),
    ]).catch(error => { if (request === selectionSequence) toast(`Secondary trip information unavailable: ${errorMessage(error)}`, true); });
    await cancellation.update(delivery).then(pending => {
        if (request !== selectionSequence) return;
        pendingCancellation = pending;
        const latest = configureDeliveryForm(form, delivery, state?.activeDelivery?.id, new Date(), pending, blocked());
        $('#delivery-action-context').textContent = `${delivery ? `${delivery.code}: ` : ''}${latest.reason}`;
      });
  }
  async function refresh() {
    const request = ++refreshSequence;
    const next = await driverState();
    const previous = selectedDelivery;
    let closedStatus;
    if (previous && previous.id !== completedDeliveryId && ![next.activeDelivery, ...next.scheduled].some(row => row?.id === previous.id)) {
      try {
        const result = await list('dispatch_overview', { filters: [['eq', 'id', previous.id]], pageSize: 1 });
        closedStatus = result.rows[0]?.status;
      } catch { /* Keep the fallback notice when the previous trip cannot be read. */ }
    }
    let recent;
    if (!next.activeDelivery && !next.scheduled.length) {
      const result = await list('dispatch_overview', { filters: [['in', 'status', ['Delivered', 'Cancelled']]], pageSize: 1, order: 'updated_at' });
      recent = result.rows[0];
    }
    if (request !== refreshSequence || saving) return;
    const wasOutstanding = schedules().some(row => row.id === selectedId);
    state = next;
    recentDelivery = recent;
    const rows = schedules();
    if (!rows.some(row => row.id === selectedId)) {
      selectedId = state.delivery?.id;
      if (previous && wasOutstanding && previous.id !== completedDeliveryId) {
        const notice = $('#delivery-selection-notice');
        notice.classList.remove('delivery-completed');
        const outcome = closedStatus === 'Cancelled' ? 'was cancelled.' : closedStatus === 'Delivered' ? 'was delivered.' : 'is no longer in your outstanding deliveries. It may have been completed, cancelled, or reassigned.';
        notice.textContent = `${previous.code} ${outcome}${selectedId ? ` Now showing ${state.delivery.code}.` : ''}`;
        notice.hidden = false;
      }
    }
    historyCache.clear();
    await showSelection();
    void records.refresh().catch(() => {});
  }
  await liveUpdates(['dispatches', 'delivery_status_logs', 'trucks', 'coding_rules', 'driver_truck_assignments', 'cancellation_requests'], refresh);
}
