// Theme recipes: a theme written as a small piece of DATA (colors, a background, a few falling or floating decorations), not as code or pictures.
// One file, used in three places so they can never disagree: the server checks every recipe with normalize() before it is saved, the wall display draws it
// (bgCss, decorationSpecs), and the control app builds one from a photo or from picked colors (fromColors, paletteFromPixels).
// Why data: an assistant can write one safely (no scripts, no images, nothing that could carry a copyrighted picture), and normalize() fixes what would make the wall
// hard to read (text that blends into the background, an accent that vanishes) so a careless recipe can never produce an unreadable screen.
// Pure functions, no DOM. Covered by test/unit/theme-recipe.test.js.
(function (root) {
  'use strict';

  const NAME_MAX = 40;
  const MAX_DECORATIONS = 3;
  const BG_STYLES = ['linear', 'radial', 'solid', 'stripes', 'dots', 'aurora', 'linen', 'wood', 'brick', 'marble', 'lines', 'grid', 'felt', 'chalk'];   // from linen on: a surface (theme-scenes.js) over the colors
  const MOTIONS = ['fall', 'rise', 'float', 'twinkle'];
  // CSS-drawn or single text characters, so a decoration can take any color
  const SHAPES = { circle: '', ring: '', diamond: '◆', star: '★', heart: '♥', sparkle: '✦' };
  const CARD_LOOKS = ['light', 'dark', 'glass'];
  const CARD_TINTS = ['sun', 'sky', 'rose', 'lilac', 'mint', 'peach'];
  // Fonts the display already knows how to load (see FONT_STACKS in the display page)
  const FONTS = ['Inter', 'Montserrat', 'Oswald', 'Bebas Neue', 'Playfair Display', 'Merriweather', 'Georgia', 'Dancing Script', 'Pacifico', 'Great Vibes', 'Sacramento', 'Satisfy', 'Caveat'];
  const TEXT_LIGHT = '#f4f6fb', TEXT_DARK = '#1c2030';
  const MIN_TEXT_CONTRAST = 4.5, MIN_ACCENT_CONTRAST = 3;
  // A theme made from a photo may keep that photo as its background: a small JPEG this device stored itself (themebg_<time>.jpg in its uploads), never a link.
  // It is only honored when the caller says so (opts.allowPhoto: a person's own theme on this device), so an assistant's recipe or a library theme can never carry one.
  const PHOTO_FILE = /^themebg_[A-Za-z0-9]{1,24}\.jpg$/;
  const MAX_DIM = 0.85;
  const PHOTO_FITS = ['cover', 'contain', 'stretch'];      // fill the screen (crops), fit inside (bars show the theme's colors), stretch to the screen's shape
  const MAX_ZOOM = 3;

  // ── colors ────────────────────────────────────────────────────────────────────────
  function hex(v) {
    let s = String(v == null ? '' : v).trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(s)) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    return /^#[0-9a-f]{6}$/.test(s) ? s : null;
  }
  const rgbOf = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const toHex = (c) => '#' + c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
  function lum(h) {
    const [r, g, b] = rgbOf(h).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const la = lum(a), lb = lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  const mix = (a, b, t) => { const x = rgbOf(a), y = rgbOf(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
  const minContrast = (c, stops) => Math.min(...stops.map((s) => contrast(c, s)));
  function hsl(h) {
    const [r, g, b] = rgbOf(h).map((x) => x / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    if (mx === mn) return [0, 0, l];
    const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    const hh = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [hh * 60, s, l];
  }
  function fromHsl(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return toHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
  }

  // ── the one decoration glyph: a real emoji / pictograph only, because it is placed into the page as text ─────────────────────────────────
  function cleanGlyph(v) {
    const s = String(v == null ? '' : v);
    let m = null;
    try { m = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*\uFE0F?/u.exec(s); } catch { m = /[\u2600-\u27BF\uD83C-\uD83E][\uDC00-\uDFFF]?\uFE0F?/.exec(s); }
    return m ? m[0] : '';
  }

  const num = (v, lo, hi, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt; };
  const text = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

  // ── normalize: whatever came in (an assistant's attempt, a photo's colors) -> a safe recipe, plus what had to be fixed ───────────────────────────────────
  // Returns { ok, recipe, fixes: [plain sentences], error }. It never throws. Only a recipe with no usable background color at all is refused.
  function normalize(input, opts) {
    const fixes = [];
    const src = input && typeof input === 'object' && !Array.isArray(input) ? input : null;
    if (!src) return { ok: false, error: 'A theme recipe is an object with a name, palette, background and decorations.', fixes };
    const pal = src.palette && typeof src.palette === 'object' ? src.palette : {};
    let stops = (Array.isArray(pal.background) ? pal.background : [pal.background, pal.background2, pal.background3, pal.background4]).map(hex).filter(Boolean).slice(0, 4);
    if (!stops.length) return { ok: false, error: 'palette.background needs at least one color written like "#1b2a4a".', fixes };
    if (stops.length === 1) stops.push(mix(stops[0], '#000000', 0.25));
    const name = text(src.name || (opts && opts.name), NAME_MAX) || 'My theme';

    const bgIn = src.background && typeof src.background === 'object' ? src.background : {};
    let style = BG_STYLES.includes(bgIn.style) ? bgIn.style : 'linear';
    if (bgIn.style && !BG_STYLES.includes(bgIn.style)) fixes.push(`Background style "${text(bgIn.style, 20)}" is not one of ${BG_STYLES.join(', ')}; used a smooth gradient.`);
    const angle = Math.round(num(bgIn.angle, 0, 360, 160));

    // readability: pick the text color, then if neither light nor dark text can reach 4.5:1 on every background color, move the background colors away from the middle
    const wantText = hex(pal.text);
    let textColor = wantText;
    if (!textColor || minContrast(textColor, stops) < MIN_TEXT_CONTRAST) {
      const light = minContrast(TEXT_LIGHT, stops), dark = minContrast(TEXT_DARK, stops);
      textColor = light >= dark ? TEXT_LIGHT : TEXT_DARK;
      if (wantText && wantText !== textColor) fixes.push(`Text color ${wantText} was hard to read on this background, so it was changed to ${textColor}.`);
    }
    if (minContrast(textColor, stops) < MIN_TEXT_CONTRAST) {
      const toward = lum(textColor) > 0.5 ? '#000000' : '#ffffff';     // light text -> darken the background, dark text -> lighten it
      for (let i = 1; i <= 20 && minContrast(textColor, stops) < MIN_TEXT_CONTRAST; i++) stops = stops.map((s) => mix(s, toward, 0.06));
      fixes.push(lum(textColor) > 0.5 ? 'The background was darkened a little so the text stays readable.' : 'The background was lightened a little so the text stays readable.');
    }
    const mood = lum(textColor) > 0.5 ? 'dark' : 'light';

    let accent = hex(pal.accent);
    if (!accent) {
      const [h, s] = hsl(stops[0]);
      accent = fromHsl(h + 30, Math.max(0.5, s), mood === 'dark' ? 0.68 : 0.36);
      if (pal.accent) fixes.push('The accent color was not a valid color, so one was picked to match.');
    }
    if (minContrast(accent, stops) < MIN_ACCENT_CONTRAST) {
      const toward = mood === 'dark' ? '#ffffff' : '#000000';
      const before = accent;
      for (let i = 1; i <= 20 && minContrast(accent, stops) < MIN_ACCENT_CONTRAST; i++) accent = mix(accent, toward, 0.08);
      if (accent !== before) fixes.push(`The accent color ${before} nearly disappeared into the background, so it was changed to ${accent}.`);
    }
    const accent2 = hex(pal.accent2) || mix(accent, mood === 'dark' ? '#ffffff' : '#000000', 0.3);

    let font = text(src.font, 40);
    if (font && !FONTS.includes(font)) { fixes.push(`The font "${font}" is not one Piazza HQ has; the normal font is used.`); font = ''; }

    const decos = [];
    const rawDecos = Array.isArray(src.decorations) ? src.decorations : [];
    let tooMany = false;
    for (const d of rawDecos) {
      if (!d || typeof d !== 'object') continue;
      if (decos.length >= MAX_DECORATIONS) { tooMany = true; break; }
      const glyph = cleanGlyph(d.glyph || d.emoji);
      const shape = Object.prototype.hasOwnProperty.call(SHAPES, d.shape) ? d.shape : '';
      if (!glyph && !shape) { fixes.push('A decoration needed an emoji (glyph) or a shape (' + Object.keys(SHAPES).join(', ') + '), so it was left out.'); continue; }
      let motion = MOTIONS.includes(d.motion) ? d.motion : 'fall';
      if (d.motion && !MOTIONS.includes(d.motion)) fixes.push(`Motion "${text(d.motion, 20)}" is not one of ${MOTIONS.join(', ')}; "fall" was used.`);
      const out = { motion, count: Math.round(num(d.count, 1, 40, 14)), size: Math.round(num(d.size, 10, 60, 24)), opacity: Math.round(num(d.opacity, 0.1, 0.9, 0.8) * 100) / 100 };
      if (glyph) out.glyph = glyph; else out.shape = shape;
      if (!glyph) out.color = hex(d.color) || accent;
      decos.push(out);
    }
    if (tooMany) fixes.push(`Only the first ${MAX_DECORATIONS} decorations are used.`);

    const recipe = { v: 1, name, mood, palette: { background: stops, text: textColor, accent, accent2 }, background: { style, angle }, font, decorations: decos };
    if (opts && opts.allowPhoto && src.photo && typeof src.photo === 'object' && PHOTO_FILE.test(String(src.photo.file || ''))) {
      // how much the photo is darkened (or lightened, for a light theme) is never less than the least that keeps the text readable on its brightest parts
      const min = Math.round(num(src.photo.min, 0, MAX_DIM, 0.35) * 100) / 100;
      const dim = Math.round(num(src.photo.dim, min, MAX_DIM, Math.max(min, 0.45)) * 100) / 100;
      if (src.photo.dim !== undefined && Number(src.photo.dim) < min) fixes.push('The photo was kept a little darker so the text stays readable on it.');
      const fit = PHOTO_FITS.includes(src.photo.fit) ? src.photo.fit : 'cover';
      recipe.photo = { file: src.photo.file, dim, min, fit, zoom: Math.round(num(src.photo.zoom, 1, MAX_ZOOM, 1) * 100) / 100,
        x: Math.round(num(src.photo.x, 0, 100, 50)), y: Math.round(num(src.photo.y, 0, 100, 50)), ar: Math.round(num(src.photo.ar, 0, 6, 0) * 1000) / 1000 };
    }
    if (src.cards && typeof src.cards === 'object') {
      const look = CARD_LOOKS.includes(src.cards.look) ? src.cards.look : '';
      if (look) { recipe.cards = { look }; if (CARD_TINTS.includes(src.cards.tint)) recipe.cards.tint = src.cards.tint; }
    }
    return { ok: true, recipe, fixes };
  }

  // ── drawing ────────────────────────────────────────────────────────────────────────
  // The CSS `background` value for the whole wall. Every value in it came through hex()/num(), so nothing a recipe contained can reach the page as anything but a color or a number.
  // `aspect` is the screen's width over its height; the photo's size is worked out from it so zoom and drag mean the same thing in the editor's preview and on the wall.
  function bgCss(r, aspect) {
    const st = r.palette.background, a = r.background.angle;
    const grad = `linear-gradient(${a}deg, ${st.join(', ')})`;
    if (r.photo) {      // the photo, under a veil in the theme's own direction (dark themes darken it, light themes wash it out) so the text keeps its contrast
      const veil = r.mood === 'light' ? '255,255,255' : '0,0,0';
      const p = r.photo, fit = p.fit || 'cover', zoom = p.zoom || 1, px = p.x == null ? 50 : p.x, py = p.y == null ? 50 : p.y;
      let size = 'cover';
      if (fit === 'stretch') size = zoom === 1 ? '100% 100%' : `${zoom * 100}% ${zoom * 100}%`;
      else if (p.ar > 0 && aspect > 0 && (zoom !== 1 || fit === 'contain')) {
        // the picture's own shape against the screen's: 'cover' makes the shorter side match, 'contain' the longer; zoom scales that
        const wide = p.ar > aspect, cover = fit === 'cover';
        size = (wide === cover) ? `auto ${Math.round(zoom * 10000) / 100}%` : `${Math.round(zoom * 10000) / 100}% auto`;
      } else if (fit === 'contain') size = 'contain';
      const layer = `url('/uploads/${p.file}') ${px}% ${py}% / ${size} no-repeat`;
      const under = fit === 'cover' ? st[0] : grad;      // bars beside a "fit inside" photo show the theme's own colors
      return `linear-gradient(rgba(${veil},${p.dim}), rgba(${veil},${p.dim})), ${layer}, ${under}`;
    }
    const surface = surfaceCss(r, aspect); if (surface) return `${surface}, ${grad}`;
    switch (r.background.style) {
      case 'solid': return st[0];
      case 'radial': return `radial-gradient(circle at 50% 35%, ${st.join(', ')})`;
      case 'stripes': return `repeating-linear-gradient(${a}deg, rgba(255,255,255,0.045) 0 18px, rgba(0,0,0,0.045) 18px 36px), ${grad}`;
      case 'dots': return `radial-gradient(rgba(255,255,255,0.09) 1.6px, transparent 2px) 0 0 / 28px 28px, ${grad}`;
      case 'aurora': {
        const c = (i) => st[i % st.length];
        return `radial-gradient(ellipse at 15% 20%, ${mix(c(1), c(0), 0.2)}cc, transparent 55%), radial-gradient(ellipse at 85% 30%, ${mix(c(2), r.palette.accent, 0.35)}99, transparent 50%), radial-gradient(ellipse at 50% 100%, ${r.palette.accent}66, transparent 60%), ${st[0]}`;
      }
      default: return grad;
    }
  }
  // A small swatch for lists (same colors as the wall, no pattern)
  function swatchCss(r) {
    const st = r.palette.background;
    if (r.photo) return `url('/uploads/${r.photo.file}') center / cover no-repeat, ${st[0]}`;
    const surface = surfaceCss(r, 16 / 9); if (surface) return `${surface.replace('100% 100%', 'cover')}, linear-gradient(160deg, ${st.join(', ')})`;
    return r.background.style === 'solid' ? st[0] : `linear-gradient(160deg, ${st.join(', ')})`;
  }
  // wood, linen, brick...: light and shadow only, drawn in theme-scenes.js, so the theme keeps its own colors under it ('' for the other styles)
  function surfaceCss(r, aspect) { const T = root.ThemeScenes; return T && T.TEXTURES.includes(r.background.style) ? T.textureCss(r.background.style, aspect || 16 / 9) : ''; }
  // What the wall should spawn for each decoration: plain numbers and a string, never markup the wall has not built itself
  function decorationSpecs(r) { return (r.decorations || []).map((d) => ({ ...d, char: d.glyph || SHAPES[d.shape] || '' })); }

  // ── making a recipe from colors (a photo's palette, or colors picked by hand) ─────────────────────────────────────
  // Median-cut-free, small and predictable: bucket the pixels by hue/lightness, take the biggest buckets, drop near-duplicates. `pixels` is a flat RGBA array (canvas ImageData.data).
  function paletteFromPixels(pixels, want) {
    const buckets = new Map();
    for (let i = 0; i + 3 < pixels.length; i += 4) {
      if (pixels[i + 3] < 200) continue;
      const k = (pixels[i] >> 5) + ',' + (pixels[i + 1] >> 5) + ',' + (pixels[i + 2] >> 5);
      const b = buckets.get(k) || { n: 0, r: 0, g: 0, b: 0 };
      b.n++; b.r += pixels[i]; b.g += pixels[i + 1]; b.b += pixels[i + 2]; buckets.set(k, b);
    }
    const all = [...buckets.values()].sort((a, b) => b.n - a.n).map((b) => toHex([b.r / b.n, b.g / b.n, b.b / b.n]));
    const out = [];
    for (const c of all) {
      if (out.every((o) => { const x = rgbOf(o), y = rgbOf(c); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) > 90; })) out.push(c);
      if (out.length >= (want || 5)) break;
    }
    return out;
  }
  // The least veil that keeps text readable on this picture: looks at how bright its brightest parts are (the 92nd percentile of lightness, so one glint does not force a
  // dark wall) and finds the smallest veil, in steps of 0.05, that gives the text 4.5:1 there. A dark theme uses a black veil, a light one a white veil.
  function photoMinDim(pixels, mood) {
    const px = [];
    for (let i = 0; i + 3 < pixels.length; i += 4) if (pixels[i + 3] >= 200) px.push([pixels[i], pixels[i + 1], pixels[i + 2]]);
    if (!px.length) return 0.5;
    const light = mood === 'light';
    // the part of the picture that is hardest for the text: bright for light text, dark for dark text
    px.sort((a, b) => (light ? lum(toHex(a)) - lum(toHex(b)) : lum(toHex(b)) - lum(toHex(a))));
    const hard = px[Math.floor(px.length * 0.08)] || px[0];
    const text = light ? TEXT_DARK : TEXT_LIGHT, veil = light ? '#ffffff' : '#000000';
    for (let d = 0; d <= MAX_DIM + 1e-9; d += 0.05) if (contrast(text, mix(toHex(hard), veil, d)) >= MIN_TEXT_CONTRAST) return Math.round(d * 100) / 100;
    return MAX_DIM;
  }
  // colors (any number, from a photo or a picker) -> a finished recipe. The darkest becomes the base of the background, the most colorful one the accent.
  function fromColors(colors, opts) {
    const cs = (colors || []).map(hex).filter(Boolean);
    if (!cs.length) return { ok: false, error: 'No colors to make a theme from.', fixes: [] };
    const o = opts || {};
    const byLum = cs.slice().sort((a, b) => lum(a) - lum(b));
    const light = o.mood === 'light';
    const base = light ? byLum[byLum.length - 1] : byLum[0];
    const second = light ? (byLum[byLum.length - 2] || base) : (byLum[1] || base);
    const vivid = cs.slice().sort((a, b) => hsl(b)[1] * (1 - Math.abs(hsl(b)[2] - 0.5)) - hsl(a)[1] * (1 - Math.abs(hsl(a)[2] - 0.5)))[0];
    // pull the background toward the base so it stays calm behind widgets: a photo's brightest colors would make a loud wall
    const calm = (c) => (light ? mix(c, '#ffffff', 0.35) : mix(c, '#000000', 0.45));
    const stops = [calm(base), calm(second === base ? mix(base, vivid, 0.25) : second)];
    return normalize({ name: o.name, palette: { background: stops, accent: vivid, text: light ? TEXT_DARK : TEXT_LIGHT }, background: { style: o.style || 'linear', angle: 160 }, decorations: o.decorations || [] }, o);
  }

  const api = { photoMinDim, PHOTO_FILE, PHOTO_FITS, MAX_ZOOM, normalize, bgCss, swatchCss, decorationSpecs, fromColors, paletteFromPixels, contrast, hex, cleanGlyph, BG_STYLES, MOTIONS, SHAPES, FONTS, CARD_LOOKS, CARD_TINTS, MAX_DECORATIONS, NAME_MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ThemeRecipe = api;
})(typeof window !== 'undefined' ? window : globalThis);
