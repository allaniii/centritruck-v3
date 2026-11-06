import { el, button } from './ui.js';
import { exportRows } from '../services/api.js';
import { errorMessage } from '../utils/format.js';
import { operationPeriod } from '../utils/operations.js';
import { aggregateActivity } from '../utils/activity.js';
import { renderActivity } from './activity-heatmap.js';

export function drivingActivity(target, {
  loadRows = exportRows,
  driverSelect,
  loadDrivers = () => loadRows('driver_overview', { select: 'id,full_name,active', order: 'full_name', ascending: true }),
} = {}) {
  const content = el('div', 'activity-content');
  const message = el('div', 'activity-error');
  message.setAttribute('role', 'alert');
  content.append(el('p', 'muted', 'Loading activity…'));
  target.replaceChildren(content, message);
  let sequence = 0;
  let serverNow;
  let drivers = [];
  let selectedDriver = '';
  let appliedDriver = '';
  driverSelect?.addEventListener('change', () => {
    selectedDriver = driverSelect.value;
    void refresh(serverNow, false);
  });
  function renderDrivers(rows, selected) {
    const all = el('option', '', 'All drivers');
    all.value = '';
    const options = [all, ...rows.map(driver => {
      const option = el('option', '', `${driver.full_name}${driver.active === false ? ' (Archived)' : ''}`);
      option.value = driver.id;
      return option;
    })];
    if (selected && !rows.some(driver => driver.id === selected)) {
      const option = el('option', '', drivers.find(driver => driver.id === selected)?.full_name || 'Selected driver');
      option.value = selected;
      options.push(option);
    }
    driverSelect.replaceChildren(...options);
    options.find(option => option.value === selected).selected = true;
  }
  async function refresh(now = serverNow, reloadDrivers = true) {
    serverNow = now;
    const instant = now ? new Date(now) : new Date();
    const range = operationPeriod('week', instant);
    const request = ++sequence;
    const driver = selectedDriver;
    target.setAttribute('aria-busy', 'true');
    message.replaceChildren();
    try {
      const options = {
        select: 'driver_id,departed_at,completed_at,status', order: 'departed_at', ascending: true,
      };
      const driverFilters = driver ? [['eq', 'driver_id', driver]] : [];
      // Include trips that departed before this week but overlap its first day.
      const [roster, finished, ongoing] = await Promise.all([
        driverSelect && reloadDrivers ? loadDrivers() : drivers,
        loadRows('dispatches', { ...options, filters: [...driverFilters, ['lt', 'departed_at', range.to], ['gte', 'completed_at', range.from]] }),
        loadRows('dispatches', { ...options, filters: [...driverFilters, ['lt', 'departed_at', range.to], ['is', 'completed_at', null], ['in', 'status', ['On the Way', 'Not Yet Delivered']]] }),
      ]);
      if (request !== sequence) return;
      const scopeLabel = driverSelect ? (driver ? roster.find(item => item.id === driver)?.full_name || 'Selected driver' : 'All drivers') : '';
      renderActivity(content, aggregateActivity([...finished, ...ongoing], instant, { fleet: Boolean(driverSelect && !driver), scopeLabel }));
      if (driverSelect) renderDrivers(roster, driver);
      drivers = roster;
      appliedDriver = driver;
    } catch (error) {
      if (request !== sequence) return;
      selectedDriver = appliedDriver;
      if (driverSelect) renderDrivers(drivers, appliedDriver);
      if (!content.querySelector('.heatmap-grid')) content.replaceChildren(el('p', 'muted', 'Driving activity is unavailable.'));
      const notice = el('div', 'callout error-box');
      notice.append(el('p', '', `Could not load driving activity: ${errorMessage(error)}`), button('Retry', () => {
        selectedDriver = driver;
        return refresh();
      }));
      message.replaceChildren(notice);
    } finally {
      if (request === sequence) {
        target.removeAttribute('aria-busy');
        if (driverSelect) driverSelect.disabled = false;
      }
    }
  }
  return { refresh };
}
