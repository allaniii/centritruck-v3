import { el } from './ui.js';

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
  target.replaceChildren();
  if (!trucks.length) {
    target.append(el('p', 'truck-empty', 'No active trucks found.'));
    return;
  }
  trucks.forEach((truck) => {
    const tone = truckTone(truck);
    const row = el('label', 'truck-choice');
    const radio = el('input');
    radio.type = 'radio';
    radio.name = 'truck_choice';
    radio.value = truck.id;
    radio.required = true;
    radio.checked = truck.id === selected;
    radio.addEventListener('change', () => onSelect(truck));
    const dot = el('i', 'truck-dot ' + tone);
    dot.setAttribute('aria-hidden', 'true');
    const plate = el('span', 'truck-plate', truck.plate);
    const description = el('span', 'truck-description');
    description.append(el('strong', '', truck.code + ' \u00b7 ' + truck.type), el('small', '', truck.driver_name || 'Unassigned'));
    const status = truckStatus(truck);
    row.append(radio, dot, plate, description, el('span', 'truck-status ' + tone, status));
    target.append(row);
  });
}
