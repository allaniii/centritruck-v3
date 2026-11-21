import { localDay, localInput, toInstant } from '../utils/format.js';
import { icon } from './ui.js';

const instances = new WeakMap();
export function validMileage(value) {
  return /^(?:\d+(?:\.\d+)?)$/.test(String(value)) && Number(value) <= 10000000;
}
const dayOffset = (day, offset) => new Date(Date.parse(`${day}T12:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
function monthOffset(day, offset) {
  const end = new Date(`${day.slice(0, 7)}-01T12:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + offset + 1, 0);
  end.setUTCDate(Math.min(Number(day.slice(8)), end.getUTCDate()));
  return end.toISOString().slice(0, 10);
}
export function touchDateRange(preset, now = new Date()) {
  const today = localDay(now);
  if (preset === 'today') return [today, today];
  if (preset === 'week') return [dayOffset(today, -6), today];
  if (preset === 'month') return [today.slice(0, 8) + '01', today];
  return ['', ''];
}
export function steppedValue(value, delta, { min = '', max = '' } = {}) {
  const current = value === '' ? (min === '' ? 0 : Number(min)) : Number(value);
  if (!Number.isFinite(current)) return value;
  let next = Number((current + delta).toFixed(8));
  if (min !== '') next = Math.max(Number(min), next);
  if (max !== '') next = Math.min(Number(max), next);
  return String(next);
}
export function setTouchSuggestions(field, values) {
  if (!field) return;
  const choices = [...new Set(values.filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))].slice(0, 24);
  const serialized = JSON.stringify(choices);
  if (field.dataset.touchSuggestions !== serialized) field.dataset.touchSuggestions = serialized;
}

