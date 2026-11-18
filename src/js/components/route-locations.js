export function validRoutePoint(point) {
  return Array.isArray(point) && point.length === 2 && point.every((value) =>
    value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))) &&
    Number(point[0]) >= 116 && Number(point[0]) <= 127 && Number(point[1]) >= 4 && Number(point[1]) <= 22;
}

export async function resolveRouteLocations(dispatch, lookup) {
  const endpoints = await Promise.all(['pickup', 'destination'].map(async (key) => {
    const saved = [dispatch[key + '_lng'], dispatch[key + '_lat']];
    if (validRoutePoint(saved)) return { coordinates: saved.map(Number), estimated: false, label: dispatch[key] };
    const text = String(dispatch[key] || '').trim();
    if (text.length < 3) throw new Error('Enter a pickup and delivery location to show the route.');
    const matches = await lookup(text);
    const match = matches.find((item) => validRoutePoint(item.geometry?.coordinates));
    if (!match) throw new Error('Could not locate "' + text + '" in the Philippines. Edit the dispatch and choose a suggestion or enter the route coordinates.');
    return { coordinates: match.geometry.coordinates.map(Number), estimated: true, label: match.properties?.label || text };
  }));
  return { coordinates: endpoints.map((endpoint) => endpoint.coordinates), labels: endpoints.map((endpoint) => endpoint.label), estimated: endpoints.some((endpoint) => endpoint.estimated) };
}
