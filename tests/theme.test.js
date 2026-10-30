import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { parseHTML } from 'linkedom';
import { THEME_KEY, applyTheme, initTheme, currentTheme } from '../src/js/theme.js';
import { applyChartAppearance } from '../src/js/components/chart-theme.js';
import { disclosure } from '../src/js/components/disclosure.js';

function fixture() {
  const { document, window } = parseHTML('<html data-theme="dark"><body><button data-theme-toggle role="switch"><span data-theme-label>Dark Mode</span></button><p data-theme-message></p><form><input name="search" value="ABC-123"></form><div id="data">7 trucks</div></body></html>');
  const store = new Map();
  const win = { CustomEvent: window.CustomEvent, addEventListener: window.addEventListener.bind(window), localStorage: { setItem: (key, value) => store.set(key, value), getItem: key => store.get(key) || null } };
  return { doc: document, win, window, store };
}

test('Appearance switch saves preference, syncs state and retains current form/data values', () => {
  const { doc, win, store } = fixture();
  initTheme(doc, win);
  const toggle = doc.querySelector('button');
  assert.equal(toggle.getAttribute('aria-checked'), 'true');
  toggle.querySelector('span').click();
  assert.equal(currentTheme(doc), 'light');
  assert.equal(store.get(THEME_KEY), 'light');
  assert.equal(toggle.getAttribute('aria-checked'), 'false');
  assert.equal(toggle.textContent, 'Light Mode');
  assert.equal(doc.querySelector('input').value, 'ABC-123');
  assert.equal(doc.querySelector('#data').textContent, '7 trucks');
  initTheme(doc, win); // Repeated mounting must not add duplicate toggles.
  toggle.click();
  assert.equal(currentTheme(doc), 'dark');
  assert.equal(store.get(THEME_KEY), 'dark');
});

test('Blocked storage keeps switching functional and reports unsaved preference accurately', () => {
  const { doc, win } = fixture();
  win.localStorage.setItem = () => { throw Error('Storage blocked'); };
  const result = applyTheme('light', { doc, win });
  assert.equal(result.saved, false);
  assert.equal(currentTheme(doc), 'light');
  assert.match(doc.querySelector('[data-theme-message]').textContent, /could not be saved/);
  assert.throws(() => applyTheme('invalid', { doc, win }));
});

test('Switching appearance keeps the account menu open for keyboard interaction', () => {
  const { doc, win } = fixture();
  globalThis.document = doc;
  initTheme(doc, win);
  const trigger = doc.createElement('button'), panel = doc.createElement('nav');
  panel.id = 'menu';
  const toggle = doc.querySelector('[data-theme-toggle]');
  panel.append(toggle);
  doc.body.append(trigger, panel);
  disclosure(trigger, panel);
  trigger.click();
  toggle.click();
  assert.equal(currentTheme(doc), 'light');
  assert.equal(panel.hidden, false);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  delete globalThis.document;
});

test('Theme changes from another tab update appearance without writing back', () => {
  const { doc, win, window, store } = fixture();
  initTheme(doc, win);
  const event = new window.Event('storage');
  event.key = THEME_KEY; event.newValue = 'light';
  window.dispatchEvent(event);
  assert.equal(currentTheme(doc), 'light');
  assert.equal(doc.querySelector('button').getAttribute('aria-checked'), 'false');
  assert.equal(store.size, 0);
});

test('Pre-paint bootstrap restores saved mode and tolerates inaccessible or invalid storage', () => {
  const script = readFileSync(new URL('../public/theme-init.js', import.meta.url), 'utf8');
  for (const [value, expected] of [['light', 'light'], ['dark', 'dark'], ['unexpected', 'dark'], [null, 'dark']]) {
    const document = { documentElement: { dataset: {} } };
    runInNewContext(script, { document, localStorage: { getItem: () => value } });
    assert.equal(document.documentElement.dataset.theme, expected);
  }
  const document = { documentElement: { dataset: {} } };
  runInNewContext(script, { document, localStorage: { getItem: () => { throw Error('Blocked'); } } });
  assert.equal(document.documentElement.dataset.theme, 'dark');
});

test('Recoloring charts preserves values and hidden series while adapting axes and surfaces', () => {
  const values = [2, 4, 7];
  const instance = { config: { type: 'line' }, options: { scales: { x: { ticks: {}, grid: {} }, y: { ticks: {}, grid: {} } } }, data: { datasets: [{ data: values, hidden: true }] } };
  applyChartAppearance(instance, [{ color: '#a3e635' }], 'light');
  assert.equal(instance.data.datasets[0].data, values);
  assert.equal(instance.data.datasets[0].hidden, true);
  assert.equal(instance.data.datasets[0].borderColor, '#527b0d');
  assert.equal(instance.options.scales.y.grid.color, '#dfe2e8');
  assert.equal(instance.options.scales.x.ticks.color, '#626b79');
  applyChartAppearance(instance, [{ color: '#a3e635' }], 'dark');
  assert.equal(instance.data.datasets[0].borderColor, '#a3e635');
  assert.equal(instance.options.scales.y.grid.color, '#272932');
  instance.config.type = 'doughnut';
  applyChartAppearance(instance, [{ colors: ['#dfac43', '#a3e635'] }], 'light');
  assert.equal(instance.data.datasets[0].borderColor, '#ffffff');
  assert.deepEqual(instance.data.datasets[0].backgroundColor, ['#a87916', '#527b0d']);
});
