import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);
Chart.defaults.font.family = 'Poppins, Arial, sans-serif';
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
        borderColor: index ? '#171717' : '#d4af30',
        backgroundColor: index ? '#171717' : '#d4af30',
        borderWidth: 2,
        tension: 0.35,
        pointRadius: 3,
        borderRadius: type === 'bar' ? 4 : 0,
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
          border: { display: false, dash: [2, 4] },
          grid: { color: '#f0f0f2', drawTicks: false },
          ticks: { precision: 0, color: '#999', font: { size: 10 } },
        },
        x: { border: { display: false, dash: [2, 4] }, grid: { color: '#f4f4f5', drawTicks: false }, ticks: { color: '#999', font: { size: 11 } } },
      },
    },
  });
  instances.set(canvas, instance);
}
