import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { invoke } from '../services/api.js';
import { resolveRouteLocations } from './route-locations.js';
import { errorMessage } from '../utils/format.js';
export function routeMap(target, message) {
  const map = L.map(target, { scrollWheelZoom: false }).setView([14.35, 120.95], 9);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  let route;
  let markers = [];
  let version = 0;
  new ResizeObserver(() => map.invalidateSize()).observe(target);
  const locationCache = new Map();
  async function lookup(text) {
    const key = text.trim().toLowerCase();
    if (!locationCache.has(key)) {
      const request = geocode(text).catch((error) => {
        locationCache.delete(key);
        throw error;
      });
      locationCache.set(key, request);
    }
    return locationCache.get(key);
  }
  return async (dispatch) => {
    const current = ++version;
    if (route) { map.removeLayer(route); route = null; }
    markers.forEach((marker) => map.removeLayer(marker));
    markers = [];
    if (!dispatch) {
      message.textContent = 'Select a dispatch, then click Show Route.';
      return;
    }
    message.textContent = 'Finding pickup and delivery locations...';
    try {
      const locations = await resolveRouteLocations(dispatch, lookup);
      if (current !== version) return;
      const { coordinates } = locations;
      map.invalidateSize();
      coordinates.forEach(([lng, lat], index) => {
        const popup = document.createElement('span');
        popup.textContent = (index ? 'Delivery: ' : 'Pickup: ') + locations.labels[index];
        markers.push(
          L.circleMarker([lat, lng], { radius: 7, color: index ? '#c3a130' : '#168c70', fillOpacity: 1 })
            .bindPopup(popup).addTo(map),
        );
      });
      map.fitBounds(coordinates.map(([lng, lat]) => [lat, lng]), { padding: [30, 30] });
      message.textContent = 'Loading road route...';
      const result = await invoke('route-proxy', { operation: 'route', coordinates });
      if (current !== version) return;
      const summary = result.features?.[0]?.properties?.summary;
      if (!summary) throw new Error('No road route returned. Verify the pickup and delivery locations.');
      route = L.geoJSON(result, { style: { color: '#c19c25', weight: 5 } }).addTo(map);
      const estimate = (summary.distance / 1000).toFixed(1) + ' km - about ' + Math.round(summary.duration / 60) + ' min.';
      message.textContent = estimate + (locations.estimated ? ' Endpoints estimated from location names; verify the map pins or save exact coordinates.' : '') + ' OpenRouteService estimate, not live GPS. Verify truck access and local restrictions.';
    } catch (error) {
      if (current === version) message.textContent = errorMessage(error);
    }
  };
}
export async function geocode(text) {
  const result = await invoke('route-proxy', { operation: 'geocode', text });
  return result.features || [];
}
