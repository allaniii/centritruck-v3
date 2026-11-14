import { el, button, badge, showDialog, handleForm, confirmAction, toast } from './ui.js';
import { list, command } from '../services/api.js';
import { dateTime, errorMessage } from '../utils/format.js';

export const cancellationDraftKey = id => `cancellation-report:${id}`;
export function cancellationRequest({ target, decisionTarget, trigger, getDelivery, refresh, company }) {
  let sequence = 0, pending = false, loading = false;
  const announcedDecisions = new Set();
  const dialog = el('dialog', 'dialog');
  dialog.setAttribute('aria-labelledby', 'cancellation-title');
  dialog.innerHTML = `<div class="dialog-head"><h2 id="cancellation-title">Request Cancellation</h2><button type="button" class="icon-button" aria-label="Close request">×</button></div>
    <div class="dialog-body"><p id="cancellation-trip" class="muted"></p><form id="cancellation-form">
      <div class="form-grid"><label class="full">Reason<select name="reason" required>
        <option>Maintenance / vehicle problem</option><option>Blocked route</option><option>Customer unavailable</option><option>Personal emergency</option><option>Other</option>
      </select></label><label class="full">What prevents you from completing this delivery?<textarea name="explanation" minlength="5" maxlength="4000" required></textarea></label>
      <label class="full" id="cancellation-report-choice">Maintenance report<select name="report_id"><option value="">Create a new maintenance report</option></select></label></div>
      <p class="muted">An administrator must approve this request before the delivery is cancelled.</p><p class="form-message" role="alert"></p>
      <div class="dialog-footer"><button type="submit" class="button primary">Continue to Maintenance Report</button></div>
    </form></div>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form');
  const submit = form.querySelector('[type="submit"]');
  let trip;
  const wording = () => {
    const maintenance = form.elements.reason.value === 'Maintenance / vehicle problem';
    dialog.querySelector('#cancellation-report-choice').hidden = !maintenance;
    submit.textContent = maintenance && !form.elements.report_id.value ? 'Continue to Maintenance Report' : 'Submit Request';
  };
  form.addEventListener('change', wording);
  dialog.querySelector('.icon-button').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { document.body.classList.remove('locked'); trigger.focus(); });
  trigger.onclick = async () => {
    if (loading || pending) return;
    trip = getDelivery();
    if (!trip || ['Delivered', 'Cancelled'].includes(trip.status)) return;
    trigger.disabled = true;
    try {
      const reports = await list('report_overview', { filters: [['eq', 'truck_id', trip.truck_id], ['neq', 'status', 'Resolved']], pageSize: 500 });
      form.reset();
      form.dataset.requestId = crypto.randomUUID();
      form.querySelector('.form-message').textContent = '';
      form.elements.report_id.replaceChildren(new Option('Create a new maintenance report', ''));
      reports.rows.forEach(row => form.elements.report_id.add(new Option(`${row.code} · ${row.category} · ${row.status}`, row.id)));
      dialog.querySelector('#cancellation-trip').textContent = `${trip.code} · ${trip.truck_code} · ${trip.pickup} → ${trip.destination}`;
      wording();
      showDialog(dialog);
    } catch (error) { toast(errorMessage(error), true); }
    finally { trigger.disabled = false; }
  };
  handleForm(form, async (data, key) => {
    if (data.reason === 'Maintenance / vehicle problem' && !data.report_id) {
      sessionStorage.setItem(cancellationDraftKey(trip.id), JSON.stringify({ explanation: data.explanation }));
      location.assign(`maintenance.html?cancel_dispatch=${encodeURIComponent(trip.id)}`);
      return;
    }
    await command('cancellation_request', { dispatch_id: trip.id, reason: data.reason, explanation: data.explanation,
      ...(data.reason === 'Maintenance / vehicle problem' ? { report_id: data.report_id } : {}) }, key);
    dialog.close();
    toast('Cancellation requested. Awaiting administrator review.', false, 'success');
    await refresh();
  }, () => {}, { notifySuccess: false });

  async function updateDecision(delivery, request) {
    if (!decisionTarget) return;
    decisionTarget.hidden = true;
    decisionTarget.replaceChildren();
    decisionTarget.classList.remove('cancellation-approved');
    try {
      const { rows } = await list('cancellation_requests', {
        filters: [['in', 'status', ['Approved', 'Declined']]], order: 'decided_at', pageSize: 1,
      });
      if (request !== sequence || !rows.length) return;
      const decision = rows[0];
      const approved = decision.status === 'Approved';
      decisionTarget.classList.toggle('cancellation-approved', approved);
      decisionTarget.append(
        el('strong', '', `Your cancellation request was ${decision.status.toLowerCase()}`),
        el('p', '', `${decision.dispatch_code} · ${approved ? 'This delivery is cancelled. You no longer need to complete it.' : 'Your request was declined. Review the admin note below.'}`),
        el('p', '', `${decision.pickup || ''} → ${decision.destination || ''} · ${decision.truck_code || ''} ${decision.plate || ''}`),
        el('p', '', `Reason: ${decision.reason || ''}${decision.explanation ? ` — ${decision.explanation}` : ''}`),
        el('small', 'muted', dateTime(decision.decided_at)),
      );
      if (decision.decision_note) decisionTarget.append(el('p', '', `Admin note: ${decision.decision_note}`));
      if (delivery && delivery.id !== decision.dispatch_id) {
        decisionTarget.append(el('p', 'muted', `The controls below are for ${delivery.code}, a different delivery.`));
      }
      decisionTarget.hidden = false;
      const announcementKey = `cancellation-decision:${decision.id}:${decision.status}:${decision.decided_at}`;
      if (!announcedDecisions.has(announcementKey)) {
        announcedDecisions.add(announcementKey);
        let seen = false;
        try { seen = sessionStorage.getItem(announcementKey) === 'seen'; sessionStorage.setItem(announcementKey, 'seen'); } catch { /* Confirm once per page when storage is unavailable. */ }
        if (!seen) toast(`${decision.dispatch_code}: your cancellation request was ${decision.status.toLowerCase()}.`, false, approved ? 'success' : '');
      }
    } catch (error) {
      if (request !== sequence) return;
      decisionTarget.replaceChildren(el('p', '', `Latest cancellation decision unavailable. ${errorMessage(error)}`), button('Retry', refresh));
      decisionTarget.hidden = false;
    }
  }
  async function update(delivery) {
    const request = ++sequence;
    const decisionTask = updateDecision(delivery, request);
    pending = false;
    loading = true;
    trigger.disabled = true;
    target.replaceChildren();
    if (!delivery) { loading = false; await decisionTask; return false; }
    try {
      const { rows } = await list('cancellation_requests', { filters: [['eq', 'dispatch_id', delivery.id]], order: 'created_at', pageSize: 20 });
      if (request !== sequence) return false;
      pending = rows.some(row => row.status === 'Pending');
      if (rows.length) {
        const current = rows[0];
        const panel = el('div', current.status === 'Pending' ? 'callout' : 'cancellation-result');
        panel.append(el('strong', '', `${delivery.code} · ${current.status === 'Pending' ? 'Cancellation requested · Awaiting admin review' : `Cancellation request · ${current.status}`}`));
        const details = el('details');
        details.append(el('summary', '', 'Request details'), el('p', '', `${current.reason}: ${current.explanation}`), el('small', 'muted', dateTime(current.created_at)));
        if (current.decision_note) details.append(el('p', '', current.decision_note));
        if (current.report_id) details.append(el('p', 'muted', 'Maintenance report linked.'));
        panel.append(details);
        if (pending) {
          const actions = el('div', 'actions');
          actions.append(button('Withdraw Request', async () => {
            if (!await confirmAction('Withdraw cancellation request?', `Keep ${delivery.code} available for delivery?`)) return;
            await command('cancellation_withdraw', { id: current.id });
            await refresh();
          }));
          if (company?.phone) { const contact = el('a', 'button', 'Contact Admin'); contact.href = `tel:${company.phone.replace(/[^+\d]/g, '')}`; actions.append(contact); }
          panel.append(actions);
        }
        target.append(panel);
        if (rows.length > 1) {
          const history = el('details', 'cancellation-history');
          history.append(el('summary', '', `Earlier requests for ${delivery.code}`));
          rows.slice(1).forEach(row => { const item = el('p'); item.append(badge(row.status), el('span', '', ` ${dateTime(row.created_at)} · ${row.reason} · ${row.decision_note || row.explanation}`)); history.append(item); });
          target.append(history);
        }
      }
      loading = false;
      trigger.disabled = pending || ['Delivered', 'Cancelled'].includes(delivery.status);
      return pending;
    } catch (error) {
      if (request !== sequence) return false;
      const notice = el('div', 'callout error-box', `Cancellation requests unavailable. ${errorMessage(error)}`);
      notice.append(button('Retry', refresh));
      target.replaceChildren(notice);
      // Keep cancellation and departure disabled until the pending state is known.
      return true;
    } finally {
      await decisionTask;
    }
  }
  return { update };
}