// Keep native named fields as the submission/validation contract. Tap controls only edit them.
export function enhanceTouchControls(doc = document, { now = () => new Date() } = {}) {
  if (instances.has(doc)) return instances.get(doc);
  const controllers = new Map();
  const view = doc.defaultView;
  let observer;
  const observation = { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'readonly', 'selected', 'data-touch-suggestions'] };
  const selectValue = (select, value) => {
    const option = [...select.options].find(option => option.value === value);
    if (option && !option.selected) option.selected = true;
  };
  const node = (tag, className = '', text) => {
    const element = doc.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const locked = field => field.disabled || field.readOnly || field.closest('fieldset[disabled]') || field.form?.dataset.pending === 'true';
  const attr = (element, name, value) => { if (element.getAttribute(name) !== String(value)) element.setAttribute(name, String(value)); };
  const disable = (element, value) => { if (element.disabled !== Boolean(value)) element.disabled = Boolean(value); };
  const notify = field => {
    field.dispatchEvent(new view.Event('input', { bubbles: true }));
    field.dispatchEvent(new view.Event('change', { bubbles: true }));
  };
  const write = (field, value) => { if (!locked(field)) { field.value = value; notify(field); } };
  function control(text, action) {
    const button = node('button', 'button touch-chip', text);
    button.type = 'button';
    button.addEventListener('click', event => { event.preventDefault(); action(); sync(); });
    return button;
  }
  function dateIcon(label, glyph, action) {
    const button = control('', action);
    button.className = 'touch-date-shortcut';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.append(icon(glyph));
    return button;
  }
  function mount(field, title) {
    const label = field.closest('label');
    const host = node('div', `${label?.className || ''} touch-field`);
    if (label) { label.before(host); host.append(label); }
    else { field.before(host); host.append(field); }
    const group = node('div', 'touch-choices');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', title);
    host.append(group);
    return { host, group };
  }
  function inlineDateControls(field, label, host, controls) {
    const frame = node('div', 'touch-date-inline');
    if (label) {
      field.id ||= `touch-date-${controllers.size}`;
      label.setAttribute('for', field.id);
      label.after(frame);
    } else host.prepend(frame);
    frame.append(field);
    if (controls) frame.append(controls);
  }
  function hideNative(field, group, host) {
    field.classList.add('touch-native');
    field.tabIndex = -1;
    field.setAttribute('aria-hidden', 'true');
    const error = node('p', 'touch-error'); error.hidden = true; error.setAttribute('role', 'alert'); host.append(error);
    field.addEventListener('invalid', event => {
      event.preventDefault(); error.hidden = false;
      error.textContent = field.validationMessage || 'Choose an option.';
      group.querySelector('button:not(:disabled)')?.focus();
    });
    field.addEventListener('input', () => { error.hidden = true; });
    field.form?.addEventListener('reset', () => { error.hidden = true; });
  }
  function choices(field) {
    const title = field.closest('label')?.childNodes[0]?.textContent?.trim() || field.name || 'Choose an option';
    const { host, group } = mount(field, title);
    hideNative(field, group, host);
    let signature = '';
    return () => {
      const options = [...field.querySelectorAll('option')];
      const next = JSON.stringify(options.map(option => [option.value, option.textContent, option.disabled]));
      if (signature !== next) {
        signature = next;
        group.replaceChildren(...options.filter(option => option.value !== '' || !field.required).map(option => {
          const button = control(option.textContent, () => { if (!locked(field) && !option.disabled) write(field, option.value); });
          button.dataset.value = option.value;
          return button;
        }));
      }
      [...group.children].forEach(button => {
        disable(button, locked(field) || options.find(option => option.value === button.dataset.value)?.disabled);
        attr(button, 'aria-pressed', field.value === button.dataset.value);
      });
    };
  }
  function digits(field) {
    const { host, group } = mount(field, field.getAttribute('aria-label') || 'Restricted plate endings');
    hideNative(field, group, host);
    group.classList.add('touch-digits');
    for (let digit = 0; digit <= 9; digit++) {
      const button = control(String(digit), () => {
        if (locked(field)) return;
        const selected = new Set(field.value.match(/\d/g) || []);
        selected.has(String(digit)) ? selected.delete(String(digit)) : selected.add(String(digit));
        write(field, [...selected].sort().join(','));
      });
      button.dataset.value = String(digit); group.append(button);
    }
    return () => [...group.children].forEach(button => {
      disable(button, locked(field)); attr(button, 'aria-pressed', (field.value.match(/\d/g) || []).includes(button.dataset.value));
    });
  }
  function stepper(field) {
    const amount = Number(field.dataset.touchStep || field.step || 1);
    const wrapper = node('div', 'touch-stepper');
    field.before(wrapper);
    const step = direction => {
      if (locked(field)) return;
      const value = field.value || (field.name === 'year' ? localDay(now()).slice(0, 4) : '');
      write(field, steppedValue(value, direction * amount, { min: field.min, max: field.max }));
    };
    const minus = control(`−${amount}`, () => step(-1));
    const plus = control(`+${amount}`, () => step(1));
    minus.setAttribute('aria-label', `Decrease ${field.name} by ${amount}`);
    plus.setAttribute('aria-label', `Increase ${field.name} by ${amount}`);
    wrapper.append(minus, field, plus);
    return () => {
      disable(minus, locked(field) || (field.value !== '' && field.min !== '' && Number(field.value) <= Number(field.min)));
      disable(plus, locked(field) || (field.value !== '' && field.max !== '' && Number(field.value) >= Number(field.max)));
    };
  }
  function suggestions(field) {
    if (!field.hasAttribute('data-touch-append')) return autocomplete(field);
    const { group } = mount(field, `Suggestions for ${field.name || 'this field'}`);
    let signature = '';
    return () => {
      const next = field.dataset.touchSuggestions || '[]';
      if (next !== signature) {
        signature = next;
        let values; try { values = JSON.parse(next); } catch { values = []; }
        const apply = value => {
          if (field.hasAttribute('data-touch-append')) {
            if (!field.value.split('\n').includes(value)) write(field, [field.value.trim(), value].filter(Boolean).join('\n'));
          } else write(field, value);
        };
        group.replaceChildren(...values.slice(0, 4).map(value => {
          const button = control(value, () => apply(value)); button.dataset.value = value; return button;
        }));
        if (values.length > 4) {
          const more = node('select', 'touch-more'); more.setAttribute('aria-label', `More suggestions for ${field.name}`);
          const placeholder = node('option', '', 'More suggestions…'); placeholder.value = ''; more.append(placeholder);
          values.slice(4).forEach(value => { const option = node('option', '', value); option.value = value; more.append(option); });
          more.addEventListener('change', () => { if (more.value) apply(more.value); more.value = ''; }); group.append(more);
        }
        group.hidden = !values.length;
      }
      [...group.children].forEach(button => {
        const selected = field.hasAttribute('data-touch-append') ? field.value.split('\n').includes(button.dataset.value) : button.dataset.value === field.value;
        const tooLong = field.hasAttribute('data-touch-append') && field.maxLength > 0 && !selected && field.value.length + (button.dataset.value || '').length + 1 > field.maxLength;
        disable(button, locked(field) || tooLong);
        if (button.tagName === 'BUTTON') attr(button, 'aria-pressed', selected);
      });
    };
  }
  function autocomplete(field) {
    const { host, group } = mount(field, `Suggestions for ${field.name}`);
    host.classList.add('touch-autocomplete');
    group.className = 'touch-autocomplete-list';
    group.id = `suggestions-${field.id || field.name}-${controllers.size}`;
    group.setAttribute('role', 'listbox');
    field.setAttribute('role', 'combobox');
    field.setAttribute('aria-autocomplete', 'list');
    field.setAttribute('aria-controls', group.id);
    field.setAttribute('autocomplete', 'off');
    let open = false, signature = '', active = -1;
    const close = () => { open = false; active = -1; field.removeAttribute('aria-activedescendant'); group.hidden = true; attr(field, 'aria-expanded', false); };
    const update = () => {
      let values; try { values = JSON.parse(field.dataset.touchSuggestions || '[]'); } catch { values = []; }
      const query = field.value.trim().toLocaleLowerCase();
      const matches = query && !locked(field) ? values.filter(value => value.toLocaleLowerCase().includes(query) && value !== field.value).slice(0, 6) : [];
      const next = JSON.stringify(matches);
      if (next !== signature) {
        signature = next; active = -1; field.removeAttribute('aria-activedescendant');
        group.replaceChildren(...matches.map((value, index) => {
          const option = control(value, () => { write(field, value); close(); field.focus(); });
          option.id = `${group.id}-${index}`; option.setAttribute('role', 'option'); option.tabIndex = -1;
          option.addEventListener('pointerdown', event => event.preventDefault());
          return option;
        }));
      }
      group.hidden = !open || !matches.length;
      attr(field, 'aria-expanded', !group.hidden);
      [...group.children].forEach(option => disable(option, locked(field)));
    };
    field.addEventListener('input', () => { open = true; update(); });
    field.addEventListener('blur', close);
    field.addEventListener('keydown', event => {
      if (event.key === 'Escape') { close(); return; }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        open = true; update(); if (group.hidden) return;
        event.preventDefault();
        active = (active + (event.key === 'ArrowDown' ? 1 : -1) + group.children.length) % group.children.length;
        [...group.children].forEach((option, index) => attr(option, 'aria-selected', index === active));
        field.setAttribute('aria-activedescendant', group.children[active].id);
      } else if (event.key === 'Enter' && !group.hidden && active >= 0) {
        event.preventDefault(); group.children[active].click();
      }
    });
    field.form?.addEventListener('reset', close);
    close();
    return update;
  }
  function dateShortcuts(field) {
    const kind = field.dataset.touchDate;
    const icons = kind === 'schedule';
    const dispatchFilter = kind === 'filter' && field.closest('.dispatch-filters');
    const label = field.closest('label');
    const { host, group } = mount(field, kind === 'maintenance' ? 'Next maintenance date shortcuts' : 'Choose a date in Manila');
    if (icons || dispatchFilter) {
      group.className = icons ? 'touch-date-icons' : 'touch-date-filter-actions';
      inlineDateControls(field, label, host, group);
    }
    if (dispatchFilter) host.classList.add('touch-date-filter');
    const offsets = {
      filter: dispatchFilter ? [['Today', 0], ['All Dates', null]] : [['Today', 0], ['Yesterday', -1], ['All dates', null]],
      maintenance: [['+1 month', 1], ['+2 months', 2], ['+3 months', 3]],
      schedule: [['Today', 0], ['Tomorrow', 1]],
    };
    const offsetDate = kind === 'maintenance' ? monthOffset : dayOffset;
    const dateForOffset = offset => offset === '' ? '' : offsetDate(localDay(now()), Number(offset));
    (offsets[kind] || offsets.schedule).forEach(([label, offset]) => {
      const action = () => write(field, dateForOffset(offset === null ? '' : offset));
      const button = icons ? dateIcon(label, offset === 0 ? 'calendar-today' : 'calendar-tomorrow', action) : control(label, action);
      button.dataset.offset = offset === null ? '' : String(offset);
      group.append(button);
    });
    return () => [...group.children].forEach(button => {
      const value = dateForOffset(button.dataset.offset);
      disable(button, locked(field) || (value && ((field.min && value < field.min) || (field.max && value > field.max))));
      attr(button, 'aria-pressed', field.value === value);
    });
  }
  function rangeShortcuts(form) {
    const from = form.querySelector('[name="from"]');
    const to = form.querySelector('[name="to"], [name="through"]');
    const group = node('fieldset', 'touch-range');
    group.append(node('legend', form.hasAttribute('data-hide-range-legend') ? 'sr-only' : '', 'Quick date range · Manila'));
    const options = [['Today', 'today'], ['Last 7 days', 'week'], ['This month', 'month']];
    if (!from.required && !to.required) options.push(['All dates', 'all']);
    options.forEach(([label, preset]) => {
      const button = control(label, () => {
        if (locked(from) || locked(to)) return;
        [from.value, to.value] = touchDateRange(preset, now());
        // Both bounds are set before listeners run, so intermediate invalid ranges are never fetched.
        notify(to);
      });
      button.dataset.preset = preset; group.append(button);
    });
    form.prepend(group);
    return () => group.querySelectorAll('button').forEach(button => {
      const [start, end] = touchDateRange(button.dataset.preset, now());
      disable(button, locked(from) || locked(to)); attr(button, 'aria-pressed', from.value === start && to.value === end);
    });
  }
  function duration(field) {
    const start = field.form?.querySelector('[name="starts_at"]');
    const label = field.closest('label');
    const { host, group } = mount(field, 'Planned trip duration');
    inlineDateControls(field, label, host);
    const select = node('select');
    select.setAttribute('aria-label', 'Planned trip duration');
    const hours = [2, 4, 8, 12];
    const placeholder = node('option', '', 'Choose duration…');
    placeholder.value = '';
    select.append(placeholder);
    for (const value of hours) {
      const option = node('option', '', `${value} hours`);
      option.value = String(value);
      select.append(option);
    }
    group.append(select);
    const hourMs = 3600000;
    select.addEventListener('change', () => {
      if (!start?.value || !select.value) return;
      write(field, localInput(Date.parse(toInstant(start.value)) + Number(select.value) * hourMs));
    });
    return () => {
      disable(select, locked(field) || !start?.value);
      const length = (Date.parse(toInstant(field.value)) - Date.parse(toInstant(start?.value))) / hourMs;
      selectValue(select, hours.includes(length) ? String(length) : '');
    };
  }
  function timeShortcuts(field) {
    const label = field.closest('label');
    const { host, group } = mount(field, 'Choose a time in Manila');
    const times = field.type === 'time' ? ['07:00', '10:00', '17:00', '20:00'] : ['07:00', '09:00', '13:00', '17:00'];
    const departure = field.id === 'starts_at' && field.form?.getAttribute('id') === 'dispatch-dialog-form';
    const select = node('select'); select.setAttribute('aria-label', departure ? 'Common departure times in Manila' : 'Common times in Manila');
    const placeholder = node('option', '', departure ? 'Choose departure time…' : 'Choose time…'); placeholder.value = ''; select.append(placeholder);
    times.forEach(time => { const option = node('option', '', time); option.value = time; select.append(option); });
    select.addEventListener('change', () => { if (select.value) write(field, field.type === 'time' ? select.value : `${field.value.slice(0, 10) || localDay(now())}T${select.value}`); });
    group.append(select);
    let currentTime;
    if (departure) {
      const controls = node('div', 'touch-date-icons');
      currentTime = dateIcon('Use current date and time (Manila)', 'clock', () => write(field, localInput(now())));
      controls.append(currentTime);
      inlineDateControls(field, label, host, controls);
    }
    return () => {
      disable(select, locked(field));
      if (currentTime) disable(currentTime, locked(field));
      selectValue(select, times.find(time => field.value.endsWith(time)) || '');
    };
  }
  function serviceTypes(field) {
    const { group } = mount(field, 'Service type');
    const select = node('select'); select.setAttribute('aria-label', 'Service type');
    const types = ['Inspection', 'Oil change', 'Tire service', 'Brake service', 'Engine', 'Cooling System', 'Lights', 'Transmission'];
    ['', ...types, '__custom'].forEach(value => { const option = node('option', '', value === '__custom' ? 'Other service…' : value || 'Choose service…'); option.value = value; select.append(option); });
    group.append(select);
    let custom = false;
    function chooseService() {
      if (locked(field)) return;
      const selected = select.value;
      const useCustom = selected === '__custom';
      if (useCustom ? custom : !custom && field.value === selected) return;
      custom = useCustom;
      write(field, custom ? '' : selected);
      if (custom) field.focus();
    }
    // Native selects emit input before change. Update the form before document-level sync runs.
    select.addEventListener('input', chooseService);
    select.addEventListener('change', chooseService);
    field.form?.addEventListener('reset', () => { custom = false; });
    field.addEventListener('invalid', () => { custom = true; field.hidden = false; selectValue(select, '__custom'); });
    return () => {
      if (field.value && !types.includes(field.value)) custom = true;
      selectValue(select, custom ? '__custom' : field.value);
      field.hidden = !custom; disable(select, locked(field));
    };
  }
  function mileage(field) {
    const validate = () => field.setCustomValidity?.(field.value === '' || validMileage(field.value) ? '' : 'Enter mileage from 0 to 10,000,000 km using digits and a decimal point.');
    field.addEventListener('input', validate);
    field.addEventListener('beforeinput', event => { if (event.data && /[^\d.]/.test(event.data)) event.preventDefault(); });
    return validate;
  }
  function configure() {
    doc.querySelectorAll('#truck-dialog-form [name="mileage"]').forEach(field => { field.dataset.touchMileage = ''; });
    // Small, stable vocabularies become choices. Large record/area selectors stay native dropdowns.
    doc.querySelectorAll('dialog select[name="priority"], dialog select[name="status"], #report-form select[name="category"], #cancellation-form select[name="reason"]').forEach(field => { field.dataset.touchChoice = ''; });
    doc.querySelectorAll('#coding-preset-form input[name^="digits_"], #rule-form input[name="digits"]').forEach(field => { field.dataset.touchDigits = ''; });
    doc.querySelectorAll('input[type="number"]').forEach(field => {
      field.inputMode = field.step && field.step !== '1' ? 'decimal' : 'numeric';
      if (!/_(lat|lng)$/.test(field.name)) field.dataset.touchStep = ['cost', 'mileage'].includes(field.name) ? '100' : '1';
    });
    doc.querySelectorAll('input[type="search"]').forEach(field => { field.enterKeyHint = 'search'; });
    doc.querySelectorAll('input[name="full_name"]').forEach(field => { if (!field.autocomplete) field.autocomplete = 'name'; });
    doc.querySelectorAll('input[type="tel"]').forEach(field => { field.inputMode = 'tel'; if (!field.autocomplete) field.autocomplete = 'tel'; });
    doc.querySelectorAll('input[type="email"]').forEach(field => { field.inputMode = 'email'; });
    doc.querySelectorAll('form').forEach(form => {
      const from = form.querySelector('input[type="date"][name="from"]');
      const to = form.querySelector('input[type="date"][name="to"], input[type="date"][name="through"]');
      if (from && to) form.dataset.touchRange = '';
    });
    doc.querySelectorAll('form#filters input[type="date"][name="date"]').forEach(field => { field.dataset.touchDate = 'filter'; });
    doc.querySelectorAll('#dispatch-date, input[name="scheduled_date"]').forEach(field => { field.dataset.touchDate = 'schedule'; });
    doc.querySelectorAll('#dispatch-dialog-form input[name="ends_at"]').forEach(field => { field.dataset.touchDuration = ''; });
    doc.querySelectorAll('#dispatch-dialog-form input[name="starts_at"], #rule-form input[type="time"], #coding-preset-form input[type="time"]').forEach(field => { field.dataset.touchTime = ''; });
    doc.querySelectorAll('#service-dialog-form [name="service_type"]').forEach(field => { field.dataset.touchService = ''; });
    const description = doc.querySelector('#report-form [name="description"]');
    if (description) {
      description.dataset.touchAppend = '';
      const symptoms = {
        Engine: ['Unusual engine noise.', 'Engine will not start.', 'Loss of engine power.', 'Visible fluid leak.'],
        Brakes: ['Brakes feel weak.', 'Grinding noise when braking.', 'Brake warning light is on.'],
        'Cooling System': ['Engine temperature is high.', 'Coolant is leaking.', 'Steam from the engine area.'],
        Lights: ['Headlight is not working.', 'Brake light is not working.', 'Turn signal is not working.'],
        Tires: ['Flat tire.', 'Visible tire damage.', 'Low tire pressure.'],
        Transmission: ['Difficulty shifting gears.', 'Unusual noise when shifting.', 'Transmission fluid is leaking.'],
      };
      setTouchSuggestions(description, symptoms[doc.querySelector('#report-form [name="category"]')?.value] || []);
    }
  }
  function sync() {
    controllers.forEach((update, field) => { if (field.isConnected) update(); else controllers.delete(field); });
  }
  function scan() {
    // Our own wrappers, options and pressed states must not schedule another enhancement pass.
    observer?.disconnect();
    configure();
    const types = [['[data-touch-choice]', choices], ['[data-touch-digits]', digits], ['[data-touch-step]', stepper], ['[data-touch-suggestions]', suggestions], ['[data-touch-date]', dateShortcuts], ['[data-touch-range]', rangeShortcuts], ['[data-touch-duration]', duration], ['[data-touch-time]', timeShortcuts], ['[data-touch-service]', serviceTypes], ['[data-touch-mileage]', mileage]];
    types.forEach(([selector, create]) => doc.querySelectorAll(selector).forEach(field => {
      if (!controllers.has(field)) controllers.set(field, create(field));
    }));
    sync();
    observer?.observe(doc.body, observation);
  }
  scan();
  observer = new view.MutationObserver(records => {
    if (records.length) scan();
  });
  observer.observe(doc.body, observation);
  const delayedSync = () => queueMicrotask(sync);
  const syncOnInput = event => {
    // Wait for select change handlers to copy the chosen preset into the form.
    if (event.target.tagName !== 'SELECT') sync();
  };
  doc.addEventListener('input', syncOnInput);
  doc.addEventListener('change', scan);
  doc.addEventListener('reset', delayedSync);
  doc.addEventListener('dialog-open', scan);
  doc.addEventListener('touch-sync', scan);
  const api = { sync: scan, disconnect: () => { observer.disconnect(); doc.removeEventListener('input', syncOnInput); doc.removeEventListener('change', scan); doc.removeEventListener('reset', delayedSync); doc.removeEventListener('dialog-open', scan); doc.removeEventListener('touch-sync', scan); instances.delete(doc); } };
  instances.set(doc, api);
  return api;
}
