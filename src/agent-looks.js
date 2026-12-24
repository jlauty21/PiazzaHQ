'use strict';
// What an AI assistant can do about how the wall LOOKS: design a theme and design a layout of cards. Part of the agent tools (src/agent-tools.js); area "looks".
// Two rules shape everything here:
//  * A design is always a NEW thing. create_theme saves a draft the household picks (nothing on any wall changes); create_layout makes a new layout nobody is showing.
//    edit_layout only touches layouts an assistant made itself, so a layout a person built can never be overwritten. Changing what a screen shows is a separate,
//    higher-level tool (apply_theme needs "control"; switch_screen_layout also needs the "wall" area).
//  * An assistant works in the vocabulary of the Cards grid ("col 0, row 0, 4 wide, 2 tall"), never in percentages, so a layout it makes lines up like one a person made.
// Like every tool it reaches the app only through the app's own routes. Covered by test/unit/agent-looks.test.js and test/api/agent-looks.test.js.
const path = require('path');
const TR = require(path.join(__dirname, '..', 'public', 'js', 'shared', 'theme-recipe.js'));
const CG = require(path.join(__dirname, '..', 'public', 'js', 'shared', 'card-grid.js'));
const { fetchImageBytes } = require('./safe-image-fetch.js');

// The widget types an assistant may place, with the size to start from (columns x rows on the wide grid; the tall grid is scaled) and the settings it may change.
// Only self-contained widgets: nothing that needs an account, a camera, a Home Assistant entity or a web address, which a person has to set up.
const NUM = (min, max) => ({ type: 'integer', min, max });
const BOOL = { type: 'boolean' };
const TXT = (max) => ({ type: 'string', max });
const ENUM = (...v) => ({ type: 'enum', values: v });
const WIDGETS = {
  daycard:        { label: 'Day card: date, big clock and today\'s events with a line for now', size: [6, 3], defaults: {}, settings: { dcTitle: TXT(24), dcFontPx: NUM(10, 40) } },
  clock:          { label: 'Clock', size: [3, 2], defaults: {}, settings: {} },
  date:           { label: 'Date', size: [3, 1], defaults: {}, settings: {} },
  datetime:       { label: 'Date and time together', size: [4, 3], defaults: { dtStyle: 'classic', dtFontPx: 70, dtShowSeconds: true, dtShowDate: true, dtShowTemp: true }, settings: { dtShowSeconds: BOOL, dtShowDate: BOOL, dtShowTemp: BOOL } },
  minical:        { label: 'Month calendar', size: [8, 5], defaults: { calView: 'month', calFontPx: 14 }, settings: {} },
  upcoming:       { label: 'Upcoming events', size: [4, 4], defaults: {}, settings: {} },
  today:          { label: 'Today\'s events', size: [4, 4], defaults: {}, settings: {} },
  agenda:         { label: 'Agenda for the coming days', size: [4, 5], defaults: { agDays: 7 }, settings: { agDays: NUM(1, 14) } },
  weatherCurrent: { label: 'Weather right now', size: [3, 2], defaults: { wxForecastDays: 0 }, settings: {} },
  weatherForecast:{ label: 'Weather forecast', size: [5, 2], defaults: { wxForecastDays: 5 }, settings: { wxForecastDays: NUM(1, 7) } },
  weatherHourly:  { label: 'Hour by hour weather', size: [5, 2], defaults: { wxHourlyStyle: 'hourly', wxHours: 6 }, settings: { wxHours: NUM(3, 12) } },
  shoppinglist:   { label: 'Shopping list', size: [4, 4], defaults: {}, settings: {} },
  messageboard:   { label: 'Message board', size: [4, 3], defaults: { mbFontPx: 14 }, settings: { mbFontPx: NUM(10, 40) } },
  mealplan:       { label: 'Meal plan', size: [4, 4], defaults: { mpDays: 7, mpFontPx: 15 }, settings: { mpDays: NUM(1, 14), mpFontPx: NUM(10, 40) } },
  chorechart:     { label: 'Chore chart', size: [6, 4], defaults: { choreTitle: 'Daily Chore Chart', choreShowDone: true, choreShowBonus: false, choreFontPx: 15 }, settings: { choreTitle: TXT(40), choreShowDone: BOOL, choreFontPx: NUM(10, 40) } },
  photo:          { label: 'Photo slideshow', size: [4, 3], defaults: {}, settings: {} },
  moonphase:      { label: 'Moon phase', size: [2, 2], defaults: { mpFontPx: 20, mpShowIllum: true }, settings: {} },
  dailyquote:     { label: 'Quote of the day', size: [4, 2], defaults: { dqFontPx: 20 }, settings: { dqFontPx: NUM(10, 60) } },
  text:           { label: 'A line of text', size: [4, 1], defaults: { textPreset: 'plain', textFontPx: 28, textWeight: 'normal', textAlign: 'left', textFontFamily: 'Inter' }, settings: { textContent: TXT(200), textFontPx: NUM(10, 120), textAlign: ENUM('left', 'center', 'right'), textWeight: ENUM('normal', 'bold') } },
  decoration:     { label: 'A big emoji for decoration (not drawn as a card)', size: [1, 1], defaults: { decorFontPx: 60, decorOpacity: 100, decorRotation: 0 }, settings: { decorEmoji: { type: 'emoji' }, decorFontPx: NUM(20, 300) }, noCard: true },
};
const TYPE_NAMES = Object.keys(WIDGETS);
const COMMON = { textColor: { type: 'hex' } };    // any widget may have its own text color (read for contrast like a theme's)
const MAX_CARDS = 14, MAX_AGENT_LAYOUTS = 12, MAX_DRAFTS = 8;

