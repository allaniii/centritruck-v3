import { el } from './ui.js';
import { activityDays, activityTimes, activityLevel, activityLevels, activityDateLabel, activityDuration } from '../utils/activity.js';

export function heatmapLegend(unit, levels = activityLevels) {
  const legend = el('div', 'heatmap-legend');
  legend.setAttribute('aria-label', `${unit} per tile`);
  levels.forEach((label, level) => {
    const item = el('span', 'heatmap-legend-item');
    const sample = el('span', 'heatmap-cell');
    sample.dataset.level = String(level);
    sample.setAttribute('aria-hidden', 'true');
    item.append(sample, el('span', '', label));
    legend.append(item);
  });
  legend.append(el('span', '', unit));
  return legend;
}

export function renderActivity(target, activity) {
  const grid = el('div', 'heatmap-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', `${activity.scopeLabel ? `${activity.scopeLabel}: ` : ''}${activity.fleet ? 'Combined driver time' : 'Recorded time on trips'} by date and four-hour interval, Manila time`);
  grid.append(el('span'));
  activityDays.forEach((day, index) => {
    const header = el('span', 'heatmap-day');
    const dates = activity.dates[index];
    const label = el('span', 'heatmap-date');
    label.append(el('span', '', activityDateLabel(dates[0])));
    if (dates.length > 1) label.append(el('span', '', `–${activityDateLabel(dates.at(-1))}`));
    header.append(label, el('span', '', day));
    header.title = dates.join(', ');
    grid.append(header);
  });
  const readout = el('p', 'heatmap-readout', 'Hover, tap or use arrow keys on a cell to see exact activity.');
  readout.setAttribute('aria-live', 'polite');
  const cells = [];
  activity.minutes.forEach((row, time) => {
    grid.append(el('span', 'heatmap-time', activityTimes[time]));
    row.forEach((minutes, day) => {
      const cell = el('button', 'heatmap-cell');
      cell.type = 'button';
      cell.dataset.level = String(activityLevel(minutes));
      const dates = activity.dates[day];
      const dateLabel = dates.length === 1 ? activityDateLabel(dates[0]) : `${activityDateLabel(dates[0])}–${activityDateLabel(dates.at(-1))}`;
      const text = `${activity.scopeLabel ? `${activity.scopeLabel} · ` : ''}${dateLabel} (${activityDays[day]}), ${activityTimes[time]} Manila: ${activityDuration(minutes)} ${activity.fleet ? 'combined driver time.' : `on trip · ${Math.round(minutes / 240 * 100)}% of this 4-hour window.`}`;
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
  const legend = activity.fleet ? heatmapLegend('driver-hours', ['0', '≤1h', '≤2h', '≤3h', '>3h']) : heatmapLegend('on trip / 4h');
  const caption = el('p', 'heatmap-caption', `${activity.scopeLabel ? `${activity.scopeLabel} · ` : ''}${activityDuration(activity.totalMinutes)} ${activity.fleet ? 'combined driver time' : 'recorded on trips'} over ${activity.description}. ${activity.fleet ? 'Simultaneous trips by different drivers count separately. ' : ''}From departure until the trip closes; includes delivery stops. Active trips count through the last refresh.`);
  const focused = cells.length && target.contains(document.activeElement);
  target.replaceChildren(grid, legend, readout, caption);
  if (focused) cells[0].focus();
}
