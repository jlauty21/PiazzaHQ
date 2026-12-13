'use strict';
// A license key as people type it: lowercase, spaces, missing or extra dashes, with or without the PICAL- prefix. Anything that is twelve key characters
// (after PICAL) becomes the standard PICAL-XXXX-XXXX-XXXX form, so "pical syfv 54we ymxs" is the same key as PICAL-SYFV-54WE-YMXS. Anything else is only
// trimmed, so an unusual key is still used as it was given. The mothership (store.js there) does the same, for devices on older versions.
function normalizeLicenseKey(raw) {
  const given = String(raw == null ? '' : raw).trim();
  let body = given.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (body.startsWith('PICAL')) body = body.slice(5);
  if (!/^[A-Z0-9]{12}$/.test(body)) return given;
  return 'PICAL-' + body.slice(0, 4) + '-' + body.slice(4, 8) + '-' + body.slice(8);
}
module.exports = { normalizeLicenseKey };