const SIZE = { landscape: [1920, 1080], portrait: [1080, 1920] };
const gridFor = (orientation) => CG.grid(...SIZE[orientation]);

// one setting, checked against its rule; returns the clean value or throws a message that names the setting
function cleanSetting(ToolError, type, key, rule, v) {
  const bad = (m) => new ToolError(`Setting "${key}" of ${type} ${m}`);
  switch (rule.type) {
    case 'integer': { const n = Number(v); if (!Number.isFinite(n)) throw bad('must be a number.'); return Math.round(Math.max(rule.min, Math.min(rule.max, n))); }
    case 'boolean': if (v === true || v === 'true') return true; if (v === false || v === 'false') return false; throw bad('must be true or false.');
    case 'string': return String(v).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, rule.max);
    case 'enum': if (!rule.values.includes(v)) throw bad(`must be one of: ${rule.values.join(', ')}.`); return v;
    case 'hex': { const h = TR.hex(v); if (!h) throw bad('must be a color like "#ffcc00".'); return h; }
    case 'emoji': { const g = TR.cleanGlyph(v); if (!g) throw bad('must be an emoji.'); return g; }
    default: throw bad('is not supported.');
  }
}

// cards (as an assistant describes them) -> widgets (as the layout stores them), refusing a card that is off the grid or on top of another
function cardsToWidgets(ToolError, cards, orientation) {
  const g = gridFor(orientation);
  if (!Array.isArray(cards) || !cards.length) throw new ToolError('Give at least one card.');
  if (cards.length > MAX_CARDS) throw new ToolError(`At most ${MAX_CARDS} cards on one layout.`);
  const taken = [];
  const widgets = cards.map((c, i) => {
    const spec = WIDGETS[c.type];
    if (!spec) throw new ToolError(`Card ${i + 1}: "${c.type}" is not a widget you can place. Use one of: ${TYPE_NAMES.join(', ')}.`);
    const col = Number(c.col), row = Number(c.row), cols = Number(c.cols), rows = Number(c.rows);
    if (![col, row, cols, rows].every(Number.isInteger) || cols < 1 || rows < 1 || col < 0 || row < 0) throw new ToolError(`Card ${i + 1} (${c.type}) needs whole numbers col, row (from 0) and cols, rows (1 or more).`);
    if (col + cols > g.cols || row + rows > g.rows) throw new ToolError(`Card ${i + 1} (${c.type}) does not fit: the ${orientation} grid is ${g.cols} columns wide and ${g.rows} rows tall (col 0 to ${g.cols - 1}, row 0 to ${g.rows - 1}), and this card reaches column ${col + cols - 1}, row ${row + rows - 1}.`);
    for (const t of taken) if (col < t.col + t.cols && t.col < col + cols && row < t.row + t.rows && t.row < row + rows) throw new ToolError(`Card ${i + 1} (${c.type}) overlaps card ${t.i + 1} (${t.type}). Cards may not overlap.`);
    taken.push({ col, row, cols, rows, i, type: c.type });
    const box = CG.boxOf({ c: col, r: row, cs: cols, rs: rows }, g);
    const w = { id: 'ai' + (i + 1), type: c.type, x: box.x, y: box.y, w: box.w, h: box.h, ...JSON.parse(JSON.stringify(spec.defaults)) };
    if (!spec.noCard) {
      w.card = TR.CARD_LOOKS.includes(c.look) ? c.look : 'light';
      w.cardSet = 'pastel';                          // the colors a new Cards layout starts with
      if (TR.CARD_TINTS.includes(c.tint)) w.cardTint = c.tint;
    }
    const s = c.settings && typeof c.settings === 'object' && !Array.isArray(c.settings) ? c.settings : {};
    for (const [k, v] of Object.entries(s)) {
      const rule = spec.settings[k] || COMMON[k];
      if (!rule) throw new ToolError(`Card ${i + 1} (${c.type}): there is no setting "${k}". Allowed: ${[...Object.keys(spec.settings), ...Object.keys(COMMON)].join(', ') || 'none'}.`);
      w[k] = cleanSetting(ToolError, c.type, k, rule, v);
    }
    return w;
  });
  return widgets;
}

