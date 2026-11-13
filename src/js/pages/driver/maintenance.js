import { startPage } from '../../app.js';
import {
  $,
  el,
  button,
  badge,
  details,
  handleForm,
  showDialog,
  setText,
  toast,
} from '../../components/ui.js';
import { dataTable } from '../../components/table.js';
import { driverState } from '../../services/driver.js';
import { command, list } from '../../services/api.js';
import { cancellationDraftKey } from '../../components/cancellation-request.js';
import { requireClient } from '../../lib/supabase-client.js';
import { uploadImage, validateImage } from '../../services/uploads.js';
import { liveUpdates } from '../../services/realtime.js';
import { dateTime, errorMessage } from '../../utils/format.js';
import { reportPriority } from '../../components/maintenance-workflow.js';
const context = await startPage();
if (context) {
  const form = $('#report-form');
  let uploadedPath = null;
  let uploadedFile = null;
  let previewUrl;
  const cancellationId = new URLSearchParams(location.search).get('cancel_dispatch');
  let cancellationTrip, cancellationExplanation = '';
  if (cancellationId) {
    cancellationTrip = (await list('dispatch_overview', { filters: [['eq', 'id', cancellationId]], pageSize: 1 })).rows[0];
    if (!cancellationTrip || ['Delivered', 'Cancelled'].includes(cancellationTrip.status)) {
      for (const field of form.elements) field.disabled = true;
      throw new Error('This delivery is no longer available for a cancellation request. Return to Delivery Status.');
    }
    try { cancellationExplanation = JSON.parse(sessionStorage.getItem(cancellationDraftKey(cancellationId)) || '{}').explanation || ''; } catch { /* The driver can enter the explanation again. */ }
    form.elements.description.value = cancellationExplanation;
    form.elements.location.value = `${cancellationTrip.pickup} → ${cancellationTrip.destination}`;
    form.querySelector('[type=submit]').textContent = 'Submit Report & Request Cancellation';
    const notice = el('div', 'callout');
    notice.append(el('strong', '', `Cancellation request · ${cancellationTrip.code}`), el('p', '', 'This submits a maintenance report and a cancellation request together. An administrator must approve cancellation.'));
    const back = el('a', 'button', 'Back to Delivery'); back.href = 'delivery-status.html'; notice.append(back);
    form.prepend(notice);
  }
  setText(
    '#company-contact',
    [context.company.name, context.company.phone, context.company.email]
      .filter(Boolean)
      .join(' · '),
  );
  if (context.company.phone) {
    $('#contact-owner').hidden = false;
    $('#contact-owner').href = `tel:${context.company.phone.replace(/[^+\d]/g, '')}`;
  }
  form.elements.image.addEventListener('change', () => {
    const file = form.elements.image.files[0];
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    $('#image-preview').hidden = true;
    try {
      validateImage(file);
      if (file) {
        previewUrl = URL.createObjectURL(file);
        $('#image-preview').src = previewUrl;
        $('#image-preview').hidden = false;
      }
      setText('#upload-status', '');
    } catch (error) {
      setText('#upload-status', error.message);
      form.elements.image.value = '';
    }
  });
  const table = dataTable($('#report-history'), {
    table: 'report_overview',
    columns: [
      {
        label: 'Issue',
        render: (r) => {
          const n = el('div');
          n.append(
            el('strong', '', r.category),
            el('p', 'muted', r.description),
            el('small', '', r.action_taken),
          );
          return n;
        },
      },
      { label: 'Truck', key: 'truck_code' },
      { label: 'Priority', render: reportPriority },
      { label: 'Submitted', sortKey: 'created_at', render: (r) => dateTime(r.created_at) },
      { label: 'Status', sortKey: 'status', render: (r) => badge(r.status) },
      {
        label: 'Photo',
        render: (r) =>
          r.image_path
            ? button('View', async () => {
                const { data, error } = await requireClient()
                  .storage.from('maintenance-images')
                  .createSignedUrl(r.image_path, 60);
                if (error) throw error;
                const dialog = el('dialog', 'dialog');
                const body = el('div', 'dialog-body');
                const image = el('img');
                image.src = data.signedUrl;
                image.alt = r.description;
                body.append(
                  image,
                  button('Close', () => dialog.close()),
                );
                dialog.append(body);
                document.body.append(dialog);
                dialog.addEventListener('close', () => {
                  document.body.classList.remove('locked');
                  dialog.remove();
                });
                showDialog(dialog);
              })
            : '—',
      },
    ],
  });
  handleForm(
    form,
    async (data, id) => {
      const file = form.elements.image.files[0];
      if (!file) throw new Error('Attach a photo before submitting your maintenance report.');
      validateImage(file);
      if (uploadedPath && uploadedFile !== file) {
        await requireClient().storage.from('maintenance-images').remove([uploadedPath]);
        uploadedPath = null;
      }
      if (file && !uploadedPath) {
        setText('#upload-status', 'Uploading 0%');
        uploadedPath = await uploadImage(file, (value) =>
          setText('#upload-status', `Uploading ${value}%`),
        );
        uploadedFile = file;
      }
      setText('#upload-status', uploadedPath ? 'Photo uploaded. Saving report…' : 'Saving report…');
      // Preserve the image path and request ID on uncertain failures. A retry cannot duplicate
      // the report; linked images cannot be removed by Storage policies.
      await command(
        cancellationTrip ? 'cancellation_request' : 'report',
        {
          ...(cancellationTrip ? { dispatch_id: cancellationTrip.id, reason: 'Maintenance / vehicle problem', explanation: data.description } : {}),
          category: data.category,
          description: data.description,
          location: data.location,
          image_path: uploadedPath,
        },
        id,
      );
    },
    async () => {
      if (cancellationTrip) {
        try { sessionStorage.removeItem(cancellationDraftKey(cancellationId)); } catch { /* Submission is already saved. */ }
        location.assign(`delivery-status.html?cancel_requested=${encodeURIComponent(cancellationTrip.id)}`);
        return;
      }
      form.reset();
      uploadedPath = null;
      uploadedFile = null;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      $('#image-preview').hidden = true;
      setText('#upload-status', 'Report submitted');
      await refresh();
    },
  );
  async function refresh() {
    const state = await driverState();
    details($('#report-vehicle'), [
      ['Truck', cancellationTrip ? `${cancellationTrip.truck_code} · ${cancellationTrip.plate}` : state.truck ? `${state.truck.code} · ${state.truck.plate}` : 'No truck assigned'],
      ['Driver', context.profile.full_name],
    ]);
    form.querySelector('[type=submit]').disabled = !cancellationTrip && !state.truck;
    await table.load();
  }
  await liveUpdates(['maintenance_reports', 'driver_truck_assignments'], refresh);
}
