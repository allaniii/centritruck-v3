import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);
const instances = new WeakMap();

export function chart(canvas, labels, series, type = 'line') {
  if (!canvas) return;
  instances.get(canvas)?.destroy();
  const instance = new Chart(canvas, {
    type,
    data: {
      labels,
      datasets: series.map((series, index) => ({
        label: series.label,
        data: series.data,
        borderColor: index ? '#171717' : '#c8a836',
        backgroundColor: index ? '#171717' : '#c8a836',
        borderWidth: 2,
        tension: 0.35,
        pointRadius: 3,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: { legend: { display: series.length > 1 }, tooltip: { enabled: true } },
      scales: {
        y: {
          beginAtZero: true,
          grid: { color: '#f3f3f5' },
          ticks: { precision: 0, color: '#999', font: { size: 10 } },
        },
        x: { grid: { display: false }, ticks: { color: '#999', font: { size: 10 } } },
      },
    },
  });
  instances.set(canvas, instance);
}