// A theme design as an assistant writes it (flat, snake_case, easy for a model) -> the recipe object the app stores. Leniency is normalize()'s job, not this function's.
function recipeFromDesign(a) {
  const d = a || {};
  return {
    name: d.name, palette: { background: d.background_colors, accent: d.accent, ...(d.text === 'light' ? { text: '#f4f6fb' } : d.text === 'dark' ? { text: '#1c2030' } : {}) },
    background: { style: d.background_style || 'linear' }, font: d.font || '',
    decorations: (Array.isArray(d.decorations) ? d.decorations : []).map((x) => ({ glyph: x && x.emoji, shape: x && x.shape, motion: x && x.motion, count: x && x.count, size: x && x.size, color: x && x.color })),
    ...(d.card_look ? { cards: { look: d.card_look } } : {}),
  };
}

const cardsSchema = (str) => ({
  type: 'array', maxItems: MAX_CARDS,
  description: `The cards, each placed on the grid. The wide grid is 12 columns by 7 rows, the tall grid 8 columns by 14 rows; col and row start at 0. Cards may not overlap. Call list_widget_types for what each type is and which settings it takes.`,
  items: {
    type: 'object', required: ['type', 'col', 'row', 'cols', 'rows'],
    properties: {
      type: str('The widget type', { enum: TYPE_NAMES }),
      col: { type: 'integer', description: 'Left column, from 0', minimum: 0, maximum: 11 },
      row: { type: 'integer', description: 'Top row, from 0', minimum: 0, maximum: 13 },
      cols: { type: 'integer', description: 'Width in columns', minimum: 1, maximum: 12 },
      rows: { type: 'integer', description: 'Height in rows', minimum: 1, maximum: 14 },
      look: str('Card look (light by default)', { enum: TR.CARD_LOOKS }),
      tint: str('A soft color for the card', { enum: TR.CARD_TINTS }),
      settings: { type: 'object', description: 'Optional settings for this type, see list_widget_types', properties: {} },
    },
  },
});

