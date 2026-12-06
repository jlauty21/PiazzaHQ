'use strict';
// Geocoding: zip code / place name to latitude and longitude (Nominatim).
// Moved out of server.js (part of the split, see TODO.md). Behavior is unchanged: the code runs at the same point in server.js as before (route
// order matters in Express), and everything it uses comes in through the one object below. Covered by test/api (geocode tests).
module.exports = function registerGeocoding({ fetchWithTimeout, app, db, geocodeAddress, haRequest }) {
  // US Postal abbreviations for the 50 states + DC, used to turn a full state name
  // (as returned by Nominatim) into the compact "ST" people expect next to a city,
  // e.g. "Columbus, OH" rather than "Columbus, Ohio".
  const US_STATE_ABBR = {
    'Alabama':'AL','Alaska':'AK','Arizona':'AZ','Arkansas':'AR','California':'CA','Colorado':'CO',
    'Connecticut':'CT','Delaware':'DE','Florida':'FL','Georgia':'GA','Hawaii':'HI','Idaho':'ID',
    'Illinois':'IL','Indiana':'IN','Iowa':'IA','Kansas':'KS','Kentucky':'KY','Louisiana':'LA',
    'Maine':'ME','Maryland':'MD','Massachusetts':'MA','Michigan':'MI','Minnesota':'MN','Mississippi':'MS',
    'Missouri':'MO','Montana':'MT','Nebraska':'NE','Nevada':'NV','New Hampshire':'NH','New Jersey':'NJ',
    'New Mexico':'NM','New York':'NY','North Carolina':'NC','North Dakota':'ND','Ohio':'OH','Oklahoma':'OK',
    'Oregon':'OR','Pennsylvania':'PA','Rhode Island':'RI','South Carolina':'SC','South Dakota':'SD',
    'Tennessee':'TN','Texas':'TX','Utah':'UT','Vermont':'VT','Virginia':'VA','Washington':'WA',
    'West Virginia':'WV','Wisconsin':'WI','Wyoming':'WY','District of Columbia':'DC',
  };

  // Builds a clean location label from Nominatim's structured address breakdown
  // (addressdetails=1) rather than string-splitting display_name, which varies in
  // field count/order depending on how rural/urban the area is.
  // US addresses: "City, ST" (state abbreviated), matching the original format.
  // Non-US addresses: "City, Region, Country" when a state/region-level field is
  // available, else "City, Country" — since a bare city or county name alone can
  // be genuinely ambiguous worldwide (there are many towns sharing a name across
  // countries) in a way "City, ST" already isn't for a US audience.
  function buildLocationLabel(address) {
    if (!address) return '';
    const city = address.city || address.town || address.village || address.hamlet || address.county || '';
    const state = address.state || '';
    const country = address.country || '';
    const isUS = address.country_code === 'us';
    if (isUS) {
      const stateAbbr = US_STATE_ABBR[state] || state;
      if (city && stateAbbr) return `${city}, ${stateAbbr}`;
      return city || stateAbbr || '';
    }
    const parts = [city, state, country].filter(Boolean);
    // Avoid an awkward "City, City" when Nominatim's state-level field just
    // repeats the city/county name (common for city-states and some regions).
    return [...new Set(parts)].join(', ');
  }

  // Single Nominatim postal-code search, returning the parsed results array
  // (empty if none). Shared by resolveGeoCandidates below.
  async function nominatimPostalSearch(zip, countryCode, limit = 1, lang = '') {
    const countryParam = countryCode ? `&country=${countryCode}` : '';
    const base = process.env.PIAZZA_NOMINATIM_URL || 'https://nominatim.openstreetmap.org'; // override only in tests
    const url = `${base}/search?postalcode=${encodeURIComponent(zip)}${countryParam}&format=json&addressdetails=1&limit=${limit}`;
    // family:4/timeout — same fix as geocodeAddress() just below, same host.
    const res = await fetchWithTimeout(url, {
      // Accept-Language makes the place names come back in the person's own language (Deutschland, not Germany or a script they cannot read)
      headers: { 'User-Agent': 'PiazzaHQ/1.0', ...(lang ? { 'Accept-Language': lang } : {}) },
      timeoutMs: 10000,
      timeoutMessage: `Timed out looking up postal code "${zip}"`,
    });
    try { return await res.json(); }
    catch { throw new Error('Failed to parse geocoding response'); }
  }

  // Queries a US-scoped search and an unrestricted worldwide search in
  // parallel and returns however many DISTINCT places they point to (1 or 2).
  //
  // A country=US-only restriction was the original bug (a UK postcode simply
  // couldn't resolve at all). Removing the country filter entirely turned out
  // to be its own regression: plenty of postal-code FORMATS overlap across
  // countries — a plain 5-digit code exists in the US, but also in places
  // like Lithuania or Germany — and Nominatim doesn't rank "your household's
  // own country" any higher than any other match, so a real US ZIP like
  // 67228 could resolve to Lithuania instead of Kansas.
  //
  // Rather than guessing which one the household actually meant (whether by
  // hardcoding US-only again, or by trusting whichever the worldwide search
  // ranks first), this returns both when they genuinely disagree, so the
  // caller can ask instead of guess. When there's no real ambiguity — the
  // worldwide search either agrees with the US result or comes up empty
  // entirely, which is the common case for both an ordinary US ZIP and for a
  // non-US postal code like a UK postcode (no US match to conflict with) —
  // this quietly returns just the one real match, same as before.
  //
  // When there is NO US match, the same overlap problem applies between the
  // other countries: the German postcode 24103 (Kiel) also exists in South
  // Korea and Poland, and the single top worldwide hit was South Korea, with
  // no way for a German household to correct it. So in that case the worldwide
  // search asks for several hits and returns one per distinct country (up to
  // 5), ordered with the browser's own region first (Accept-Language, e.g.
  // de-DE), so the caller asks instead of guessing. A code that exists in only
  // one country still returns just that one match. `preferRegion` is an
  // optional lowercase two-letter country code.
  //
  // The same goes for a browser whose own country is not the US (found with real
  // codes 2026-12-06): Berlin 10115, Paris 75001 and Madrid 28001 all also exist
  // as US ZIPs, and the worldwide search ranks the US one first, so a German,
  // French or Spanish household got New York, Texas or North Carolina, and for
  // Toulouse 31000 or Lyon 69001 their own country did not appear at all. So the
  // browser's own country is searched directly too, and its match comes first
  // (the US and other matches stay in the list, so the caller still asks).
  async function resolveGeoCandidates(zip, preferRegion, lang) {
    const region = preferRegion && preferRegion !== 'us' ? preferRegion : '';
    const [usResults, worldResults, regionResults] = await Promise.all([
      nominatimPostalSearch(zip, 'US', 1, lang),
      nominatimPostalSearch(zip, null, 10, lang),
      region ? nominatimPostalSearch(zip, region.toUpperCase(), 1, lang) : Promise.resolve([]),
    ]);
    const us = usResults[0] || null;
    const world = worldResults[0] || null;
    if (regionResults[0]) {
      // Only these two are realistic for this household: the places from the other countries a 5-digit code also exists in
      // (Ukraine, South Korea, Algeria...) would just be noise in the list. A city-name search is there for anything else.
      return us ? [regionResults[0], us] : [regionResults[0]];
    }
    if (us) {
      if (!world) return [us];
      const sameLat = Math.abs(parseFloat(us.lat) - parseFloat(world.lat)) < 0.05;
      const sameLon = Math.abs(parseFloat(us.lon) - parseFloat(world.lon)) < 0.05;
      return (sameLat && sameLon) ? [us] : [us, world];
    }
    const seen = new Set();
    const out = [];
    for (const r of worldResults) {
      const cc = (r.address && r.address.country_code) || `${r.lat},${r.lon}`;
      if (seen.has(cc)) continue;
      seen.add(cc);
      out.push(r);
    }
    if (preferRegion) out.sort((a, b) => (((b.address || {}).country_code === preferRegion) ? 1 : 0) - (((a.address || {}).country_code === preferRegion) ? 1 : 0));
    return out.slice(0, 5);
  }

  // The browser's own region ("de" from "de-DE,de;q=0.9") or '' when it has none. A bare language
  // ("de", "fr", "es") stands for its home country; English alone says nothing.
  const LANGUAGE_HOME = { de: 'de', fr: 'fr', es: 'es', it: 'it', nl: 'nl', pt: 'pt', pl: 'pl' };
  function regionFromAcceptLanguage(header) {
    const first = String(header || '').split(',')[0].split(';')[0].trim();
    const m = /^[A-Za-z]{2,3}-([A-Za-z]{2})$/.exec(first);
    if (m) return m[1].toLowerCase();
    return LANGUAGE_HOME[first.toLowerCase()] || '';
  }
  // The country to prefer for this request: the browser's own region, unless that is the US or missing (an English-language
  // browser says nothing about where a household lives), then the app's own language setting (a household that chose Deutsch).
  function uiLanguage() {
    try { const row = db.prepare("SELECT value FROM settings WHERE key = 'ui_language'").get(); return row && row.value ? String(row.value).toLowerCase() : ''; } catch { return ''; /* no setting: nothing to prefer */ }
  }
  function preferredRegion(req) {
    const fromBrowser = regionFromAcceptLanguage(req.headers['accept-language']);
    if (fromBrowser && fromBrowser !== 'us') return fromBrowser;
    return LANGUAGE_HOME[uiLanguage()] || fromBrowser;
  }
  // The language place names come back in: the app's own language when it is not English (a household that chose Deutsch reads
  // "Berlin, Deutschland" even from an English-language browser), else whatever the browser asked for.
  function labelLanguage(req) {
    const ui = uiLanguage();
    const browser = String(req.headers['accept-language'] || '').trim();
    return ui && ui !== 'en' ? (browser ? ui + ',' + browser : ui) : browser;
  }

  function geoResultToCandidate(r) {
    const label = buildLocationLabel(r.address) || r.display_name;
    return { lat: r.lat, lon: r.lon, display_name: r.display_name, label, location_label: label };
  }

  app.get('/api/geocode', async (req, res) => {
    const { zip } = req.query;
    // When save=0, geocode WITHOUT touching the global weather location. Used by the
    // per-widget location override so looking up a vacation-home ZIP doesn't change
    // the whole device's default location.
    const save = req.query.save !== '0';
    if (!zip) return res.status(400).json({ error: 'zip required' });

    let candidates;
    try { candidates = await resolveGeoCandidates(zip, preferredRegion(req), labelLanguage(req)); }
    catch (e) { return res.status(500).json({ error: e.message }); }
    if (!candidates.length) return res.status(404).json({ error: 'ZIP/postal code not found' });

    // Genuinely ambiguous (e.g. 67228 matching both Kansas and Lithuania) —
    // don't save anything yet, let the caller ask the person which one is
    // theirs and re-request with an explicit choice.
    if (candidates.length > 1) {
      return res.json({ ambiguous: true, candidates: candidates.map(geoResultToCandidate) });
    }

    const { lat, lon, display_name, address } = candidates[0];
    const locationLabel = buildLocationLabel(address);
    if (save) {
      const upsert = db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`);
      db.transaction(() => {
        upsert.run('weather_lat', lat);
        upsert.run('weather_lon', lon);
        upsert.run('weather_zip', zip);
        upsert.run('weather_location_auto', locationLabel);
      })();
    }
    // Return both label keys so either caller style works.
    res.json({ lat, lon, display_name, location_label: locationLabel, label: locationLabel });
  });

  // A short, comma-free, alphanumeric string with a digit in it reads as a postal code
  // ("66215", "SW1A 1AA", "K1A 0B1"); anything else is a place name ("Kiel, Germany").
  function looksLikePostcode(q) {
    return !q.includes(',') && q.length <= 10 && /^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(q) && /\d/.test(q);
  }

  const nominatimBase = () => process.env.PIAZZA_NOMINATIM_URL || 'https://nominatim.openstreetmap.org'; // override only in tests

  // Free-text name search, several hits (a city name is often shared by places in different
  // countries or states), distinct by label. Settlements first; anything at all when none.
  async function nominatimNameSearch(q, acceptLanguage) {
    const lang = String(acceptLanguage || '').trim();
    const run = async (settlementsOnly) => {
      const url = `${nominatimBase()}/search?q=${encodeURIComponent(q)}&format=json&addressdetails=1&limit=8${settlementsOnly ? '&featuretype=settlement' : ''}`;
      const res = await fetchWithTimeout(url, {
        headers: { 'User-Agent': 'PiazzaHQ/1.0', ...(lang ? { 'Accept-Language': lang } : {}) },
        timeoutMs: 10000,
        timeoutMessage: `Timed out looking up "${q}"`,
      });
      try { return await res.json(); } catch { throw new Error('Failed to parse geocoding response'); }
    };
    let hits = await run(true);
    if (!Array.isArray(hits) || !hits.length) hits = await run(false);
    if (!Array.isArray(hits)) return [];
    const seen = new Set();
    const out = [];
    for (const r of hits) {
      const label = buildLocationLabel(r.address) || r.display_name;
      if (!label || seen.has(label)) continue;
      seen.add(label);
      out.push(r);
    }
    // A whole province or county ("Andalucía", "Bas-Rhin", "Lyon County") is not what someone typing a city wants for the weather: when real
    // settlements are among the hits, only those are offered. Landmarks, airports and the like are kept when there is no settlement.
    const settlements = out.filter((r) => { const ad = r.address || {}; return !!(ad.city || ad.town || ad.village || ad.hamlet || ad.suburb || ad.borough); });
    return (settlements.length ? settlements : out).slice(0, 5);
  }

  // Candidates for the weather location, from whatever the person typed: a postal code or a
  // place name. Never saves anything: the caller saves the one the person picks (PUT
  // /api/settings with weather_lat/lon). Used by Settings and by the setup wizard.
  app.get('/api/location-search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.status(400).json({ error: 'Type a ZIP / postal code or a city name.' });
    try {
      let hits = [];
      if (looksLikePostcode(q)) hits = await resolveGeoCandidates(q, preferredRegion(req), labelLanguage(req));
      if (!hits.length) hits = await nominatimNameSearch(q, labelLanguage(req));
      if (!hits.length) return res.status(404).json({ error: 'Place not found. Try a city name, or a ZIP / postal code.' });
      res.json({ candidates: hits.map(geoResultToCandidate) });
    } catch (e) {
      res.status(500).json({ error: (e && e.message) || 'Lookup failed' });
    }
  });

  // The home location Home Assistant itself is set to (its own Settings > System > General).
  // Returned in the same candidates shape as /api/location-search so the same one-tap confirm
  // is used; nothing is saved here. Needs Home Assistant connected in Settings.
  app.get('/api/ha/home-location', async (req, res) => {
    let cfg;
    try { cfg = await haRequest('/api/config'); }
    catch (e) { return res.status((e && e.status) || 502).json({ error: (e && e.message) || 'Could not reach Home Assistant' }); }
    const lat = Number(cfg && cfg.latitude), lon = Number(cfg && cfg.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) {
      return res.status(404).json({ error: 'Home Assistant has no home location set. In Home Assistant, open Settings, System, General and set one.' });
    }
    let label = '';
    try {
      const lang = labelLanguage(req);
      const r = await fetchWithTimeout(`${nominatimBase()}/reverse?lat=${lat}&lon=${lon}&zoom=10&format=json&addressdetails=1`, {
        headers: { 'User-Agent': 'PiazzaHQ/1.0', ...(lang ? { 'Accept-Language': lang } : {}) },
        timeoutMs: 8000,
        timeoutMessage: 'Timed out looking up the place name',
      });
      const j = await r.json();
      label = buildLocationLabel(j && j.address) || '';
    } catch { /* the coordinates are what matter; fall back to HA's own name for the place */ }
    if (!label) label = (cfg && cfg.location_name) || `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    res.json({ candidates: [{ lat: String(lat), lon: String(lon), display_name: label, label, location_label: label, source: 'home-assistant' }] });
  });

  // Free-text place search (city / airport / landmark / ZIP) → lat/lon + label.
  // Read-only: unlike /api/geocode this never touches the device's saved weather
  // location. Used by widgets that let you centre a map on a searched place.
  app.get('/api/place-search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.status(400).json({ error: 'A search term is required.' });
    try {
      const r = await geocodeAddress(q);
      res.json({ lat: r.lat, lon: r.lon, label: r.label });
    } catch (e) {
      res.status(404).json({ error: (e && e.message) || 'Place not found' });
    }
  });
};
