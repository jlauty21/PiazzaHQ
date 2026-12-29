// Puts the drawn scenery of a holiday or season theme behind the wall (the pictures themselves are in public/js/shared/theme-scenes.js) and
// the drawn shapes that drift over it. Called by applyTheme(), which has already cleared the background and the particles of the theme before.
const sceneRatio = () => { const bg = document.getElementById('theme-bg'); return ((bg && bg.offsetWidth) || window.innerWidth || 16) / ((bg && bg.offsetHeight) || window.innerHeight || 9); };
let _sceneShape = 0;
const BUSY_SURFACES = ['wood', 'brick', 'marble', 'lines', 'linen'];     // under a home-made theme: these get panels in the theme's own color
function applyScene(theme, rec) {
  const body = document.body, bg = document.getElementById('theme-bg'), on = !!theme && ThemeScenes.has(theme);
  _sceneShape = 0;
  if (on && bg) { const q = sceneRatio(); _sceneShape = Math.round(q * 50); bg.style.background = ThemeScenes.css(theme, q); }
  // the soft panel behind the calendar and the lists (css/display/13-theme-scenes.css)
  const panel = on && ThemeScenes.PANELS[theme];
  const mine = !on && rec && !rec.photo && BUSY_SURFACES.includes(rec.background.style) && ThemeRecipe.hex(rec.palette.background[0]);
  if (mine) { body.dataset.scene = rec.mood === 'light' ? 'light' : 'dark'; body.style.setProperty('--scene-panel', [1, 3, 5].map((i) => parseInt(mine.slice(i, i + 2), 16)).join(',')); }
  else if (panel) { body.dataset.scene = ThemeScenes.isLight(theme) ? 'light' : 'dark'; body.style.setProperty('--scene-panel', panel); }
  else { delete body.dataset.scene; body.style.removeProperty('--scene-panel'); }
}
// Turning the screen or resizing the window: the scene is drawn again for the new shape
window.addEventListener('resize', () => {
  const theme = String((typeof displayConfig !== 'undefined' && displayConfig && displayConfig.theme) || '').trim();
  if (!_sceneShape || !ThemeScenes.has(theme)) return;
  if (Math.round(sceneRatio() * 50) !== _sceneShape) applyScene(theme);
});

