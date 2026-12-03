import { startPage } from '../../app.js';
import { setTouchSuggestions } from '../../components/touch-controls.js';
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
import { loadMaintenanceReportPage, reportProgress } from '../../services/maintenance.js';
import { cancellationDraftKey } from '../../components/cancellation-request.js';
import { requireClient } from '../../lib/supabase-client.js';
import { uploadImage, uploadPath, validateImage } from '../../services/uploads.js';
import { formDraft } from '../../services/form-draft.js';
import { liveUpdates } from '../../services/realtime.js';
import { dateTime, errorMessage } from '../../utils/format.js';
import { compressPhoto, maxOriginalPhotoMegabytes } from '../../utils/photo-compression.js';
import { reportPriority } from '../../components/maintenance-workflow.js';
const context = await startPage();
if (context) {
  const form = $('#report-form');
  const imageInput = form.elements.image;
  const preview = $('#image-preview');
  let uploadedPath = null;
  let preparedPhoto = null;
  let uploadConfirmed = false;
  let previewUrl;
  const cancellationId = new URLSearchParams(location.search).get('cancel_dispatch');
  let cancellationTrip, cancellationExplanation = '';
  if (cancellationId) {
    cancellationTrip = (await list('dispatch_overview', { filters: [['eq', 'id', cancellationId]], pageSize: 1 })).rows[0];
    if (!cancellationTrip || ['Delivered', 'Cancelled'].includes(cancellationTrip.status)) {
      for (const field of form.elements) field.disabled = true;
      throw new Error('This delivery is no longer available for a cancellation request. Return to Delivery Status.');
    }
    try {
      const saved = JSON.parse(sessionStorage.getItem(cancellationDraftKey(cancellationId, context.profile.id)) || '{}');
      if (saved.owner === context.profile.id && Date.now() - saved.savedAt < 86400000) cancellationExplanation = saved.explanation || '';
    } catch { /* The driver can enter the explanation again. */ }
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
  const progressNotice = $('#report-progress-notice');
  const table = dataTable($('#report-history'), {
    table: 'report_overview',
    loadRows: loadMaintenanceReportPage,
    onRows: rows => { progressNotice.hidden = !rows.some(row => row.serviceLookupFailed); },
    columns: [
      {
        label: 'Issue and progress',
        render: row => {
          const [stage, update] = reportProgress(row);
          const issue = el('div', 'submitted-report-issue');
          const progress = el('div', 'submitted-report-progress');
          progress.append(badge(stage));
          if (update) progress.append(el('small', 'muted', update));
          issue.append(el('strong', '', row.category), progress, el('p', 'muted', row.description));
          if (row.action_taken) issue.append(el('small', '', row.action_taken));
          return issue;
        },
      },
      { label: 'Truck', key: 'truck_code' },
      { label: 'Priority', render: reportPriority },
      { label: 'Submitted', sortKey: 'created_at', render: (r) => dateTime(r.created_at) },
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
  progressNotice.append(button('Retry service updates', async () => {
    progressNotice.hidden = true;
    await table.load();
    (progressNotice.hidden ? $('#report-history .table-wrap') : progressNotice.querySelector('button'))?.focus();
  }));
  handleForm(
    form,
    async (data, id) => {
      const file = imageInput.files[0];
      if (!file && !uploadConfirmed) throw new Error('Attach a photo before submitting your maintenance report.');
      if (file && !uploadConfirmed) {
        if (!preparedPhoto) {
          setText('#upload-status', 'Preparing photo…');
          try {
            validateImage(file, maxOriginalPhotoMegabytes);
            await preview.decode().catch(() => {
              throw new Error('This photo could not be opened. Choose another image.');
            });
            const photo = await compressPhoto(file, preview);
            validateImage(photo);
            preparedPhoto = photo;
          } finally {
            setText('#upload-status', '');
          }
        }
        uploadedPath ||= uploadPath(context.profile.id, preparedPhoto);
        setText('#upload-status', 'Uploading 0%');
        draft.save({ imagePath: uploadedPath });
        try {
          await uploadImage(preparedPhoto, value => setText('#upload-status', `Uploading ${value}%`), uploadedPath);
        } catch (error) {
          setText('#upload-status', '');
          throw error;
        }
        uploadConfirmed = true;
      }
      setText('#upload-status', uploadedPath ? 'Photo uploaded. Saving report…' : 'Saving report…');
      // Preserve the image path and request ID on uncertain failures. A retry cannot duplicate
      // the report; linked images cannot be removed by Storage policies.
      await command(
        cancellationTrip ? 'cancellation_request' : 'report',
        {
          ...(cancellationTrip ? { dispatch_id: cancellationTrip.id, reason: 'Maintenance / vehicle problem', explanation: data.description } : {}),
          category: data.category,
          expected_truck_id: cancellationTrip?.truck_id || reportTruck?.id,
          description: data.description,
          location: data.location,
          image_path: uploadedPath,
        },
        id,
      );
    },
    async () => {
      if (cancellationTrip) {
        try { sessionStorage.removeItem(cancellationDraftKey(cancellationId, context.profile.id)); } catch { /* Submission is already saved. */ }
        location.assign(`delivery-status.html?cancel_requested=${encodeURIComponent(cancellationTrip.id)}`);
        return;
      }
      form.reset();
      uploadedPath = null;
      preparedPhoto = null;
      uploadConfirmed = false;
      imageInput.required = true;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = null;
      preview.removeAttribute('src');
      preview.hidden = true;
      setText('#upload-status', 'Report submitted');
      await refresh();
    },
  );
  let initialState = await driverState();
  const suggestedTrip = initialState.activeDelivery || initialState.delivery;
  if (suggestedTrip) setTouchSuggestions(form.elements.location, [suggestedTrip.pickup, suggestedTrip.destination, `${suggestedTrip.pickup} → ${suggestedTrip.destination}`]);
  const reportTruck = initialState.truck;
  const draft = formDraft(form, {
    owner: context.profile.id, scope: cancellationId ? `cancellation-report:${cancellationId}` : `maintenance-report:${reportTruck?.id || 'unassigned'}`,
    fields: ['category', 'description', 'location'],
    restored: async extra => {
      if (!extra.imagePath?.startsWith(`${context.profile.id}/`)) return;
      const { data, error } = await requireClient().storage.from('maintenance-images').createSignedUrl(extra.imagePath, 60);
      if (imageInput.files[0]) return;
      if (!error && data?.signedUrl) {
        uploadedPath = extra.imagePath; uploadConfirmed = true;
        imageInput.required = false;
        preview.src = data.signedUrl;
        preview.hidden = false;
        setText('#upload-status', 'Uploaded draft photo restored. Review the report before submitting.');
      } else setText('#upload-status', 'Text restored. Attach the photo again before submitting.');
    },
  });
  imageInput.addEventListener('change', () => {
    const file = imageInput.files[0];
    uploadedPath = null;
    preparedPhoto = null;
    uploadConfirmed = false;
    imageInput.required = true;
    draft.save({ imagePath: null });
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    preview.removeAttribute('src');
    preview.hidden = true;
    setText('#upload-status', '');
    try {
      validateImage(file, maxOriginalPhotoMegabytes);
      if (!file) return;
      previewUrl = URL.createObjectURL(file);
      preview.src = previewUrl;
      preview.hidden = false;
    } catch (error) {
      setText('#upload-status', errorMessage(error));
      imageInput.value = '';
    }
  });
  async function refresh() {
    const state = initialState || await driverState(); initialState = null;
    const changed = !cancellationTrip && (state.truck?.id || null) !== (reportTruck?.id || null);
    form.dataset.blockedReason = changed ? 'Your truck assignment changed. Reload to review the report for the current truck. Your earlier vehicle draft is retained.' : (!cancellationTrip && !reportTruck ? 'No truck assigned. Contact the administrator.' : '');
    if (changed && !$('#report-assignment-change')) {
      const notice = el('div', 'callout error-box'); notice.id = 'report-assignment-change'; notice.setAttribute('role', 'alert');
      notice.append(el('p', '', form.dataset.blockedReason), button('Reload report form', () => location.reload()));
      form.prepend(notice);
    }
    details($('#report-vehicle'), [
      ['Truck', cancellationTrip ? `${cancellationTrip.truck_code} · ${cancellationTrip.plate}` : reportTruck ? `${reportTruck.code} · ${reportTruck.plate}` : 'No truck assigned'],
      ['Driver', context.profile.full_name],
    ]);
    form.querySelector('[type=submit]').disabled = Boolean(form.dataset.blockedReason);
    await table.load();
  }
  await liveUpdates(['maintenance_reports', 'maintenance_schedules', 'driver_truck_assignments'], refresh);
}
