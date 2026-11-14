import { el, button } from './ui.js';

export function assignedDriverId(trucks, truckId) {
  const truck = trucks.find((item) => item.id === truckId);
  if (!truck?.driver_id) throw new Error('Assign a driver to this truck before creating a dispatch.');
  return truck.driver_id;
}

export function truckStatus(truck) {
  if (truck.eligibility_status) return truck.eligibility_status;
  if (truck.status !== 'Available') return truck.status;
  return truck.coding_today && truck.coding_today !== 'Allowed' ? truck.coding_today : 'Available';
}

export function truckTone(truck) {
  const status = truckStatus(truck);
  if (status === 'Coding Restriction') return 'restricted';
  if (status === 'Under Maintenance') return 'maintenance';
  if (status === 'Available') return 'available';
  return 'unavailable';
}

export function updateTruckChoices(target, trucks) {
  target._choiceTrucks = trucks;
  const byId = new Map(trucks.map((truck) => [truck.id, truck]));
  target.querySelectorAll('.truck-choice').forEach((row) => {
    const truck = byId.get(row.querySelector('input').value);
    if (!truck) return;
    row.querySelector('.truck-dot').className = 'truck-dot ' + truckTone(truck);
    const status = row.querySelector('.truck-status');
    status.className = 'truck-status ' + truckTone(truck);
    status.textContent = truckStatus(truck);
  });
}

export function renderTruckChoices(target, trucks, selected, onSelect) {
  target._choiceTrucks = trucks;
  target.replaceChildren();
  if (!trucks.length) {
    target.append(el('p', 'truck-empty', 'No active trucks found.'));
    return;
  }
  let page = 0;
  const search = el('input'); search.type = 'search'; search.placeholder = 'Find truck by plate, code or driver'; search.setAttribute('aria-label', 'Find a truck');
  const records = el('div'); const pager = el('div', 'pager');
  if (trucks.length > 20) target.append(search);
  target.append(records, pager);
  function draw() {
    records.replaceChildren(); pager.replaceChildren();
    const all = target._choiceTrucks;
    const term = search.value?.trim().toLowerCase() || '';
    const matches = all.filter(truck => !term || [truck.code, truck.plate, truck.driver_name].join(' ').toLowerCase().includes(term));
    page = Math.min(page, Math.max(0, Math.ceil(matches.length / 20) - 1));
    const visible = matches.slice(page * 20, page * 20 + 20);
    const chosen = all.find(truck => truck.id === selected);
    // Keep the checked radio mounted while searching/paging so a valid selection
    // does not accidentally become an invalid required radio group.
    if (chosen && !visible.includes(chosen)) visible.unshift(chosen);
    visible.forEach((truck) => {
    const tone = truckTone(truck);
    const row = el('label', 'truck-choice');
    const radio = el('input');
    radio.type = 'radio';
    radio.name = 'truck_choice';
    radio.value = truck.id;
    radio.required = true;
    radio.checked = truck.id === selected;
    radio.addEventListener('change', () => { selected = truck.id; onSelect(truck); });
    const dot = el('i', 'truck-dot ' + tone);
    dot.setAttribute('aria-hidden', 'true');
    const plate = el('span', 'truck-plate', truck.plate);
    const description = el('span', 'truck-description');
    description.append(el('strong', '', truck.code + ' \u00b7 ' + truck.type), el('small', '', truck.driver_name || 'Unassigned'));
    const status = truckStatus(truck);
    row.append(radio, dot, plate, description, el('span', 'truck-status ' + tone, status));
    records.append(row);
  });
    if (!matches.length) records.append(el('p', 'muted', chosen ? 'No matching trucks. Your current selection is shown.' : 'No matching trucks.'));
    if (matches.length > 20 || page) {
      const previous = button('Previous trucks', () => { page--; draw(); }); previous.disabled = page === 0;
      const next = button('Next trucks', () => { page++; draw(); }); next.disabled = (page + 1) * 20 >= matches.length;
      pager.append(el('span', '', `${page * 20 + 1}–${Math.min((page + 1) * 20, matches.length)} of ${matches.length}`), previous, next);
    }
  }
  search.addEventListener('input', () => { page = 0; draw(); });
  draw();
}
