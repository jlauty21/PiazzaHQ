'use strict';
// The public "try it" demo (DEMO_MODE=1) is an app that strangers drive on our own server, so it may only change its own throwaway data. Everything that writes is
// refused unless it is on the list below: a feature added later is closed in the demo until someone decides it is harmless, instead of open until someone remembers.
// (It used to be the other way round, and recipe import from a link, Immich, shared Google albums, guest uploads and remote access were all added after that list.)
// Rules for adding a line: it must not contact another machine, take a file, run a command, or lock out the next visitor.
const WRITE_OK = [
  'events', 'event-plans', 'hidden-events', 'undo',
  'displays', 'layouts', 'saved-layouts', 'templates', 'layout-wizard', 'display',
  'screens', 'screen-checkin', 'pointer', 'timers', 'playlists',
  'chores', 'chore-instances', 'kids', 'rewards', 'stickers', 'sticker-redemptions', 'stamps',
  'todo-lists', 'todo-items', 'shopping-list', 'shopping-lists', 'shopping-items', 'checklists', 'checklist-items', 'pantry',
  'reminders', 'messages', 'meals', 'recipes',
  'boards', 'kid-drawing', 'kid-drawings', 'drawings',
  'favorite-cards', 'profiles', 'tablets', 'tablet-actions', 'notifications', 'weather-alerts', 'scores',
  'settings', 'notif-prefs',
].map((p) => '/api/' + p);

// ...but not these parts of them: files from the visitor, addresses for the server to fetch, sharing with other households, and anything that drives a TV or a home.
const WRITE_NO = [
  /^\/api\/recipes\/(import-|[^/]+\/(photo|share))/,
  /^\/api\/chore-instances\/[^/]+\/proof/,
  /^\/api\/boards\/[^/]+\/photo/,
  /^\/api\/reminders\/icon-image/,
  /^\/api\/screens\/[^/]+\/(tv|tv-schedule|system-rotation)(\/|$)/,
  /^\/api\/tablets\/[^/]+\/(ha-action|group-action|remote-press)/,
  /^\/api\/scores\/logos/,
];

// Reads that hand out more than the sample household, or make the server call an address of the visitor's choosing.
const READ_NO = [
  '/api/backup', '/api/update-backups', '/api/sync', '/api/diagnostics', '/api/ha/test', '/api/ha/discover', '/api/immich/albums', '/api/license-devices',
  '/api/remote-auth', '/api/feedback-replies', '/api/feedback-image',
];

// Settings a visitor may not set: credentials, and anything that points this server at another machine or service.
const SETTING_NO = /(_token|_pass|_password|_key|_secret|_url|_hmac|_pin|_pin_confirm|_pin_previous)$|(^|_)(host|ip|user|username|address|source|server|broker|port|provider|account|cloud)(_|$)|^(app_pin|current_pin|ha_|mqtt_|smtp_|email_|briefing_|icloud_|google_|immich|ai_|todoist|feedback_|remote_|backup|go2rtc|camera_|flightmap_|update_|auto_push|sync_|myscript|handwriting|travel_|voice_|alexa|phone_alerts|device_|license|guest_|agent|tunnel|reachable)/;

const under = (path, base) => path === base || path.startsWith(base + '/');

function demoRefuses(method, path) {
  let p = String(path || '').toLowerCase().replace(/\/{2,}/g, '/');   // Express matches routes in any letter case
  try { p = decodeURIComponent(p); } catch { return true; }
  if (!under(p, '/api')) return false;                                  // pages and files
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return READ_NO.some((b) => under(p, b)) || /^\/api\/cameras\/[^/]+\/test/.test(p);
  return !WRITE_OK.some((b) => under(p, b)) || WRITE_NO.some((re) => re.test(p));
}

const demoSettingBlocked = (key) => SETTING_NO.test(String(key));

function registerDemoFence({ app, demoBlock }) {
  app.use((req, res, next) => {
    if (demoRefuses(req.method, req.path)) return demoBlock(res);
    // a screen's TV control is an address on somebody's network: the rest of a screen's settings may be saved, that part may not
    if (req.body && typeof req.body === 'object' && under(req.path.toLowerCase(), '/api/screens')) for (const k of Object.keys(req.body)) if (/^tv_/.test(k)) delete req.body[k];
    next();
  });
}

module.exports = { registerDemoFence, demoRefuses, demoSettingBlocked };
