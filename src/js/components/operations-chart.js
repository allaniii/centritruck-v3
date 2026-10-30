import { $, el, button } from './ui.js';
import { chart } from './charts.js';
import { exportRows } from '../services/api.js';
import { operationPeriod, aggregateOperations } from '../utils/operations.js';
import { errorMessage } from '../utils/format.js';
import { aggregateActivity } from '../utils/activity.js';
import { renderActivity } from './activity-heatmap.js';

export function operationsChart({ canvas, summary, label = 'Trips', loadRows = exportRows, renderChart = chart }) {
  const card = canvas.closest('.card');
  const heading = $('.card-head', card);
  const title = $('h2', heading);
  const originalTitle = title?.textContent;
  const heatmap = document.querySelector('#activity-heatmap');
  heading.classList.add('chart-header');
  const controls = el('div', 'period-controls');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Operations period');
  controls.setAttribute('aria-controls', [canvas.id, heatmap?.id].filter(Boolean).join(' '));
  const message = el('div', 'chart-error');
  message.setAttribute('role', 'alert');
  card.append(message);
  let selected = 'week';
  let weekly = [];
  let serverNow;
  let sequence = 0;
  summary.hidden = false;
  summary.classList.add('chart-summary');
  summary.setAttribute('aria-live', 'polite');
  const buttons = ['week', 'month', 'year'].map((period) => {
    const control = el('button', 'period-button', period[0].toUpperCase() + period.slice(1));
    control.type = 'button';
    control.setAttribute('aria-pressed', String(period === selected));
    control.addEventListener('click', () => { void load(period); });
    controls.append(control);
    return control;
  });
  (document.querySelector('#dashboard-period') || heading).append(controls);

  async function load(period = selected) {
    const request = ++sequence;
    controls.setAttribute('aria-busy', 'true');
    message.replaceChildren();
    try {
      const now = serverNow ? new Date(serverNow) : new Date();
      let range = operationPeriod(period, now);
      let rows;
      if (period === 'week' && !heatmap) {
        const totals = new Map(weekly.map((row) => [row.day, Number(row.trips)]));
        range.buckets.forEach((bucket) => { bucket.trips = totals.get(bucket.day) || 0; });
      } else {
        rows = await loadRows('dispatches', {
          select: 'starts_at', order: 'starts_at', ascending: true,
          filters: [['gte', 'starts_at', range.from], ['lt', 'starts_at', range.to], ['neq', 'status', 'Cancelled']],
        });
        range = aggregateOperations(rows, period, now);
      }
      if (request !== sequence) return;
      renderChart(canvas, range.buckets.map((bucket) => bucket.label), [{ label, data: range.buckets.map((bucket) => bucket.trips) }]);
      if (heatmap) renderActivity(heatmap, aggregateActivity(rows, period, now));
      selected = period;
      if (title) title.textContent = originalTitle.replace('Weekly', period === 'month' ? 'Monthly' : period === 'year' ? 'Yearly' : 'Weekly');
      buttons.forEach((control, index) => control.setAttribute('aria-pressed', String(['week', 'month', 'year'][index] === selected)));
      canvas.setAttribute('aria-label', `${label} scheduled over ${range.description}. Exact values are available below the chart.`);
      const total = range.buckets.reduce((sum, bucket) => sum + bucket.trips, 0);
      summary.textContent = `${total} non-cancelled ${total === 1 ? 'trip' : 'trips'} scheduled over ${range.description} (Manila time).`;
      const hint = $('#weekly-chart-label', card);
      if (hint) hint.textContent = `Your trips over ${range.description}`;
    } catch (error) {
      if (request !== sequence) return;
      if (heatmap && !heatmap.querySelector('.heatmap-grid')) {
        heatmap.replaceChildren(el('p', 'muted', 'Activity is unavailable. Use Retry on the operations chart to load it again.'));
      }
      const notice = el('div', 'callout error-box');
      notice.append(el('p', '', `Could not load ${period} data: ${errorMessage(error)} The selected chart is unchanged.`), button('Retry', () => load(period)));
      message.replaceChildren(notice);
    } finally {
      if (request === sequence) controls.removeAttribute('aria-busy');
    }
  }
  return { refresh(rows, now) { weekly = rows; serverNow = now; return load(); } };
}
