import { el, button, badge, showDialog, handleForm, confirmAction, toast } from './ui.js';
import { list, command, exportRows } from '../services/api.js';
import { dateTime, errorMessage } from '../utils/format.js';

export const cancellationDraftKey = (id, owner = '') => `centritruck:draft:cancellation-request:${owner}:${id}`;
export function cancellationRequest({ target, decisionTarget, trigger, getDelivery, refresh, company, returnFocus }) {
  let sequence = 0, pending = false, loading = false;
  const announcedDecisions = new Set();
  const dismissedDecisions = new Set();
  let renderedDecisionKey;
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
      const reports = await exportRows('report_overview', { filters: [['eq', 'truck_id', trip.truck_id], ['neq', 'status', 'Resolved']] });
      form.reset();
      form.dataset.requestId = crypto.randomUUID();
      form.querySelector('.form-message').textContent = '';
      form.elements.report_id.replaceChildren(new Option('Create a new maintenance report', ''));
      reports.forEach(row => form.elements.report_id.add(new Option(`${row.code} · ${row.category} · ${row.status}`, row.id)));
      dialog.querySelector('#cancellation-trip').textContent = `${trip.code} · ${trip.truck_code} · ${trip.pickup} → ${trip.destination}`;
      wording();
      showDialog(dialog);
    } catch (error) { toast(errorMessage(error), true); }
    finally { trigger.disabled = false; }
  };
  let redirected = false;
  handleForm(form, async (data, key) => {
    redirected = false;
    if (data.reason === 'Maintenance / vehicle problem' && !data.report_id) {
      sessionStorage.setItem(cancellationDraftKey(trip.id, trip.driver_id), JSON.stringify({ explanation: data.explanation, owner: trip.driver_id, savedAt: Date.now() }));
      location.assign(`maintenance.html?cancel_dispatch=${encodeURIComponent(trip.id)}`);
      redirected = true;
      return;
    }
    await command('cancellation_request', { dispatch_id: trip.id, expected_truck_id: trip.truck_id, reason: data.reason, explanation: data.explanation,
      ...(data.reason === 'Maintenance / vehicle problem' ? { report_id: data.report_id } : {}) }, key);
    dialog.close();
    toast('Cancellation requested. Awaiting administrator review.', false, 'success');
  }, async () => { if (!redirected) await refresh(); }, { notifySuccess: false });

  async function updateDecision(delivery, request) {
    if (!decisionTarget) return;
    try {
      const { rows } = await list('cancellation_requests', {
        filters: [['in', 'status', ['Approved', 'Declined']]], order: 'decided_at', pageSize: 1,
      });
      if (request !== sequence) return;
      decisionTarget.querySelector('.decision-load-error')?.remove();
      if (!rows.length) {
        decisionTarget.hidden = true;
        decisionTarget.replaceChildren();
        renderedDecisionKey = null;
        return;
      }
      const decision = rows[0];
      const approved = decision.status === 'Approved';
      const announcementKey = `cancellation-decision:${decision.id}:${decision.status}:${decision.decided_at}`;
      const dismissalKey = `dismissed-cancellation:${decision.driver_id || decision.id}`;
      let dismissed = dismissedDecisions.has(announcementKey);
      try { dismissed ||= localStorage.getItem(dismissalKey) === announcementKey; } catch { /* In-memory dismissal still works when storage is blocked. */ }
      if (dismissed) {
        decisionTarget.hidden = true;
        decisionTarget.replaceChildren();
        renderedDecisionKey = null;
        return;
      }
      if (renderedDecisionKey !== announcementKey) {
        decisionTarget.replaceChildren();
        decisionTarget.classList.toggle('cancellation-approved', approved);
        const header = el('div', 'decision-heading');
        const copy = el('div', 'decision-copy');
        copy.append(el('strong', '', `${decision.dispatch_code} · Cancellation ${decision.status.toLowerCase()}`),
          el('p', '', approved ? 'You no longer need to complete this delivery.' : 'Review the admin note before continuing.'));
        if (approved && decision.vehicle_disposition === 'Out of Service') copy.append(el('p', '', 'Vehicle unavailable pending assessment. Follow the admin instructions before using this truck.'));
        const detail = el('div', 'decision-details');
        detail.id = `${decisionTarget.id}-details`;
        detail.hidden = true;
        detail.append(el('p', '', `${decision.pickup || ''} → ${decision.destination || ''} · ${decision.truck_code || ''} ${decision.plate || ''}`),
          el('p', '', `Reason: ${decision.reason || ''}${decision.explanation ? ` — ${decision.explanation}` : ''}`),
          el('small', 'muted', dateTime(decision.decided_at)));
        if (decision.decision_note) detail.append(el('p', '', `Admin note: ${decision.decision_note}`));
        if (decision.vehicle_disposition) detail.append(el('p', '', `Vehicle: ${decision.vehicle_disposition}. ${decision.vehicle_note || ''}`));
        detail.append(el('p', 'muted decision-selection'), el('p', 'muted', 'The full request remains available in Notifications.'));
        const actions = el('div', 'decision-actions');
        const expand = el('button', 'button', 'View details');
        expand.type = 'button';
        expand.setAttribute('aria-expanded', 'false');
        expand.setAttribute('aria-controls', detail.id);
        expand.onclick = () => {
          detail.hidden = !detail.hidden;
          expand.textContent = detail.hidden ? 'View details' : 'Hide details';
          expand.setAttribute('aria-expanded', String(!detail.hidden));
        };
        const dismiss = el('button', 'button', 'Dismiss');
        dismiss.type = 'button';
        dismiss.setAttribute('aria-label', `Dismiss cancellation confirmation for ${decision.dispatch_code}`);
        dismiss.onclick = () => {
          dismissedDecisions.add(announcementKey);
          try { localStorage.setItem(dismissalKey, announcementKey); }
          catch { toast('Dismissed for this visit. Your browser could not remember this preference.'); }
          decisionTarget.hidden = true;
          decisionTarget.replaceChildren();
          decisionTarget.classList.remove('cancellation-approved');
          renderedDecisionKey = null;
          returnFocus?.focus();
        };
        actions.append(expand, dismiss);
        header.append(copy, actions);
        decisionTarget.append(header, detail);
        renderedDecisionKey = announcementKey;
      }
      const selection = decisionTarget.querySelector('.decision-selection');
      selection.textContent = delivery && delivery.id !== decision.dispatch_id ? `Currently viewing ${delivery.code}.` : '';
      selection.hidden = !selection.textContent;
      decisionTarget.hidden = false;
      if (!announcedDecisions.has(announcementKey)) {
        announcedDecisions.add(announcementKey);
        let seen = false;
        try { seen = sessionStorage.getItem(announcementKey) === 'seen'; sessionStorage.setItem(announcementKey, 'seen'); } catch { /* Confirm once per page when storage is unavailable. */ }
        if (!seen) toast(`${decision.dispatch_code}: your cancellation request was ${decision.status.toLowerCase()}.`, false, approved ? 'success' : '');
      }
    } catch (error) {
      if (request !== sequence) return;
      decisionTarget.querySelector('.decision-load-error')?.remove();
      const errorNotice = el('div', 'decision-load-error');
      errorNotice.append(el('p', '', `Latest cancellation decision unavailable. ${errorMessage(error)}`), button('Retry', refresh));
      decisionTarget.append(errorNotice);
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
        if (current.vehicle_disposition) details.append(el('p', '', `Vehicle: ${current.vehicle_disposition}. ${current.vehicle_note || ''}`));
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
          if (rows.length === 20) {
            const all = el('a', 'button', 'Browse full request history'); all.href = '#trip-request-history';
            all.onclick = () => { const panel = document.querySelector('#trip-request-history > details'); if (panel) panel.open = true; };
            target.append(all);
          }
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
      void decisionTask;
    }
  }
  return { update };
}
