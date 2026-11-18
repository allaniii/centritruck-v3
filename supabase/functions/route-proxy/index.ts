import { authenticate, body, handler, HttpError } from '../_shared/http.ts';

Deno.serve(
  handler(async (req) => {
    const { client } = await authenticate(req);
    const { data: allowed, error } = await client.rpc('route_allow');
    if (error || !allowed)
      throw new HttpError(429, 'Routing limit reached. Try again in a minute.');
    const data = await body(req);
    const apiKey = Deno.env.get('ORS_API_KEY');
    if (!apiKey) throw new HttpError(503, 'Routing is not configured. Add the ORS_API_KEY secret.');
    let url: URL;
    let options: RequestInit;
    if (data.operation === 'geocode' || data.operation === 'autocomplete') {
      const text = String(data.text || '').trim();
      if (text.length < 3 || text.length > 160)
        throw new HttpError(400, 'Search text must be 3–160 characters');
      url = new URL(data.operation === 'autocomplete'
        ? 'https://api.openrouteservice.org/geocode/autocomplete'
        : 'https://api.openrouteservice.org/geocode/search');
      url.searchParams.set('api_key', apiKey);
      url.searchParams.set('text', text);
      url.searchParams.set('boundary.country', 'PH');
      url.searchParams.set('size', '5');
      options = {};
    } else if (data.operation === 'route') {
      const points = data.coordinates as number[][];
      // Bounds deliberately cover the Philippines; do not accept arbitrary URLs or profiles.
      if (
        !Array.isArray(points) ||
        points.length !== 2 ||
        points.some(
          (p) =>
            !Array.isArray(p) ||
            p.length !== 2 ||
            !p.every(Number.isFinite) ||
            p[0] < 116 ||
            p[0] > 127 ||
            p[1] < 4 ||
            p[1] > 22,
        )
      )
        throw new HttpError(400, 'Select two locations in the Philippines');
      url = new URL('https://api.openrouteservice.org/v2/directions/driving-hgv/geojson');
      options = {
        method: 'POST',
        headers: { Authorization: apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ coordinates: points }),
      };
    } else throw new HttpError(400, 'Unknown route operation');
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(12000) });
    if (!response.ok)
      throw new HttpError(502, 'Map provider unavailable or quota reached. Try again later.');
    const output = await response.json();
    return output;
  }),
);
