import { el } from './ui.js';
import { activityDays, activityTimes } from '../utils/activity.js';

export function renderActivity(target, activity) {
  const grid = el('div', 'heatmap-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', 'Scheduled trip starts by weekday and four-hour interval, Manila time');
  grid.append(el('span'));
  activityDays.forEach(day => grid.append(el('span', 'heatmap-day', day)));
  const readout = el('p', 'heatmap-readout', 'Hover, tap or use arrow keys on a cell to see exact activity.');
  readout.setAttribute('aria-live', 'polite');
  const max = Math.max(1, ...activity.counts.flat());
  const cells = [];
  activity.counts.forEach((row, time) => {
    grid.append(el('span', 'heatmap-time', activityTimes[time]));
    row.forEach((count, day) => {
      const cell = el('button', 'heatmap-cell');
      cell.type = 'button';
      cell.dataset.level = count ? String(Math.ceil(count / max * 4)) : '0';
      const text = `${activityDays[day]}, ${activityTimes[time]} Manila: ${count} scheduled ${count === 1 ? 'trip' : 'trips'}.`;
      cell.setAttribute('aria-label', text);
      cell.setAttribute('aria-pressed', 'false');
      cell.title = text;
      cell.tabIndex = cells.length ? -1 : 0;
      const activate = () => {
        cells.forEach(item => { item.tabIndex = item === cell ? 0 : -1; item.setAttribute('aria-pressed', String(item === cell)); });
        readout.textContent = text;
      };
      cell.addEventListener('pointerenter', () => { readout.textContent = text; });
      cell.addEventListener('focus', activate);
      cell.addEventListener('click', activate);
      cell.addEventListener('keydown', event => {
        const index = time * 7 + day;
        const next = { ArrowRight: index + 1, ArrowLeft: index - 1, ArrowUp: index - 7, ArrowDown: index + 7, Home: time * 7, End: time * 7 + 6 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        cells[Math.max(0, Math.min(41, next))]?.focus();
      });
      cells.push(cell);
      grid.append(cell);
    });
  });
  const legend = el('div', 'heatmap-legend', 'Less');
  for (let level = 0; level < 5; level++) {
    const sample = el('span', 'heatmap-cell');
    sample.dataset.level = String(level);
    sample.setAttribute('aria-hidden', 'true');
    legend.append(sample);
  }
  legend.append(el('span', '', 'More'));
  const caption = el('p', 'heatmap-caption', `${activity.total} non-cancelled scheduled ${activity.total === 1 ? 'trip' : 'trips'} over ${activity.description}. Counts combine matching weekdays and time intervals.`);
  const focused = cells.length && target.contains(document.activeElement);
  target.replaceChildren(grid, legend, readout, caption);
  if (focused) cells[0].focus();
}
