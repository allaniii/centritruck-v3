import { $, el, button } from './ui.js';
import { chart } from './charts.js';
import { exportRows } from '../services/api.js';
import { operationPeriod, aggregateOperations } from '../utils/operations.js';
import { errorMessage, localDay } from '../utils/format.js';

export function operationsChart({ canvas, summary, label = 'Completed trips', loadRows = exportRows, renderChart = chart }) {
  const card = canvas.closest('.card');
  const heading = $('.card-head', card);
  const title = $('h2', heading);
  if (title) title.textContent = 'Trip Report';
  heading.classList.add('chart-header');
  const filters = el('div', 'trip-report-filters');
  const controls = el('div', 'period-controls');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Trip report period');
  controls.setAttribute('aria-controls', canvas.id);
  const form = el('form', 'trip-custom-range');
  form.id = `${canvas.id || 'trip-report'}-dates`;
  form.hidden = true;
  const start = el('input'), end = el('input');
  [start, end].forEach(input => { input.type = 'date'; input.required = true; });
  const fromLabel = el('label', '', 'From'), toLabel = el('label', '', 'To');
  fromLabel.append(start); toLabel.append(end);
  const apply = el('button', 'button primary', 'Apply');
  apply.type = 'submit';
  form.append(fromLabel, toLabel, apply);
  filters.append(controls, form);
  heading.after(filters);
  const message = el('div', 'chart-error');
  message.setAttribute('role', 'alert');
  card.append(message);
  let selected = 'week';
  let selectedCustom;
  let serverNow;
  let sequence = 0;
  summary.hidden = false;
  summary.classList.add('chart-summary');
  summary.setAttribute('aria-live', 'polite');
  const periods = ['week', 'month', 'year', 'custom'];
  const buttons = periods.map((period) => {
    const control = el('button', 'period-button', period[0].toUpperCase() + period.slice(1));
    control.type = 'button';
    control.setAttribute('aria-pressed', String(period === selected));
    control.addEventListener('click', () => {
      if (period === 'custom') {
        form.hidden = !form.hidden;
        control.setAttribute('aria-expanded', String(!form.hidden));
        if (!form.hidden) start.focus();
      } else void load(period);
    });
    controls.append(control);
    return control;
  });
  buttons[3].setAttribute('aria-controls', form.id);
  buttons[3].setAttribute('aria-expanded', 'false');
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (form.reportValidity()) void load('custom', { from: start.value, to: end.value });
  });
  start.addEventListener('change', () => { end.min = start.value; });

  async function load(period = selected, custom = selectedCustom) {
    const request = ++sequence;
    filters.setAttribute('aria-busy', 'true');
    message.replaceChildren();
    try {
      const now = serverNow ? new Date(serverNow) : new Date();
      const range = operationPeriod(period, now, custom);
      const rows = await loadRows('dispatches', {
        select: 'completed_at,status', order: 'completed_at', ascending: true,
        filters: [['gte', 'completed_at', range.from], ['lt', 'completed_at', range.to], ['eq', 'status', 'Delivered']],
      });
      if (request !== sequence) return;
      const result = aggregateOperations(rows, period, now, custom);
      renderChart(canvas, result.buckets.map(bucket => bucket.label), [{ label, data: result.buckets.map(bucket => bucket.trips), tension: 0 }]);
      selected = period;
      selectedCustom = period === 'custom' ? { ...custom } : undefined;
      form.hidden = period !== 'custom';
      buttons[3].setAttribute('aria-expanded', String(!form.hidden));
      buttons.forEach((control, index) => control.setAttribute('aria-pressed', String(periods[index] === selected)));
      canvas.setAttribute('aria-label', `${label} over ${result.description}, grouped by ${result.granularity}. Exact values are available below the chart.`);
      const total = result.buckets.reduce((sum, bucket) => sum + bucket.trips, 0);
      summary.textContent = `${total} completed ${total === 1 ? 'trip' : 'trips'} over ${result.description} (Manila time).${result.granularity === 'month' ? ' Grouped by month.' : ''}`;
      const hint = $('#weekly-chart-label', card);
      if (hint) hint.textContent = `Completed trips by completion date · ${result.description} · Manila time.`;
    } catch (error) {
      if (request !== sequence) return;
      const notice = el('div', 'callout error-box');
      notice.append(el('p', '', `Could not load trip report: ${errorMessage(error)} The selected chart is unchanged.`), button('Retry', () => load(period, custom)));
      message.replaceChildren(notice);
    } finally {
      if (request === sequence) filters.removeAttribute('aria-busy');
    }
  }
  return {
    refresh(now) {
      serverNow = now;
      const today = localDay(now || new Date());
      start.max = end.max = today;
      if (!start.value) {
        const week = operationPeriod('week', new Date(now || Date.now()));
        start.value = week.buckets[0].day;
        end.value = today;
        end.min = start.value;
      }
      return load();
    },
  };
}
