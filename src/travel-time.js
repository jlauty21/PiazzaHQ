'use strict';
// Travel time widget: address lookup (Nominatim) and driving/walking time (OSRM or Google).
// Moved out of server.js (part of the split, see TODO.md). Behavior is unchanged: the code runs at the same point in server.js as before (route
// order matters in Express), and everything it uses comes in through the one object below. Covered by test/api/data-feeds-offline.test.js.
module.exports = function registerTravelTime({ fetchWithTimeout, app, getSetting }) {
  // Free-text address -> lat/lon, cached briefly since the same origin/destination
  // pair gets looked up on every refresh but rarely actually changes. Separate from
  // the ZIP-only /api/geocode above (which also writes the global weather location
  // as a side effect — this must NOT do that, it's resolving arbitrary addresses
  // for a specific widget, not setting the device's home location).
  const _geocodeCache = new Map(); // query -> { lat, lon, label, at }
  const GEOCODE_CACHE_MS = 24 * 60 * 60 * 1000; // 24h — addresses don't move
  // Override the geocoder base only in tests (PIAZZA_NOMINATIM_URL); unset everywhere real.
  const NOMINATIM_BASE = process.env.PIAZZA_NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
  // Real bug (contact-form inquiry #6 follow-up, 2026-09-12): a household on
  // a network with broken/partial outbound IPv6 couldn't get the new per-
  // widget place-name search to resolve anything — same class of bug as
  // fetchUrl()'s, just never applied here. Forces IPv4 and times out a
  // stalled connection instead of hanging forever.
  async function geocodeAddress(query) {
    const cached = _geocodeCache.get(query);
    if (cached && (Date.now() - cached.at) < GEOCODE_CACHE_MS) return cached;
    const url = `${NOMINATIM_BASE}/search?q=${encodeURIComponent(query)}&format=json&limit=1`;
    // PIAZZA_GEOCODE_TIMEOUT_MS overrides the default (tests only; unset in
    // prod) — lets a test exercise a genuine timeout in well under a second.
    const res = await fetchWithTimeout(url, {
      headers: { 'User-Agent': 'PiazzaHQ/1.0' },
      timeoutMs: Number(process.env.PIAZZA_GEOCODE_TIMEOUT_MS) || 10000,
      timeoutMessage: `Timed out looking up "${query}"`,
    });
    let results;
    try { results = await res.json(); }
    catch { throw new Error('Failed to parse geocoding response'); }
    if (!results.length) throw new Error(`Could not find "${query}"`);
    const result = { lat: parseFloat(results[0].lat), lon: parseFloat(results[0].lon), label: results[0].display_name, at: Date.now() };
    _geocodeCache.set(query, result);
    return result;
  }
  // OSRM's public demo router — free, no key, no signup. Road-network typical
  // travel time; does NOT account for live traffic conditions.
  // Cached the same way getWeatherResolved() is, keyed on the route (not just
  // location — mode matters too, driving vs. walking are different routes).
  // The client polls this every 5 min, so a matching 5-min cache can't make a
  // response any staler than what it already shows — it just avoids hitting
  // OSRM/Google again for every device/tab asking about the same commute
  // inside that window.
  const _travelTimeCache = new Map(); // "olat,olon|dlat,dlon|mode|provider" -> { data, at }
  const TRAVEL_TIME_CACHE_MS = 5 * 60 * 1000;
  // Override only in tests (PIAZZA_OSRM_URL); unset everywhere real.
  const OSRM_BASE = process.env.PIAZZA_OSRM_URL || 'https://router.project-osrm.org';
  function travelCacheKey(origin, destination, mode, provider) {
    return `${origin.lat},${origin.lon}|${destination.lat},${destination.lon}|${mode}|${provider}`;
  }
  async function getOsrmDuration(origin, destination, mode) {
    const cacheKey = travelCacheKey(origin, destination, mode, 'osrm');
    const cached = _travelTimeCache.get(cacheKey);
    if (cached && (Date.now() - cached.at) < TRAVEL_TIME_CACHE_MS) return cached.data;
    const profile = mode === 'walking' ? 'foot' : mode === 'bicycling' ? 'bike' : 'driving';
    const url = `${OSRM_BASE}/route/v1/${profile}/${origin.lon},${origin.lat};${destination.lon},${destination.lat}?overview=false`;
    const res = await fetchWithTimeout(url, { timeoutMs: 10000, timeoutMessage: 'Timed out fetching a route from OSRM' });
    let parsed;
    try { parsed = await res.json(); }
    catch { throw new Error('Failed to parse routing response'); }
    const route = parsed.routes && parsed.routes[0];
    if (!route) throw new Error('No route found between those two addresses');
    const result = { durationMin: Math.round(route.duration / 60), distanceMiles: Math.round(route.distance / 1609.34 * 10) / 10, trafficAware: false };
    _travelTimeCache.set(cacheKey, { data: result, at: Date.now() });
    return result;
  }
  // Google, with the person's own key, for a traffic-aware duration ("in current traffic") the way Google Maps shows it for right now.
  // Google's Routes API (routes.googleapis.com) is what a key made today can use: the older Distance Matrix API became a "legacy" product in March 2025 and
  // cannot be switched on for a new Google Cloud project. So the Routes API is tried first and the old one second (keys that already had it keep working).
  // Google's own words come back to the person instead of a flat "could not find a route": the usual cause is that the API is not switched on for the key.
  // Override only in tests (PIAZZA_GOOGLE_ROUTES_URL / PIAZZA_GOOGLE_DISTANCEMATRIX_URL); unset everywhere real.
  const GOOGLE_ROUTES_URL = process.env.PIAZZA_GOOGLE_ROUTES_URL || 'https://routes.googleapis.com/directions/v2:computeRoutes';
  const GOOGLE_MATRIX_URL = process.env.PIAZZA_GOOGLE_DISTANCEMATRIX_URL || 'https://maps.googleapis.com/maps/api/distancematrix/json';
  const googleNotOn = (api) => `Google refused the request. In the Google Cloud Console (APIs & Services > Library) switch on "${api}" for the project this API key belongs to, make sure billing is on for it and that the key is not restricted to other APIs, then try again.`;
  async function googleRoutes(origin, destination, mode, apiKey) {
    const travelMode = mode === 'walking' ? 'WALK' : mode === 'bicycling' ? 'BICYCLE' : 'DRIVE';
    const body = { origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lon } } }, destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lon } } }, travelMode };
    if (travelMode === 'DRIVE') body.routingPreference = 'TRAFFIC_AWARE';   // live traffic is only available for driving
    const res = await fetchWithTimeout(GOOGLE_ROUTES_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters' },
      body: JSON.stringify(body), timeoutMs: 10000, timeoutMessage: 'Timed out fetching a route from Google',
    });
    let parsed = {};
    try { parsed = await res.json(); } catch { /* handled below */ }
    if (!res.ok) { const e = new Error((parsed.error && parsed.error.message) || ('Google answered HTTP ' + res.status)); e.googleStatus = res.status; e.notOn = res.status === 403 || res.status === 400; throw e; }
    const route = parsed.routes && parsed.routes[0];
    if (!route) throw new Error('Google could not find a route between those addresses');
    const secs = (d) => parseFloat(String(d || '').replace('s', ''));
    const seconds = secs(route.duration) || secs(route.staticDuration);
    if (!(seconds >= 0)) throw new Error('Google did not say how long the route takes');
    return { durationMin: Math.round(seconds / 60), distanceMiles: Math.round((route.distanceMeters || 0) / 1609.34 * 10) / 10, trafficAware: travelMode === 'DRIVE' && !!route.duration };
  }
  async function googleDistanceMatrix(origin, destination, mode, apiKey) {
    const gMode = mode === 'walking' ? 'walking' : mode === 'bicycling' ? 'bicycling' : 'driving';
    const url = `${GOOGLE_MATRIX_URL}?origins=${origin.lat},${origin.lon}&destinations=${destination.lat},${destination.lon}` +
      `&mode=${gMode}&departure_time=now&key=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(url, { timeoutMs: 10000, timeoutMessage: 'Timed out fetching a route from Google' });
    let parsed;
    try { parsed = await res.json(); }
    catch { throw new Error('Failed to parse Google response'); }
    // A refused request has a top-level status (REQUEST_DENIED ...) and error_message; only a request that went through has rows.
    if (parsed.status && parsed.status !== 'OK') { const e = new Error(parsed.error_message || ('Google answered ' + parsed.status)); e.notOn = parsed.status === 'REQUEST_DENIED'; throw e; }
    const el = parsed.rows && parsed.rows[0] && parsed.rows[0].elements && parsed.rows[0].elements[0];
    if (!el || el.status !== 'OK') throw new Error('Google could not find a route between those addresses');
    const seconds = (el.duration_in_traffic || el.duration).value;
    return { durationMin: Math.round(seconds / 60), distanceMiles: Math.round(el.distance.value / 1609.34 * 10) / 10, trafficAware: !!el.duration_in_traffic };
  }
  async function getGoogleDuration(origin, destination, mode, apiKey) {
    const cacheKey = travelCacheKey(origin, destination, mode, 'google');
    const cached = _travelTimeCache.get(cacheKey);
    if (cached && (Date.now() - cached.at) < TRAVEL_TIME_CACHE_MS) return cached.data;
    let result;
    try { result = await googleRoutes(origin, destination, mode, apiKey); }
    catch (e1) {
      if (!e1.notOn) throw e1;   // a real answer (no route, timeout): the old API would say the same
      try { result = await googleDistanceMatrix(origin, destination, mode, apiKey); }
      catch (e2) {
        if (!e2.notOn) throw e2;
        throw new Error(googleNotOn('Routes API') + ' Google said: ' + String(e1.message || e2.message).slice(0, 220));
      }
    }
    _travelTimeCache.set(cacheKey, { data: result, at: Date.now() });
    return result;
  }
  app.get('/api/travel-time', async (req, res) => {
    const origin = (req.query.origin || '').trim();
    const destination = (req.query.destination || '').trim();
    const mode = req.query.mode || 'driving';
    if (!origin || !destination) return res.status(400).json({ error: 'Set an origin and destination in this widget\'s settings' });
    try {
      const [originGeo, destGeo] = await Promise.all([geocodeAddress(origin), geocodeAddress(destination)]);
      const provider = getSetting('travel_provider') || 'osrm';
      const apiKey = getSetting('travel_api_key') || '';
      const route = (provider === 'google' && apiKey)
        ? await getGoogleDuration(originGeo, destGeo, mode, apiKey)
        : await getOsrmDuration(originGeo, destGeo, mode);
      res.json({ ...route, originLabel: originGeo.label, destinationLabel: destGeo.label });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
  // Driving time between two places that are already known as coordinates (the plan of an event, src/event-plans.js), by whichever service is set.
  const drivingTime = (from, to) => { const key = getSetting('travel_api_key') || ''; return getSetting('travel_provider') === 'google' && key ? getGoogleDuration(from, to, 'driving', key) : getOsrmDuration(from, to, 'driving'); };
  return { geocodeAddress, drivingTime };
};
