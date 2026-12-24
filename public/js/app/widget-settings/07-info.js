// ── Settings of the info, photo and text widgets ── (each: [what is drawn, what is wired]; see WS_SMALL in 05-weather.js)
const wsText1 = (id, label, value, hint = '', more = '') => wsField(label, `<input class="form-input" id="${id}" value="${escapeHtml(value || '')}" placeholder="${hint}"${more}>`);
const wsInputs = (w, map) => Object.entries(map).forEach(([id, key]) => wsOn(id, 'input', (e) => { w[key] = e.target.value; }));
const WS_FONTS = [
  ['Clean / Sans', [['Inter', 'Inter'], ['Montserrat', 'Montserrat'], ['Oswald', 'Oswald'], ['Bebas Neue', 'Bebas Neue']]],
  ['Classic / Serif', [['Playfair Display', 'Playfair Display'], ['Merriweather', 'Merriweather'], ['Georgia', 'Georgia']]],
  ['Cursive / Fancy', [['Dancing Script', 'Dancing Script (cursive)'], ['Pacifico', 'Pacifico (fun script)'], ['Great Vibes', 'Great Vibes (elegant)'], ['Sacramento', 'Sacramento (delicate)'], ['Satisfy', 'Satisfy (casual)'], ['Caveat', 'Caveat (handwritten)']]],
  ['Playful / Display', [['Lobster', 'Lobster'], ['Comfortaa', 'Comfortaa'], ['Righteous', 'Righteous']]],
];
const WS_EMOJI = ['🌿', '🪴', '🌱', '🍃', '🌵', '🌴', '🍀', '🌸', '🌼', '🌻', '🍁', '🦋', '⭐', '✨', '💫', '🎈', '🎉', '☀️', '🌙', '☁️', '❤️', '🐝', '🌈', '🔥'];
const WP_BAD = 'That is not a web address. It has to start with http:// or https://', WP_OK = 'Starts with http:// or https://';