module.exports = function looksTools({ ToolError, obj, str, clean }) {
  // find a layout by name or slug
  async function layoutByName(h, name) {
    const list = await h.get('/api/displays');
    const n = String(name).trim().toLowerCase();
    const hit = list.find((d) => String(d.name).toLowerCase() === n || d.slug === name);
    if (!hit) throw new ToolError(`There is no layout called "${name}". Layouts: ${list.map((d) => d.name).join(', ') || 'none'}.`, 404);
    return hit;
  }
  // a theme by name or id -> the value a layout stores ('' for none)
  async function resolveTheme(h, ref) {
    const r = String(ref == null ? '' : ref).trim();
    const low = r.toLowerCase();
    if (!r || ['none', 'no theme', 'no-theme'].includes(low)) return '';
    const [mine, built] = await Promise.all([h.get('/api/theme-recipes'), h.get('/api/templates')]);
    const mineHit = mine.find((t) => 'recipe:' + t.id === low || String(t.name).toLowerCase() === low);
    if (mineHit) return 'recipe:' + mineHit.id;
    const bHit = built.find((t) => t.id === low || String(t.name).toLowerCase() === low);
    if (bHit && !['photoframe', 'dailydigest', 'commandcenter', 'backtoschool'].includes(bHit.id)) return bHit.id;
    throw new ToolError(`There is no theme called "${r}". Call list_themes for the names. Ready-made: ${built.map((t) => t.name).join(', ')}. Made here: ${mine.map((t) => t.name).join(', ') || 'none'}.`, 404);
  }
  const cardsView = (widgets, orientation) => {
    const g = gridFor(orientation);
    return widgets.filter((w) => w && w.type).map((w) => {
      const c = CG.cellOf({ x: w.x, y: w.y, w: w.w, h: w.h }, g);
      return { type: w.type, col: c.c, row: c.r, cols: c.cs, rows: c.rs, ...(w.card ? { look: w.card === true ? 'light' : w.card } : {}), ...(w.cardTint ? { tint: w.cardTint } : {}) };
    });
  };

  return [
    {
      name: 'list_themes', level: 'read', areas: ['looks'],
      description: 'The themes available: ready-made ones, themes made in this house (by hand, from a photo or by an assistant), and which theme each layout uses. Use the names with apply_theme.',
      schema: obj({}),
      async run(a, h) {
        const [built, mine, layouts] = await Promise.all([h.get('/api/templates'), h.get('/api/theme-recipes'), h.get('/api/displays')]);
        const nameOf = (t) => { const m = /^recipe:(\d+)$/.exec(t || ''); if (m) { const x = mine.find((r) => r.id === Number(m[1])); return x ? x.name : 'a made theme'; } const b = built.find((x) => x.id === t); return b ? b.name : (t || 'none'); };
        return {
          ready_made: built.filter((t) => !['photoframe', 'dailydigest', 'commandcenter', 'backtoschool'].includes(t.id)).map((t) => t.name),
          made_here: mine.map((t) => ({ name: t.name, new_and_unused: t.status === 'draft', made_by: t.made_by || (t.source === 'photo' ? 'a photo' : t.source === 'hand' ? 'a person' : t.source) })),
          layouts: layouts.map((d) => ({ name: d.name, theme: nameOf(d.theme) })),
        };
      },
    },
    {
      name: 'create_theme', level: 'write', areas: ['looks'],
      description: 'Design a new theme and save it as a DRAFT. Nothing on any wall changes: the household sees it under "My themes" in the app (Screens, a layout, Theme), marked new, and taps it to use it (apply_theme can do that too if you may). ' +
        'A theme is only data: 1 to 3 background colors, a highlight color, optional text color, a background style, a font, and up to 3 falling or floating decorations (an emoji or a simple shape). ' +
        'Piazza HQ keeps text readable: if your text or highlight color is hard to read on your background it is changed, and the answer lists what was changed. Use original ideas (colors, emoji, shapes) and do not copy a film, brand or character; ' +
        'a "space adventure" look is fine, a copy of a particular franchise is not.',
      schema: obj({
        name: str('A short name for the theme', { maxLength: TR.NAME_MAX }),
        background_colors: { type: 'array', description: '1 to 3 background colors written like "#1b2a4a". The first is the top, the last the bottom. Keep them fairly dark (or fairly light with dark text).', maxItems: 3, itemMaxLength: 9 },
        background_style: str('How the background colors are used', { enum: TR.BG_STYLES }),
        accent: str('The highlight color, like "#7fd4ff"', { maxLength: 9 }),
        text: str('Text color: light, dark, or auto to choose whatever reads best (default auto)', { enum: ['auto', 'light', 'dark'] }),
        font: str('A font', { enum: TR.FONTS }),
        decorations: {
          type: 'array', maxItems: 3, description: 'Up to 3 kinds of falling, rising or twinkling decorations',
          items: { type: 'object', required: ['motion'], properties: {
            emoji: str('One emoji, like "✨" or "🍂" (use this OR shape)', { maxLength: 8 }),
            shape: str('A simple shape instead of an emoji', { enum: Object.keys(TR.SHAPES) }),
            motion: str('How it moves', { enum: TR.MOTIONS }),
            count: { type: 'integer', description: 'How many on screen at once (1 to 40)', minimum: 1, maximum: 40 },
            size: { type: 'integer', description: 'Size in pixels (10 to 60)', minimum: 10, maximum: 60 },
            color: str('Color for a shape, like "#ffd166"', { maxLength: 9 }),
          } },
        },
        card_look: str('If this theme is used with the Cards layout: the look of its cards', { enum: TR.CARD_LOOKS }),
      }, ['name', 'background_colors']),
      async run(a, h, ctx) {
        const mine = await h.get('/api/theme-recipes');
        if (mine.filter((t) => t.status === 'draft').length >= MAX_DRAFTS) throw new ToolError(`There are already ${MAX_DRAFTS} new themes waiting that nobody has used. Ask the person to try or delete some, then make more.`);
        const recipe = recipeFromDesign(a);
        const r = await h.send('POST', '/api/theme-recipes', { recipe, name: a.name, source: 'ai', status: 'draft', made_by: ctx.keyName });
        return {
          saved_as_draft: true, name: r.name, fixes_for_readability: r.fixes,
          next: 'Nothing on any wall has changed. Tell the person to open a layout in Screens, then Theme, and tap "' + r.name + '" under My themes. If you have control access you can call apply_theme.',
        };
      },
    },
    {
      name: 'create_custom_theme', level: 'write', areas: ['looks'],
      description: 'Make a theme out of PICTURES you made: one background picture and up to 3 decoration pictures that move across the screen. It is saved under Settings, Custom Theme, Saved Themes, marked as made by you. Nothing on any wall changes: the person taps Load there, then picks "Custom" as a layout\'s theme. ' +
        'Give each picture as an https:// address (image_url, a public link to the picture) OR as base64 (image_base64). Background: PNG, JPEG or WebP, at most 6 MB and 4096 pixels on a side; a 1920 x 1080 picture works well, and keep it fairly dark and quiet (or light with dark text) because the clock and widgets sit on top of it. ' +
        'Decorations: PNG with a see-through background, at most 2 MB and 1024 pixels on a side; 128 to 512 pixels is plenty. Each moves by its behavior: top (falls from the top), bottom (rises from the bottom), left or right (drifts across from that side), random (floats around). ' +
        'A background alone looks plain: unless the person said otherwise, offer to make 1 to 3 CUSTOM decoration pictures that belong to THIS theme (for a desert theme, say a circling hawk, blowing sand or a distant silhouette), drawn or generated for it, never the stock emoji or shapes Piazza HQ already has. Ask what they picture, and make them if they say yes. Calling this again with the SAME name adds to or replaces parts of that theme (only the pictures you send are replaced), so you can send the background first and the decorations afterwards. ' +
        'Use original art and do not copy a film, brand or character. Pictures are checked: anything that is not a real picture of the right kind is refused. The address must be public (nothing inside a home network).',
      schema: obj({
        name: str('A short name for the theme', { maxLength: 40 }),
        background_url: str('https:// address of the background picture', { maxLength: 1000 }),
        background_base64: str('The background picture itself, base64 (use this OR background_url)', { maxLength: 8500000 }),
        decorations: {
          type: 'array', maxItems: 3, description: 'Up to 3 decoration pictures',
          items: { type: 'object', properties: {
            image_url: str('https:// address of a PNG with a see-through background', { maxLength: 1000 }),
            image_base64: str('The PNG itself, base64 (use this OR image_url)', { maxLength: 2800000 }),
            behavior: str('How it moves across the screen (random by default)', { enum: ['top', 'bottom', 'left', 'right', 'random'] }),
          } },
        },
      }, ['name']),
      async run(a, h, ctx) {
        const toBase64 = async (url, b64, bytes, label) => {
          if (b64) return b64;
          if (!url) return '';
          try { return (await fetchImageBytes(url, bytes)).toString('base64'); } catch (e) { throw new ToolError(`The ${label}: ${e.message}`); }
        };
        const bg = await toBase64(a.background_url, a.background_base64, 6 * 1048576, 'background picture');
        const decorations = [];
        for (let i = 0; i < (a.decorations || []).length; i++) {
          const d = a.decorations[i];
          const image = await toBase64(d.image_url, d.image_base64, 2 * 1048576, 'decoration ' + (i + 1) + ' picture');
          if (!image) throw new ToolError('Decoration ' + (i + 1) + ' needs image_url or image_base64.');
          decorations.push({ image, behavior: d.behavior || 'random' });
        }
        if (!bg && !decorations.length) throw new ToolError('Give a background picture, at least one decoration, or both.');
        const r = await h.send('POST', '/api/custom-themes/import', { name: a.name, made_by: ctx.keyName, background: bg || undefined, decorations });
        return {
          saved: true, updated: !!r.updated, name: r.name, background: !!r.bg_file, decorations: [r.deco1_file, r.deco2_file, r.deco3_file].filter(Boolean).length,
          ...(r.deco1_file || r.deco2_file || r.deco3_file ? {} : { suggestion: 'This theme has no moving decorations yet. Offer to make 1 to 3 custom decoration pictures that fit this theme (PNG with a see-through background, made for it, not stock emoji) and, if the person wants them, call this tool again with the same name and just the decorations.' }),
          next: 'Nothing on any wall has changed. Tell the person to open Settings, Display & Appearance, Custom Theme, tap Load on "' + r.name + '" under Saved Themes, then pick Custom as a layout\'s theme (Screens, Edit, Theme). It loads into the one shared Custom slot, so it replaces whatever is in it now; after loading, the theme picker shows it under its own name.',
        };
      },
    },
    {
      name: 'apply_theme', level: 'control', areas: ['looks'],
      description: 'Make one layout use a theme (a ready-made one, or one made here), or remove its theme with "none". This changes how a wall looks right away, so only do it when the person asked. Widgets are not touched. Names come from list_themes.',
      schema: obj({ layout: str('The layout name', { maxLength: 80 }), theme: str('The theme name, or "none"', { maxLength: 80 }) }, ['layout', 'theme']),
      async run(a, h) {
        const lay = await layoutByName(h, a.layout);
        const theme = await resolveTheme(h, a.theme);
        await h.send('POST', `/api/displays/${lay.id}/theme`, { theme, matchCalendar: false });
        return { ok: true, layout: lay.name, theme: theme ? a.theme : 'none' };
      },
    },
    {
      name: 'list_theme_rules', level: 'read', areas: ['looks'],
      description: 'The schedules that switch a layout to a theme at a time of year or around a calendar event, and whether each is on now.',
      schema: obj({}),
      async run(a, h) {
        const [rules, themes, layouts] = await Promise.all([h.get('/api/theme-rules'), h.get('/api/theme-recipes'), h.get('/api/displays')]);
        const tn = (v) => { const m = /^recipe:(\d+)$/.exec(v || ''); if (m) { const x = themes.find((t) => t.id === Number(m[1])); return x ? x.name : 'a theme that is gone'; } return v; };
        return rules.map((r) => ({ id: r.id, name: r.name, theme: tn(r.theme), on_now: r.active_now, paused: !r.enabled,
          when: r.kind === 'dates' ? `every year from ${r.start} to ${r.end} (month-day)` : `events with "${r.match}" in the name, starting ${r.days_before} day(s) before`,
          layouts: r.displays.length ? r.displays.map((id) => (layouts.find((d) => d.id === id) || {}).name).filter(Boolean) : 'all' }));
      },
    },
    {
      name: 'add_theme_rule', level: 'control', areas: ['looks'],
      description: 'Add a schedule: show a theme on chosen layouts (or all) every year between two dates, or around calendar events with a word in their name. When it ends the layouts go back to the theme they had, and a person changing a theme by hand always wins over a schedule. This changes walls without anyone tapping, so only do it when the person asked for it. A person removes schedules in Layout, Theme, My themes, Schedule themes.',
      schema: obj({
        name: str('A short name for the schedule', { maxLength: 60 }),
        theme: str('A theme name from list_themes (a ready-made one or one made here)', { maxLength: 80 }),
        kind: str('dates = every year between two dates; event = around calendar events whose name contains a word', { enum: ['dates', 'event'] }),
        start: str('For dates: the first day as month-day, like 12-01', { maxLength: 5 }),
        end: str('For dates: the last day as month-day, like 01-02 (a range may cross New Year)', { maxLength: 5 }),
        match: str('For event: a word in the event name, like birthday', { maxLength: 60 }),
        days_before: { type: 'integer', description: 'For event: start this many days before the event, 0 to 14', minimum: 0, maximum: 14 },
        layouts: { type: 'array', maxItems: 12, description: 'Layout names to cover. Leave out for all layouts.', items: { type: 'string', maxLength: 80 } },
      }, ['name', 'theme', 'kind']),
      async run(a, h) {
        const theme = await resolveTheme(h, a.theme);
        if (!theme) throw new ToolError('Pick a theme for the schedule, not "none".', 400);
        const lays = [];
        for (const n of a.layouts || []) lays.push((await layoutByName(h, n)).id);
        const body = { name: a.name, theme, kind: a.kind, displays: lays, ...(a.kind === 'dates' ? { start: a.start, end: a.end } : { match: a.match, days_before: a.days_before || 0 }) };
        const r = await h.send('POST', '/api/theme-rules', body);
        return { ok: true, id: r.id, note: 'If it is already on, the layouts have switched. It repeats every year.' };
      },
    },
    {
      name: 'list_widget_types', level: 'read', areas: ['looks'],
      description: 'The kinds of card you can put on a layout with create_layout, what each shows, a good size for it (columns by rows on the wide grid, 12 by 7), and the settings each one takes.',
      schema: obj({}),
      async run() {
        return {
          grids: { landscape: '12 columns by 7 rows', portrait: '8 columns by 14 rows' },
          card_looks: TR.CARD_LOOKS, card_tints: TR.CARD_TINTS,
          note: 'Every card sits on whole cells with equal gaps. A Day card, a month calendar and the weather make a good start. Leave room: a screen of 12 by 7 cells fills up fast.',
          types: TYPE_NAMES.map((t) => ({
            type: t, shows: WIDGETS[t].label, good_size_cols_by_rows: WIDGETS[t].size.join(' x '),
            settings: Object.fromEntries([...Object.entries(WIDGETS[t].settings), ...Object.entries(COMMON)].map(([k, r]) => [k, r.type === 'integer' ? `a whole number from ${r.min} to ${r.max}` : r.type === 'enum' ? r.values.join(' | ') : r.type === 'boolean' ? 'true or false' : r.type === 'hex' ? 'a color like #ffcc00' : r.type === 'emoji' ? 'one emoji' : `text up to ${r.max} characters`])),
          })),
        };
      },
    },
    {
      name: 'get_layout', level: 'read', areas: ['looks'],
      description: 'What a layout holds, described as cards on the grid (type, column, row, width, height, look). Also says whether you made it, and so may edit it with edit_layout.',
      schema: obj({ layout: str('The layout name', { maxLength: 80 }), orientation: str('wide (landscape) or tall (portrait); wide by default', { enum: ['landscape', 'portrait'] }) }, ['layout']),
      async run(a, h, ctx) {
        const lay = await layoutByName(h, a.layout);
        const o = a.orientation || 'landscape';
        const l = await h.get(`/api/layouts/${o}?display=${encodeURIComponent(lay.slug)}`);
        const g = gridFor(o);
        return { layout: lay.name, orientation: o, grid: { columns: g.cols, rows: g.rows }, theme: lay.theme || 'none', you_may_edit_it: !!(ctx.store && ctx.store.isAgentLayout(lay.id)), cards: cardsView(l.widgets || [], o) };
      },
    },
    {
      name: 'create_layout', level: 'write', areas: ['looks'],
      description: 'Design a NEW layout of cards for a wall screen. It is saved as a new layout that no screen is showing yet; an existing layout is never changed. The household finds it under Screens, or you can show it with switch_screen_layout if you may. ' +
        'Place each card on the grid (see list_widget_types for the types, sizes and settings). Optionally give it a theme from list_themes. Example for a family kitchen: a daycard at col 0 row 0 (6 wide, 3 tall), weatherCurrent beside it, a minical below, a shoppinglist on the right.',
      schema: obj({
        name: str('A name for the new layout', { maxLength: 40 }),
        orientation: str('wide (landscape) or tall (portrait) screens; wide by default', { enum: ['landscape', 'portrait'] }),
        theme: str('A theme name from list_themes, or leave out', { maxLength: 80 }),
        cards: cardsSchema(str),
      }, ['name', 'cards']),
      async run(a, h, ctx) {
        const o = a.orientation || 'landscape';
        const widgets = cardsToWidgets(ToolError, a.cards, o);
        if (ctx.store && ctx.store.countAgentLayouts() >= MAX_AGENT_LAYOUTS) throw new ToolError(`There are already ${MAX_AGENT_LAYOUTS} layouts made by assistants. Ask the person to delete some under Screens, Manage layouts, then try again.`);
        const theme = a.theme ? await resolveTheme(h, a.theme) : null;
        let made = null, name = clean(a.name, 40) || 'New layout';
        for (let i = 0; i < 6 && !made; i++) {
          try { made = await h.send('POST', '/api/displays', { name: i ? `${name} ${i + 1}` : name }); } catch (e) { if (!(e instanceof ToolError) || e.status !== 409) throw e; }
        }
        if (!made) throw new ToolError('Could not find a free name for the layout. Try a different name.');
        await h.send('PUT', `/api/layouts/${o}?display=${encodeURIComponent(made.slug)}`, { widgets });
        if (theme !== null) await h.send('POST', `/api/displays/${made.id}/theme`, { theme, matchCalendar: false });
        if (ctx.store) ctx.store.markAgentLayout(made.id, ctx.keyName);
        return { created: true, layout: made.name, orientation: o, cards: widgets.length, next: 'No screen is showing it yet. Tell the person it is under Screens, Layouts, or use switch_screen_layout to show it on a screen if you may.' };
      },
    },
    {
      name: 'edit_layout', level: 'write', areas: ['looks'],
      description: 'Replace the cards of a layout that YOU made with create_layout (a layout a person made cannot be changed this way; make a new one instead). Give the complete new list of cards. Optionally change its theme.',
      schema: obj({
        layout: str('The name of a layout you made', { maxLength: 80 }),
        orientation: str('wide (landscape) or tall (portrait); wide by default', { enum: ['landscape', 'portrait'] }),
        theme: str('A theme name from list_themes (leave out to keep the theme)', { maxLength: 80 }),
        cards: cardsSchema(str),
      }, ['layout', 'cards']),
      async run(a, h, ctx) {
        const lay = await layoutByName(h, a.layout);
        if (!(ctx.store && ctx.store.isAgentLayout(lay.id))) throw new ToolError(`"${lay.name}" was not made by an assistant, so it cannot be changed this way. Make a new layout with create_layout instead.`, 403);
        const o = a.orientation || 'landscape';
        const widgets = cardsToWidgets(ToolError, a.cards, o);
        const theme = a.theme ? await resolveTheme(h, a.theme) : null;
        await h.send('PUT', `/api/layouts/${o}?display=${encodeURIComponent(lay.slug)}`, { widgets });
        if (theme !== null) await h.send('POST', `/api/displays/${lay.id}/theme`, { theme, matchCalendar: false });
        return { updated: true, layout: lay.name, orientation: o, cards: widgets.length };
      },
    },
  ];
};
module.exports.WIDGETS = WIDGETS;
module.exports.cardsToWidgets = cardsToWidgets;
module.exports.recipeFromDesign = recipeFromDesign;
module.exports.MAX_CARDS = MAX_CARDS;