// What drifts over the scene. Returns false when the theme has its own particles elsewhere (or none).
// h = the helpers of applyTheme: make (a count, scaled by the screen's effect density; "Off" makes none), el (one particle), rnd, rndSize (scaled by the effect size)
function applySceneFx(theme, h) {
  // the small shapes are drawn half as large again as their numbers say, so they are seen from across a room, and a little more on a tall screen (where everything is scaled by its narrow width)
  const tall = sceneRatio() < 1 ? 1.35 : 1, big = (a, b) => h.rndSize(a * 1.5 * tall, b * 1.5 * tall);
  const { make, el, rnd, rndSize } = h, G = ThemeScenes.glyph, pick = (list, i) => list[i % list.length];
  const box = (w, ratio) => `width:${w.toFixed(1)}px;height:${(w * ratio).toFixed(1)}px;`;
  const fall = (html, w, ratio, sway, slow = 1) => el(html, `left:${rnd(0, 100).toFixed(1)}%;${box(w, ratio)}--drift:${rnd(-sway, sway).toFixed(0)}px;animation:fx-fall ${rnd(9, 17) * slow}s linear ${rnd(-17, 0) * slow}s infinite;`);
  const rise = (html, w, ratio, sway, more = '') => el(html, `left:${rnd(0, 100).toFixed(1)}%;${box(w, ratio)}${more}--drift:${rnd(-sway, sway).toFixed(0)}px;animation:fx-rise ${rnd(10, 19)}s linear ${rnd(-19, 0)}s infinite;`);
  // straight across the screen, left to right or back; y in percent of the height
  const cross = (html, w, ratio, yMin, yMax, slope, durMin, durMax, flip, more = '') => {
    const right = Math.random() < 0.5, y = rnd(yMin, yMax);
    return el(`<div style="width:100%;height:100%;${flip && !right ? 'transform:scaleX(-1)' : ''}">${html}</div>`, `top:0;${more}--x0:${right ? -12 : 108}vw;--x1:${right ? 108 : -12}vw;--y0:${y.toFixed(1)}vh;--y1:${(y + rnd(-slope, slope)).toFixed(1)}vh;--face:0deg;`
      + `${box(w, ratio)}animation:fx-flypath ${rnd(durMin, durMax)}s linear ${rnd(-durMax, 0)}s infinite;`);
  };
  const dot = (color, glow) => `<div style="width:100%;height:100%;border-radius:50%;background:${color};${glow ? `box-shadow:0 0 6px 2px ${glow}` : ''}"></div>`;

  if (theme === 'christmas') {            // indoors: the lights of the tree and the fire twinkle
    make(26, (i) => { const w = big(4, 9), c = pick(['255,210,122', '255,150,90', '255,240,200'], i); return el(dot(`rgba(${c},.9)`, `rgba(${c},.4)`), `left:${rnd(1, 99).toFixed(1)}%;top:${rnd(3, 90).toFixed(1)}%;${box(w, 1)}animation:fx-twinkle ${rnd(3, 7)}s ease-in-out ${rnd(-7, 0)}s infinite;`); });
  } else if (theme === 'christmasnight') {
    make(24, () => fall(G('flake', 'rgba(255,255,255,.92)'), big(14, 30), 1, 40));
    make(26, () => fall(dot('rgba(255,255,255,.85)'), big(3, 8), 1, 40));
  } else if (theme === 'autumn') {
    make(22, (i) => fall(i % 2 ? G('leaf', pick(['#e0862f', '#e8b04a', '#a8522a'], i)) : G('maple', pick(['#c9502a', '#e0862f', '#b83f22'], i)), big(18, 34), 1.2, 70));
  } else if (theme === 'thanksgiving') {
    make(16, (i) => i % 4 === 3 ? fall(G('acorn'), big(16, 24), 1.2, 30) : i % 4 === 1 ? fall(G('wheat'), big(14, 20), 2.5, 50) : fall(G('leaf', pick(['#c9652a', '#e0a040', '#a83a2e'], i)), big(16, 28), 1.5, 60));
  } else if (theme === 'halloween') {
    make(11, (i) => cross(G('bat', i % 3 ? '#07030e' : '#4a2f78'), rndSize(42 * tall, 100 * tall), .5, 4, 62, 18, 16, 30, false));
  } else if (theme === 'hanukkah') {
    make(20, () => rise(dot('rgba(255,208,110,0.55)', 'rgba(255,208,110,0.35)'), big(5, 13), 1, 25));
    make(8, (i) => rise(G('david', i % 2 ? '#f2c94c' : '#bcd4ff'), big(18, 30), 1, 30, 'opacity:.8;'));
  } else if (theme === 'valentine') {
    make(18, (i) => rise(G('heart', pick(['#ff7d97', '#ffb3c1', '#e8506e', '#ffd0d9'], i)), big(16, 34), .83, 40));
  } else if (theme === 'spring') {
    make(20, (i) => i % 3 ? fall(G('petal', pick(['#f7a8c0', '#fbd0dd', '#f4bfd0'], i)), big(12, 20), 1.25, 80) : fall(G('blossom', pick(['#f7a8c0', '#ffffff', '#fbc4d4'], i)), big(18, 30), 1, 70));
  } else if (theme === 'nautical') {
    const sea = sceneRatio() < 1 ? [77, 84] : [64, 78];      // the boats stay on the water of the scene
    make(3, (i) => i === 2 ? cross(G('motor'), rndSize(46, 62), .565, sea[0] + 5, sea[1] + 5, .6, 60, 95, true) : cross(G('sail', pick(['#fbf3df', '#f6d9b0'], i), pick(['#7b2f2a', '#23566b'], i)), rndSize(44, 82), 1.2, sea[0], sea[1], .6, 70, 120, true));
    make(6, () => cross(G('gull'), rndSize(34 * tall, 62 * tall), .4, 4, 44, 10, 26, 48, false, 'opacity:.8;'));
  } else return false;
  return true;
}