Object.assign(WS_SMALL, {
  news: [(w) => { const n = w.newsMaxItems || 8; return wsGroup('', wsSlider('news-max-range', 'Headlines to Show', n, { min: 3, max: 15, text: n }) + wsSize('news-font-range', w.newsFontPx || 13, 8, 48)); },
    (w) => { wsRange('news-max-range', (v) => { w.newsMaxItems = v; }, String); wsRange('news-font-range', (v) => { w.newsFontPx = v; }); }],
  onthisday: [(w) => { const n = w.otdMaxItems || 4; return wsGroup('', wsSlider('otd-max-range', 'Events to show', n, { min: 1, max: 6, text: n }) + wsSize('otd-font-range', w.otdFontPx || 15, 8, 64) + wsNote('From Wikipedia, with a different pick each day.')); },
    (w) => { wsRange('otd-max-range', (v) => { w.otdMaxItems = v; }, String); wsRange('otd-font-range', (v) => { w.otdFontPx = v; }); }],
  dailyquote: [(w) => wsGroup('', wsSize('dq-font-range', w.dqFontPx || 20, 10, 80)), (w) => { wsRange('dq-font-range', (v) => { w.dqFontPx = v; }); }],
  version: [(w) => wsGroup('', wsText1('ver-title', 'Title', w.verTitle, 'Piazza HQ', ' maxlength="40"') + wsSize('ver-font-range', w.verFontPx || 20, 10, 64) + wsSwitch('ver-screens', "Show every screen's version", w.verShowScreens)),
    (w) => { wsOn('ver-title', 'input', (e) => { const v = e.target.value.trim(); if (v) w.verTitle = v; else delete w.verTitle; }); wsRange('ver-font-range', (v) => { w.verFontPx = v; }); wsOn('ver-screens', 'change', (e) => { if (e.target.checked) w.verShowScreens = true; else delete w.verShowScreens; }); }],
  travel: [(w) => wsGroup('', wsText1('tv-origin', 'From', w.travelOrigin, 'e.g. Home, or a full address') + wsText1('tv-destination', 'To', w.travelDestination, 'e.g. 123 Main St, Columbus, OH')
      + wsSeg('tv-mode', 'Mode', [['driving', 'Driving'], ['walking', 'Walking'], ['bicycling', 'Bicycling']], w.travelMode || 'driving') + wsText1('tv-label', 'Title', w.travelLabel || 'Travel Time', 'e.g. To Work') + wsSize('tv-font-range', w.travelFontPx || 18, 8, 72)
      + wsNote('Does not count traffic. For that, add a Google Maps key in Settings, Travel Time.')),
    (w) => { wsInputs(w, { 'tv-label': 'travelLabel', 'tv-origin': 'travelOrigin', 'tv-destination': 'travelDestination' }); wsPicks(w, { 'tv-mode': 'travelMode' }); wsRange('tv-font-range', (v) => { w.travelFontPx = v; }); }],
  stocks: [(w) => wsGroup('', wsField('Stocks and crypto', `<div class="ws-find"><input class="form-input" id="w-ticker-input" type="text" placeholder="e.g. AAPL or BTC-USD" autocomplete="off" autocapitalize="characters"><button type="button" class="btn btn-primary" id="w-ticker-add-btn">Add</button></div><div class="ws-chips ws-tickers" id="w-ticker-chips"></div>`)
      + wsField('Popular crypto', `<div class="ws-chips">${[['BTC-USD', 'Bitcoin'], ['ETH-USD', 'Ethereum'], ['SOL-USD', 'Solana'], ['DOGE-USD', 'Dogecoin']].map(([s, t]) => `<button type="button" class="ws-chip-btn w-crypto-quickadd" data-sym="${s}">+ ${t}</button>`).join('')}</div>`)
      + wsField('Show Indices', wsChips('stock-index', [['hideDow', 'Dow Jones', !w.hideDow], ['hideNasdaq', 'Nasdaq', !w.hideNasdaq], ['hideSP', 'S&amp;P 500', !w.hideSP]])) + wsSize('stock-font-range', w.stockFontPx || 14, 8, 96)),
  (w) => {
    if (!Array.isArray(w.stockTickers)) w.stockTickers = [];
    const draw = () => {
      $('w-ticker-chips').innerHTML = w.stockTickers.map((t) => `<span class="ws-tag">${escapeHtml(t)}<button type="button" class="w-ticker-remove-btn" data-ticker="${escapeHtml(t)}" aria-label="Remove">✕</button></span>`).join('');
      document.querySelectorAll('.w-ticker-remove-btn').forEach((b) => b.addEventListener('click', () => { w.stockTickers = w.stockTickers.filter((t) => t !== b.dataset.ticker); draw(); autoSaveLayout(); }));      // a button: the panel's own auto-save does not see it
    };
    const add = (v) => { v = String(v || '').trim().toUpperCase(); if (!v || w.stockTickers.includes(v)) return; w.stockTickers.push(v); draw(); autoSaveLayout(); };
    const typed = () => { add($('w-ticker-input').value); $('w-ticker-input').value = ''; };
    draw(); wsOn('w-ticker-add-btn', 'click', typed); wsOn('w-ticker-input', 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); typed(); } });
    document.querySelectorAll('.w-crypto-quickadd').forEach((b) => b.addEventListener('click', () => add(b.dataset.sym)));
    document.querySelectorAll('.stock-index').forEach((c) => c.addEventListener('change', () => { w[c.value] = !c.checked; }));
    wsRange('stock-font-range', (v) => { w.stockFontPx = v; });
  }],
  photo: [(w) => {
    const pick = w.photoMode === 'selected', fade = w.photoFadeTransition !== false, secs = [['', 'Same as in Settings'], ['5', '5 seconds'], ['10', '10 seconds'], ['20', '20 seconds'], ['30', '30 seconds'], ['60', '1 minute'], ['300', '5 minutes']];
    return wsGroup('', wsSeg('photo-mode-select', 'Which Photos', [['all', 'All photos'], ['selected', 'Only some']], pick ? 'selected' : 'all') + wsRow('photo-pick-row', pick, `<div class="settings-row"><div id="photo-pick-grid" class="ws-photos">${wsNote('Loading photos…')}</div></div>`)
        + wsSelect('photo-tag-select', 'Tag', [['', 'All tags'], ...(window._photoTags || []).map((t) => [escapeHtml(t), escapeHtml(t)])], escapeHtml(w.photoTag || ''))
        + wsTiles('photo-fit-select', 'Fit', WS_FITS, w.photoFit || 'cover') + wsRow('photo-autoblurbg-row', w.photoFit === 'auto', wsSwitch('photo-autoblurbg', 'Blurred photo behind the gaps', w.photoAutoBlurBg !== false)))
      + wsGroup('Slideshow', wsSelect('photo-interval-select', 'Change every', secs, String(w.photoInterval || '')) + wsSwitch('photo-shuffle', 'Shuffle Order', w.photoShuffle) + wsSwitch('photo-fadetransition', 'Fade between photos', fade)
        + wsRow('photo-fadeduration-row', fade, wsSeg('photo-fadeduration-select', 'Seconds for the fade', ['1', '2', '3', '4', '5', '8'].map((n) => [n, n]), String(parseFloat(w.photoFadeDuration) || 2))))
      + wsMore('Background and soft edges', wsSwitch('photo-fullscreen-bg-toggle', 'Behind the whole screen', w.photoFullscreenBg, { help: 'Fills the display, behind all other widgets' })
        + [['top', 'Soft edge at the top'], ['bottom', 'Soft edge at the bottom'], ['left', 'Soft edge on the left'], ['right', 'Soft edge on the right']].map(([k, t]) => wsSlider('pw-fade-' + k, t, w['fade' + k[0].toUpperCase() + k.slice(1)] || 0, { min: 0, max: 300, step: 5 })).join(''));
  }, (w) => {
    wsOn('photo-mode-select', 'change', (e) => { w.photoMode = e.target.value; wsShow('photo-pick-row', w.photoMode === 'selected'); if (w.photoMode === 'selected') loadPhotoPickGrid(w); });
    wsOn('photo-fullscreen-bg-toggle', 'change', (e) => { w.photoFullscreenBg = e.target.checked; rebuildCanvas(); });
    wsOn('photo-fit-select', 'change', (e) => { w.photoFit = e.target.value; wsShow('photo-autoblurbg-row', w.photoFit === 'auto'); });
    wsOn('photo-fadetransition', 'change', (e) => { w.photoFadeTransition = e.target.checked; wsShow('photo-fadeduration-row', e.target.checked); });
    wsOn('photo-fadeduration-select', 'change', (e) => { w.photoFadeDuration = parseFloat(e.target.value); }); wsOn('photo-interval-select', 'change', (e) => { w.photoInterval = e.target.value ? parseInt(e.target.value, 10) : null; });
    wsPicks(w, { 'photo-tag-select': 'photoTag' }); wsFlips(w, { 'photo-autoblurbg': 'photoAutoBlurBg', 'photo-shuffle': 'photoShuffle' });
    ['Top', 'Bottom', 'Left', 'Right'].forEach((k) => wsRange('pw-fade-' + k.toLowerCase(), (v) => { w['fade' + k] = v; }));
    if (w.photoMode === 'selected') loadPhotoPickGrid(w);
  }],
  webpage: [(w) => {
    const num = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; }, zoom = num(w.wpZoom, 25, 300, 100), down = num(w.wpScrollY, 0, 10000, 0);
    return wsGroup('', wsText1('wp-url', 'Web address', w.wpUrl, 'https://example.com/page', ' autocapitalize="none" spellcheck="false"') + `<p class="ws-note" id="wp-url-hint">${w.wpUrl && !wpUrlOk(w.wpUrl) ? WP_BAD : WP_OK}</p>`
      + wsSlider('wp-zoom', 'Zoom', zoom, { min: 25, max: 300, step: 5, text: zoom + '%' }) + wsSlider('wp-scroll-y', 'Start further down', Math.min(6000, down), { min: 0, max: 6000, step: 25, text: down + 'px' })
      + wsSelect('wp-refresh', 'Reload the page', [['0', 'Never'], ['5', 'Every 5 minutes'], ['15', 'Every 15 minutes'], ['60', 'Every hour']], String(parseInt(w.wpRefreshMin, 10) || 0)) + wsText1('wp-title', 'Title', w.wpTitle, 'e.g. Homework this week')
      + wsSwitch('wp-keep-login', 'Let this page keep its sign-in', w.wpKeepLogin, { help: 'Only for a page you trust, on another device than this one, like Home Assistant' })
      + wsNote('Stays blank? Many large sites do not let other pages show them. Your own simple pages work best.'));
  }, (w) => {
    wsOn('wp-url', 'input', (e) => { w.wpUrl = e.target.value.trim(); $('wp-url-hint').textContent = w.wpUrl && !wpUrlOk(w.wpUrl) ? WP_BAD : WP_OK; }); wsInputs(w, { 'wp-title': 'wpTitle' }); wsFlips(w, { 'wp-keep-login': 'wpKeepLogin' });
    wsOn('wp-refresh', 'change', (e) => { w.wpRefreshMin = parseInt(e.target.value, 10) || 0; }); wsRange('wp-zoom', (v) => { w.wpZoom = v; }, (v) => v + '%'); wsRange('wp-scroll-y', (v) => { w.wpScrollY = v; });
  }],
  qrcode: [(w) => {
    const wifi = w.qrPreset === 'wifi';
    return wsGroup('', wsSeg('qr-preset', 'What it opens', [['text', 'Link or text'], ['wifi', 'Your Wi-Fi']], wifi ? 'wifi' : 'text')
      + wsRow('qr-text-row', !wifi, wsField('Content', `<textarea class="form-input" id="qr-content" rows="2" placeholder="https://example.com or any text">${escapeHtml(w.qrContent || '')}</textarea>`))
      + wsRow('qr-wifi-rows', wifi, wsText1('qr-ssid', 'Network Name (SSID)', w.qrSSID, 'e.g. HomeWiFi') + wsText1('qr-password', 'Password', w.qrPassword, 'Network password', ' type="text"') + wsSeg('qr-encryption', 'Security', [['WPA', 'WPA/WPA2'], ['WEP', 'WEP'], ['nopass', 'None']], w.qrEncryption || 'WPA') + wsNote('Guests scan it and are online. The password is kept in this layout.'))
      + wsText1('qr-title', 'Title', w.qrTitle, 'e.g. Join Our WiFi') + wsSlider('qr-size-range', 'Size', w.qrSizePx || 180, { min: 80, max: 500, step: 10 }) + wsSize('qr-font-range', w.qrFontPx || 14, 8, 56));
  }, (w) => {
    wsOn('qr-preset', 'change', (e) => { w.qrPreset = e.target.value; wsShow('qr-text-row', w.qrPreset === 'text'); wsShow('qr-wifi-rows', w.qrPreset === 'wifi'); });
    wsInputs(w, { 'qr-title': 'qrTitle', 'qr-content': 'qrContent', 'qr-ssid': 'qrSSID', 'qr-password': 'qrPassword' }); wsPicks(w, { 'qr-encryption': 'qrEncryption' }); wsRange('qr-size-range', (v) => { w.qrSizePx = v; }); wsRange('qr-font-range', (v) => { w.qrFontPx = v; });
  }],
  text: [(w) => { const font = w.textFontFamily || 'Inter'; return wsGroup('', wsField('Text', `<textarea class="form-input" id="text-content" rows="3" placeholder="Type anything…">${escapeHtml(w.textContent || '')}</textarea>`)
      + wsSeg('text-preset', 'Style', [['plain', 'Plain'], ['heading', 'Heading'], ['label', 'Label']], w.textPreset || 'plain')
      + wsField('Font', `<select class="form-input" id="text-font-family">${WS_FONTS.map(([g, list]) => `<optgroup label="${g}">${list.map(([v, t]) => `<option value="${v}"${v === font ? ' selected' : ''}>${t}</option>`).join('')}</optgroup>`).join('')}</select><div id="text-font-sample" class="ws-sample">The quick brown fox 123</div>`)
      + `<div id="text-font-row">${wsSlider('text-font-range', 'Text Size', w.textFontPx || 28, { min: 10, max: 480, step: 2 })}</div>` + wsSeg('text-weight', 'Weight', [['normal', 'Normal'], ['500', 'Medium'], ['bold', 'Bold']], w.textWeight || 'normal') + wsAlign('text-align', 'Alignment', w.textAlign)); },
  (w) => {
    wsInputs(w, { 'text-content': 'textContent' }); wsPicks(w, { 'text-weight': 'textWeight', 'text-align': 'textAlign' }); wsRange('text-font-range', (v) => { w.textFontPx = v; });
    wsOn('text-preset', 'change', (e) => { w.textPreset = e.target.value; [w.textFontPx, w.textWeight] = ({ heading: [48, 'bold'], label: [16, '500'] })[w.textPreset] || [28, 'normal']; drawWidgetSettingsPanel(); });      // its own size and weight to start from
    const sample = () => { const f = w.textFontFamily || 'Inter'; ensureWebFont(f); $('text-font-sample').style.fontFamily = cssFontStack(f); };
    sample(); wsOn('text-font-family', 'change', (e) => { w.textFontFamily = e.target.value; sample(); });
  }],
  decoration: [(w) => { const cur = w.decorEmoji || '🌿', o = w.decorOpacity ?? 100, r = w.decorRotation || 0; return wsGroup('', wsField('Picture', `<div class="ws-emoji">${WS_EMOJI.map((e) => `<button type="button" class="decor-quickpick" data-emoji="${e}" aria-pressed="${e === cur}">${e}</button>`).join('')}</div>`)
      + wsText1('decor-emoji-input', 'Or Type Any Emoji', cur, '🌿', ' maxlength="8"') + wsSlider('decor-font-range', 'Size', w.decorFontPx || 60, { min: 16, max: 300, step: 2 }) + wsSlider('decor-opacity-range', 'Opacity', o, { min: 10, max: 100, step: 5, text: o + '%' }) + wsSlider('decor-rotation-range', 'Tilt', r, { min: -45, max: 45, text: r + '°' })); },
  (w) => {
    document.querySelectorAll('.decor-quickpick').forEach((b) => b.addEventListener('click', () => { w.decorEmoji = b.dataset.emoji; autoSaveLayout(); drawWidgetSettingsPanel(); })); wsInputs(w, { 'decor-emoji-input': 'decorEmoji' });
    wsRange('decor-font-range', (v) => { w.decorFontPx = v; }); wsRange('decor-opacity-range', (v) => { w.decorOpacity = v; }, (v) => v + '%'); wsRange('decor-rotation-range', (v) => { w.decorRotation = v; }, (v) => v + '°');
  }],
});
