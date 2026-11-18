import { el } from './ui.js';
import { validRoutePoint } from './route-locations.js';

export function dispatchLocation(form, key, { lookup, recent, delay = 450 }) {
  const input = form.elements[key];
  const longitude = form.elements[`${key}_lng`];
  const latitude = form.elements[`${key}_lat`];
  const popup = el('div', 'dispatch-place-popup');
  const list = el('ul', 'dispatch-place-list');
  const status = el('p', 'dispatch-place-status');
  list.id = `${input.id}-suggestions`;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', key === 'pickup' ? 'Pickup suggestions' : 'Delivery suggestions');
  status.setAttribute('role', 'status');
  popup.append(list, status);
  input.after(popup);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);

  const cache = new Map();
  let matches = [];
  let active = -1;
  let timer;
  let version = 0;
  let choosing = false;

  function render(places, message = '') {
    const highlighted = matches[active]?.label.toLowerCase();
    const seen = new Set();
    matches = places.filter(place => {
      const label = place.label.toLowerCase();
      if (seen.has(label)) return false;
      seen.add(label);
      return true;
    });
    active = matches.findIndex(place => place.label.toLowerCase() === highlighted);
    input.removeAttribute('aria-activedescendant');
    list.replaceChildren(...matches.map((place, index) => {
      const option = el('li', 'dispatch-place-option');
      option.id = `${list.id}-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(index === active));
      option.append(el('strong', '', place.name || place.label));
      const prefix = `${place.name}, `;
      const address = place.label.startsWith(prefix) ? place.label.slice(prefix.length) : place.label;
      if (place.name && place.name !== place.label) option.append(el('small', '', address));
      option.addEventListener('mousedown', event => event.preventDefault());
      option.addEventListener('click', () => choose(place));
      return option;
    }));
    if (active >= 0) input.setAttribute('aria-activedescendant', list.children[active].id);
    list.hidden = !matches.length;
    status.textContent = message;
    popup.hidden = !matches.length && !message;
    input.setAttribute('aria-expanded', String(Boolean(matches.length)));
  }

  function dismiss() {
    clearTimeout(timer);
    timer = undefined;
    version++;
    render([]);
  }

  function setCoordinates(point) {
    [longitude.value, latitude.value] = validRoutePoint(point) ? point.map(String) : ['', ''];
  }

  function choose(place) {
    if (input.disabled || form.dataset.pending === 'true') return;
    dismiss();
    input.value = place.label;
    setCoordinates(place.coordinates);
    choosing = true;
    input.dispatchEvent(new input.ownerDocument.defaultView.Event('input', { bubbles: true }));
    choosing = false;
  }

  input.addEventListener('input', event => {
    if (choosing) return;
    setCoordinates(null);
    dismiss();
    const text = input.value.trim();
    if (event.isComposing || !text) return;
    const query = text.toLowerCase();
    const previous = [];
    for (const place of recent()) {
      const label = place.label.toLowerCase();
      if (!label.includes(query) || previous.some(item => item.label.toLowerCase() === label)) continue;
      previous.push(place);
      if (previous.length === 3) break;
    }
    if (text.length < 3) {
      render(previous, 'Type at least 3 characters to search more places.');
      return;
    }
    if (text.length > 160) {
      render(previous, 'Enter a shorter search to see more places.');
      return;
    }
    if (cache.has(query)) {
      render([...cache.get(query), ...previous], cache.get(query).length || previous.length ? '' : 'No matches. Keep typing or enter the location manually.');
      return;
    }
    const request = version;
    render(previous, 'Searching places…');
    timer = setTimeout(async () => {
      timer = undefined;
      try {
        const features = await lookup(text);
        if (request !== version || input.disabled) return;
        const places = features.flatMap(feature => {
          const label = feature.properties?.label;
          const coordinates = feature.geometry?.coordinates;
          if (typeof label !== 'string' || !label.trim() || label.length > 250 || !validRoutePoint(coordinates)) return [];
          const name = feature.properties.name;
          return [{ label, name: typeof name === 'string' ? name : '', coordinates }];
        }).slice(0, 5);
        cache.set(query, places);
        if (cache.size > 24) cache.delete(cache.keys().next().value);
        render([...places, ...previous], places.length || previous.length ? '' : 'No matches. Keep typing or enter the location manually.');
      } catch {
        if (request === version && !input.disabled) render(previous, 'Place search is unavailable. You can enter the location manually.');
      }
    }, delay);
  });

  input.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !popup.hidden) {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      choose(matches[active]);
    } else if (matches.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      if (event.key === 'ArrowDown') active = (active + 1) % matches.length;
      else active = active <= 0 ? matches.length - 1 : active - 1;
      const option = list.children[active];
      for (const child of list.children) child.setAttribute('aria-selected', String(child === option));
      input.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView?.({ block: 'nearest' });
    }
  });
  input.addEventListener('blur', dismiss);
  form.addEventListener('reset', dismiss);
  form.addEventListener('submit', dismiss);
  input.closest('dialog')?.addEventListener('close', dismiss);
  dismiss();
}
