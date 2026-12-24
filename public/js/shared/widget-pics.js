// ── Pictures and short names for the choices in a widget's settings ──
// Shared by the control app (js/app/widget-settings) and the wall's Live Edit (js/display/26-live-edit-look.js), so both look and read the same.
// Each list: [value, name, picture]. The values are what is stored in the widget.
const wsPic = (inner) => `<svg viewBox="0 0 64 44" aria-hidden="true">${inner}</svg>`;
const wsText = (x, y, size, t, more = '') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" fill="currentColor" ${more}>${t}</text>`;
const WS_CLOCKS = [
  ['digital', 'Digital', wsPic(wsText(32, 29, 20, '10:09', 'text-anchor="middle"'))],
  ['line', 'Line', wsPic('<g fill="none" stroke="currentColor" stroke-linecap="round"><circle cx="32" cy="22" r="18" stroke-width="1.4"/><path d="M32 22 23.5 16.5M32 22 43 14" stroke-width="1.8"/></g>')],
  ['aviation', 'Aviation', wsPic('<circle cx="32" cy="22" r="19" fill="#12161f" stroke="#8d96a8" stroke-width="2"/><g stroke="#fff" stroke-linecap="round"><path d="M32 6v4M32 34v4M16 22h4M44 22h4" stroke-width="1.8"/><path d="M32 22 24 17M32 22 42 14" stroke-width="2.6"/></g><path d="M32 26V10" stroke="#f0792b" stroke-width="1.2"/>')],
  ['brass', 'Brass', wsPic('<circle cx="32" cy="22" r="18" fill="#f3e6c8" stroke="#b8823d" stroke-width="3.5"/><g stroke="#5a3d17" stroke-linecap="round" stroke-width="2"><path d="M32 22 24 17M32 22 41 14"/></g><circle cx="32" cy="22" r="2" fill="#5a3d17"/>')],
  ['bold', 'Bold', wsPic('<circle cx="32" cy="22" r="19" fill="currentColor" opacity=".16"/><g stroke="currentColor" stroke-linecap="round" stroke-width="4.5"><path d="M32 22 24 17M32 22 42 13"/></g>')],
];
const WS_DATETIME = [
  ['classic', 'Stacked', wsPic(wsText(32, 23, 18, '10:09', 'text-anchor="middle"') + wsText(32, 36, 8, 'Tue, Dec 8', 'text-anchor="middle" opacity=".7"'))],
  ['split', 'Side by side', wsPic(wsText(4, 28, 15, '10:09') + '<path d="M44 12v20" stroke="currentColor" opacity=".4"/>' + wsText(48, 20, 7, 'Tue', 'opacity=".7"') + wsText(48, 30, 7, 'Dec', 'opacity=".7"'))],
];
const wsCell = (inner) => wsPic(`<rect x="8" y="4" width="48" height="36" rx="4" fill="currentColor" opacity=".12"/>${inner}`);
const wsToday = (inner, fill = 'currentColor') => wsPic(`${inner}<text x="32" y="28" font-size="16" font-weight="700" text-anchor="middle" fill="${fill}">8</text>`);
const WS_CAL_LAYOUTS = [
  ['grid', 'Month or weeks', wsPic('<g fill="currentColor"><path opacity=".3" d="M6 6h52v5H6z"/><path opacity=".55" d="M6 14h9v7H6zM17 14h9v7h-9zM28 14h9v7h-9zM39 14h9v7h-9zM50 14h8v7h-8zM6 23h9v7H6zM17 23h9v7h-9zM39 23h9v7h-9zM50 23h8v7h-8zM6 32h9v7H6zM17 32h9v7h-9zM28 32h9v7h-9zM39 32h9v7h-9zM50 32h8v7h-8z"/><path d="M28 23h9v7h-9z"/></g>')],
  ['days', 'Days with hours', wsPic('<g fill="currentColor"><path opacity=".25" d="M6 6h52v1H6zM6 17h52v1H6zM6 28h52v1H6zM6 38h52v1H6z"/><path opacity=".9" d="M8 9h13v12H8zM25 20h13v9H25zM42 12h13v17H42z"/></g>')],
  ['agenda', 'List', wsPic('<g fill="currentColor"><circle cx="10" cy="11" r="2.5"/><circle cx="10" cy="22" r="2.5"/><circle cx="10" cy="33" r="2.5"/><path opacity=".6" d="M17 9.5h38v3H17zM17 20.5h29v3H17zM17 31.5h34v3H17z"/></g>')],
  ['strip', 'One row', wsPic('<g fill="currentColor"><path opacity=".5" d="M5 13h10v18H5zM16.5 13h10v18h-10zM39.5 13h10v18h-10zM51 13h8v18h-8z"/><path d="M28 13h10v18H28z"/></g>')],
];
const WS_CAL_LOOKS = [
  ['names', 'Names first', wsCell(wsText(13, 20, 9, 'Soccer') + wsText(13, 33, 9, 'Dinner'))],
  ['times', 'Time, then name', wsCell(wsText(13, 20, 8, '4:00', 'opacity=".6"') + wsText(33, 20, 8, 'Socc') + wsText(13, 33, 8, '6:30', 'opacity=".6"') + wsText(33, 33, 8, 'Dinn'))],
  ['blocks', 'Color blocks', wsCell('<rect x="12" y="10" width="40" height="11" rx="2.5" fill="#3f8fd8"/><rect x="12" y="24" width="40" height="11" rx="2.5" fill="#4fae6a"/>' + wsText(16, 18.5, 7.5, 'Soccer', 'style="fill:#fff"') + wsText(16, 32.5, 7.5, 'Dinner', 'style="fill:#fff"'))],
  ['list', 'Dots and a list', wsPic('<g fill="currentColor"><path opacity=".12" d="M5 5h27v34H5z"/><circle cx="12" cy="14" r="2"/><circle cx="25" cy="14" r="2"/><circle cx="18" cy="24" r="2"/><circle cx="12" cy="33" r="2"/><path opacity=".6" d="M37 11h22v3H37zM37 20h17v3H37zM37 29h20v3H37z"/></g>')],
];
const WS_CAL_TODAY = [
  ['circle', 'Circle', wsToday('<circle cx="32" cy="22" r="13" fill="#d23a3a"/>', '#fff')], ['outline', 'Ring', wsToday('<circle cx="32" cy="22" r="12.5" fill="none" stroke="#d23a3a" stroke-width="2"/>')],
  ['fill', 'Whole day', wsToday('<rect x="8" y="4" width="48" height="36" rx="4" fill="#d23a3a" opacity=".4"/>')], ['underline', 'Underline', wsToday('<path d="M23 33h18" stroke="#d23a3a" stroke-width="2.5" stroke-linecap="round"/>')],
  ['text', 'Number only', wsToday('', '#e25555')], ['none', 'None', wsToday('')],
];
const WS_LISTS = [
  ['list', 'List', WS_CAL_LAYOUTS[2][2]],
  ['cards', 'Cards', wsPic('<g fill="currentColor"><rect x="7" y="5" width="50" height="15" rx="4" opacity=".25"/><rect x="7" y="24" width="50" height="15" rx="4" opacity=".25"/><path d="M12 11h26v3H12zM12 30h20v3H12z"/></g>')],
  ['compact', 'Compact', wsPic('<g fill="currentColor" opacity=".65"><path d="M8 7h40v2.5H8zM8 14h32v2.5H8zM8 21h44v2.5H8zM8 28h28v2.5H8zM8 35h38v2.5H8z"/></g>')],
];
const wsWx = (inner) => wsPic(`<g fill="currentColor">${inner}</g>`);
const WS_WX_LAYOUTS = [
  ['stacked', 'Stacked', wsWx('<rect x="16" y="5" width="32" height="15" rx="4" opacity=".85"/><g opacity=".4"><rect x="7" y="25" width="10" height="14" rx="2.5"/><rect x="20" y="25" width="10" height="14" rx="2.5"/><rect x="33" y="25" width="10" height="14" rx="2.5"/><rect x="46" y="25" width="10" height="14" rx="2.5"/></g>')],
  ['side', 'Side by side', wsWx('<rect x="5" y="10" width="20" height="24" rx="4" opacity=".85"/><g opacity=".4"><rect x="30" y="10" width="8" height="24" rx="2.5"/><rect x="41" y="10" width="8" height="24" rx="2.5"/><rect x="52" y="10" width="8" height="24" rx="2.5"/></g>')],
];
const WS_WX_COMBO = [
  ['stacked', 'Hours above days', wsWx('<g opacity=".85"><rect x="7" y="5" width="10" height="13" rx="2.5"/><rect x="20" y="5" width="10" height="13" rx="2.5"/><rect x="33" y="5" width="10" height="13" rx="2.5"/><rect x="46" y="5" width="10" height="13" rx="2.5"/></g><path opacity=".4" d="M7 23h50v4H7zM7 30h50v4H7zM7 37h50v4H7z"/>')],
  ['columns', 'Side by side', wsWx('<path opacity=".85" d="M6 6h23v5H6zM6 15h23v5H6zM6 24h23v5H6zM6 33h23v5H6z"/><path opacity=".4" d="M35 6h23v5H35zM35 15h23v5H35zM35 24h23v5H35zM35 33h23v5H35z"/>')],
  ['timeline', 'One strip', wsWx('<g opacity=".85"><rect x="4" y="13" width="7" height="18" rx="2"/><rect x="13" y="13" width="7" height="18" rx="2"/><rect x="22" y="13" width="7" height="18" rx="2"/></g><g opacity=".4"><rect x="33" y="13" width="7" height="18" rx="2"/><rect x="42" y="13" width="7" height="18" rx="2"/><rect x="51" y="13" width="7" height="18" rx="2"/></g>')],
  ['tabs', 'Tabs', wsWx('<rect x="7" y="5" width="24" height="9" rx="3" opacity=".85"/><rect x="33" y="5" width="24" height="9" rx="3" opacity=".3"/><path opacity=".4" d="M7 19h50v4H7zM7 27h50v4H7zM7 35h50v4H7z"/>')],
];
const wsRem = (inner) => wsPic(`<g fill="currentColor">${inner}</g>`);
const WS_REMINDERS = [
  ['banner', 'Soonest only', wsRem('<rect x="5" y="13" width="54" height="18" rx="5" opacity=".3"/><circle cx="16" cy="22" r="4.5"/><path d="M25 20h27v4H25z"/>')],
  ['list', 'List', wsRem('<circle cx="10" cy="11" r="3"/><circle cx="10" cy="22" r="3"/><circle cx="10" cy="33" r="3"/><path opacity=".6" d="M18 9h38v4H18zM18 20h30v4H18zM18 31h34v4H18z"/>')],
  ['hero', 'One big, others small', wsRem('<rect x="5" y="5" width="54" height="20" rx="5" opacity=".85"/><g opacity=".4"><rect x="5" y="30" width="16" height="9" rx="4.5"/><rect x="24" y="30" width="16" height="9" rx="4.5"/><rect x="43" y="30" width="16" height="9" rx="4.5"/></g>')],
  ['week', 'Week', wsRem('<g opacity=".4"><rect x="4" y="11" width="7" height="22" rx="2"/><rect x="21" y="11" width="7" height="22" rx="2"/><rect x="30" y="11" width="7" height="22" rx="2"/><rect x="47" y="11" width="7" height="22" rx="2"/></g><rect x="12.5" y="11" width="7" height="22" rx="2"/><rect x="38.5" y="11" width="7" height="22" rx="2"/>')],
];
const WS_BOARDS = [
  ['clear', 'Like the theme', '<rect x="6" y="6" width="52" height="32" rx="4" fill="none" stroke="currentColor" stroke-dasharray="4 3" opacity=".6"/>'],
  ['white', 'White', '<rect x="6" y="6" width="52" height="32" rx="4" fill="#fff"/>'],
  ['chalkboard', 'Chalkboard', '<rect x="6" y="6" width="52" height="32" rx="4" fill="#24382f" stroke="#8a6a45" stroke-width="2"/>'],
  ['paper', 'Paper', '<rect x="6" y="6" width="52" height="32" rx="4" fill="#f6efdc"/>'],
  ['grid', 'Grid', '<rect x="6" y="6" width="52" height="32" rx="4" fill="#fff"/><path d="M6 14h52M6 22h52M6 30h52M16 6v32M26 6v32M36 6v32M46 6v32" stroke="#9db4d3"/>'],
  ['lined', 'Lined', '<rect x="6" y="6" width="52" height="32" rx="4" fill="#fff"/><path d="M6 14h52M6 22h52M6 30h52" stroke="#9db4d3"/>'],
].map(([v, t, pic]) => [v, t, wsPic(pic)]);
const wsPhoto = (inner) => wsPic(`<rect x="12" y="6" width="40" height="32" rx="3" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".7"/>${inner}`);
const wsHill = (x, y, wd, ht) => `<rect x="${x}" y="${y}" width="${wd}" height="${ht}" fill="currentColor" opacity=".25"/><path d="M${x} ${y + ht}l${wd * 0.35} ${-ht * 0.55} ${wd * 0.2} ${ht * 0.25} ${wd * 0.2} ${-ht * 0.3} ${wd * 0.25} ${ht * 0.6}z" fill="currentColor" opacity=".8"/>`;
const WS_FITS = [
  ['cover', 'Fill, edges cut off', wsPhoto(wsHill(13, 7, 38, 30))],
  ['width', 'Whole width', wsPhoto(wsHill(13, 13, 38, 18))],
  ['height', 'Whole height', wsPhoto(wsHill(22, 7, 20, 30))],
  ['auto', 'Best for each photo', wsPhoto(wsHill(14, 9, 20, 12) + wsHill(38, 13, 11, 23))],
];
// what each kind of announcement does to the screen
const GH_ALERT_PICS = [
  ['off', 'Off', wsPic('<rect x="8" y="7" width="48" height="30" rx="4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 3" opacity=".6"/>')],
  ['flash', 'Flash the score', wsPic('<rect x="8" y="7" width="48" height="30" rx="4" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".5"/><rect x="19" y="14" width="26" height="16" rx="3" fill="#f5b83d" opacity=".9"/>' + wsText(32, 26, 11, '7', 'text-anchor="middle" style="fill:#1a1a1a"'))],
  ['banner', 'Banner', wsPic('<rect x="8" y="7" width="48" height="30" rx="4" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".5"/><rect x="8" y="7" width="48" height="11" rx="4" fill="#f5b83d" opacity=".9"/>')],
  ['full', 'Full screen', wsPic('<rect x="8" y="7" width="48" height="30" rx="4" fill="#f5b83d" opacity=".9"/>' + wsText(32, 28, 16, '7', 'text-anchor="middle" style="fill:#1a1a1a"'))],
];
