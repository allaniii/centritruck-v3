import { Chart, registerables } from 'chart.js';
import { el } from './ui.js';
import { renderTable } from './table.js';
import { applyChartAppearance } from './chart-theme.js';
Chart.register(...registerables);
Chart.defaults.font.family = 'Poppins, Arial, sans-serif';
Chart.defaults.color = '#9ca3af';
const instances = new WeakMap();
const surfaces = new WeakMap();
const observedDocuments = new WeakSet();
const palette = ['#dfac43', '#a3e635', '#60a5fa', '#fbbf24'];

export function chart(canvas, labels, series, type = 'line') {
  if (!canvas) return;
  if (!observedDocuments.has(document)) {
    observedDocuments.add(document);
    document.addEventListener('centritruck:themechange', () => {
      Object.values(Chart.instances).forEach(current => {
        const surface = surfaces.get(current.canvas);
        if (!surface || current.canvas.ownerDocument !== document) return;
        applyChartAppearance(current, surface.series, document.documentElement.dataset.theme);
        const circular = ['doughnut', 'pie'].includes(current.config.type);
        surface.legend.querySelectorAll('.chart-dot').forEach((dot, index) => {
          dot.style.setProperty('--chart-color', circular ? current.data.datasets[0].backgroundColor[index] : current.data.datasets[index].borderColor);
        });
        current.update('none');
      });
    });
  }
  const circular = ['doughnut', 'pie'].includes(type);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const data = {
    labels,
    datasets: series.map((item, index) => ({
      label: item.label, data: item.data,
      borderColor: circular ? '#191a21' : item.color || palette[index % palette.length],
      backgroundColor: circular ? item.colors || palette : type === 'line' ? (item.fillColor || `${item.color || palette[index % palette.length]}26`) : item.color || palette[index % palette.length],
      borderWidth: circular ? 3 : 2,
      fill: type === 'line', tension: item.tension ?? 0.35,
      pointRadius: 3, pointHoverRadius: 8, pointHitRadius: 20,
      pointBackgroundColor: item.color || palette[index % palette.length],
      pointHoverBorderColor: '#f0c66c80', pointHoverBorderWidth: 5,
      borderRadius: type === 'bar' ? 5 : 0,
    })),
  };
  const options = {
    responsive: true, maintainAspectRatio: false,
    animation: reduced ? false : { duration: 300 },
    interaction: { mode: circular ? 'nearest' : 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: { enabled: true, backgroundColor: '#121318f5', titleColor: '#fff', bodyColor: '#fff', cornerRadius: 8, padding: 12, displayColors: true },
    },
    ...(circular ? { cutout: '72%' } : { scales: {
      y: { beginAtZero: true, border: { display: false }, grid: { color: '#272932', drawTicks: false }, ticks: { precision: 0, font: { size: 10 } } },
      x: { border: { display: false }, grid: { display: false }, ticks: { maxTicksLimit: 8, maxRotation: 0, font: { size: 10 } } },
    } }),
  };
  applyChartAppearance({ config: { type }, data, options }, series, document.documentElement.dataset.theme);
  let instance = instances.get(canvas);
  if (instance && instance.config.type === type) {
    instance.setActiveElements([]);
    instance.tooltip.setActiveElements([], { x: 0, y: 0 });
    instance.data = data;
    instance.options = options;
    instance.update(reduced ? 'none' : undefined);
  } else {
    instance?.destroy();
    instance = new Chart(canvas, { type, data, options });
    instances.set(canvas, instance);
  }
  let surface = surfaces.get(canvas);
  if (!surface) {
    const legend = el('div', 'chart-legend');
    legend.setAttribute('role', 'group');
    legend.setAttribute('aria-label', 'Chart visibility');
    const detail = el('details', 'chart-data');
    const records = el('div');
    detail.append(el('summary', '', 'View chart data'), records);
    const announcement = el('p', 'sr-only');
    announcement.setAttribute('aria-live', 'polite');
    canvas.parentElement.after(legend, detail);
    canvas.parentElement.append(announcement);
    canvas.tabIndex = 0;
    canvas.title = 'Use Left and Right arrow keys to explore values. Use Up and Down to switch series.';
    canvas.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const current = instances.get(canvas);
      if (!current?.data.labels.length) return;
      const visible = current.data.datasets.map((_, index) => index).filter((index) => current.isDatasetVisible(index));
      if (!visible.length) return;
      let datasetIndex = visible.includes(surface.datasetIndex) ? surface.datasetIndex : visible[0];
      let index = surface.index ?? -1;
      const length = current.data.labels.length;
      if (event.key === 'ArrowRight') index = (index + 1) % length;
      else if (event.key === 'ArrowLeft') index = (index <= 0 ? length : index) - 1;
      else if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = length - 1;
      else {
        const position = visible.indexOf(datasetIndex);
        datasetIndex = visible[(position + (event.key === 'ArrowDown' ? 1 : visible.length - 1)) % visible.length];
        index = Math.max(0, index);
      }
      index = Math.min(index, length - 1);
      surface.index = index; surface.datasetIndex = datasetIndex;
      const active = [{ datasetIndex, index }];
      current.setActiveElements(active);
      const element = current.getDatasetMeta(datasetIndex).data[index];
      current.tooltip.setActiveElements(active, element?.getCenterPoint() || { x: 0, y: 0 });
      current.update('none');
      announcement.textContent = current.data.labels[index] + ', ' + current.data.datasets[datasetIndex].label + ': ' + current.data.datasets[datasetIndex].data[index];
    });
    canvas.addEventListener('blur', () => {
      const current = instances.get(canvas);
      current?.setActiveElements([]);
      current?.tooltip.setActiveElements([], { x: 0, y: 0 });
      current?.update('none');
    });
    surface = { legend, detail, records, announcement };
    surfaces.set(canvas, surface);
  }
  surface.series = series;
  const legendFocus = surface.legend.contains(document.activeElement)
    ? [...surface.legend.children].indexOf(document.activeElement) : -1;
  surface.legend.replaceChildren();
  surface.legend.hidden = !circular && series.length < 2;
  const entries = circular ? labels : series.map((item) => item.label);
  entries.forEach((label, index) => {
    if (surface.legend.hidden) return;
    const toggle = el('button');
    toggle.type = 'button';
    const color = circular ? data.datasets[0].backgroundColor[index] : data.datasets[index].borderColor;
    const dot = el('span', 'chart-dot');
    dot.style.setProperty('--chart-color', color);
    toggle.append(dot, el('span', '', label));
    const visible = () => circular ? instance.getDataVisibility(index) : instance.isDatasetVisible(index);
    toggle.setAttribute('aria-pressed', String(visible()));
    toggle.addEventListener('click', () => {
      if (circular) instance.toggleDataVisibility(index);
      else instance.setDatasetVisibility(index, !visible());
      instance.update(reduced ? 'none' : undefined);
      toggle.setAttribute('aria-pressed', String(visible()));
    });
    surface.legend.append(toggle);
  });
  if (legendFocus >= 0) surface.legend.children[legendFocus]?.focus();
  renderTable(surface.records,
    [{ label: 'Period / status', key: 'label' }, ...series.map((item, index) => ({ label: item.label, key: 'series' + index }))],
    labels.map((label, index) => Object.fromEntries([['label', label], ...series.map((item, seriesIndex) => ['series' + seriesIndex, item.data[index]])])),
    'Exact chart values');
  canvas.textContent = labels.map((label, index) => label + ': ' + series.map((item) => item.label + ' ' + item.data[index]).join(', ')).join('; ');
  return instance;
}
