// Drawing a theme recipe on the wall (see public/js/shared/theme-recipe.js for the format). A screen uses one when its theme is `recipe:<id>`; the display config
// carries the recipe (displayConfig.themeRecipe), so there is no second request. Everything is re-checked with ThemeRecipe.normalize() here, so even a damaged or hand-edited
// recipe can only ever become colors, numbers and an emoji.
// A layout switcher preset can switch to a recipe theme without the config having been fetched again: fetch that one recipe, then draw again.
let _recipeFetching = 0;
function ensureRecipeLoaded() {
  const t = String(displayConfig.theme || ''), m = /^recipe:(\d+)$/.exec(t);
  if (!m) return;
  const id = Number(m[1]);
  if ((displayConfig.themeRecipe && displayConfig.themeRecipe.id === id) || _recipeFetching === id) return;
  _recipeFetching = id;
  fetch('/api/theme-recipes/' + id).then((r) => (r.ok ? r.json() : null)).then((r) => {
    _recipeFetching = 0;
    if (r && r.recipe && displayConfig.theme === t) { displayConfig.themeRecipe = { id: r.id, name: r.name, recipe: r.recipe }; applyTheme(); }
  }).catch(() => { _recipeFetching = 0; });
}
function recipeThemeOf() {
  try {
    const m = /^recipe:(\d+)$/.exec(String(displayConfig && displayConfig.theme || ''));
    if (!m || !displayConfig.themeRecipe || displayConfig.themeRecipe.id !== Number(m[1]) || !displayConfig.themeRecipe.recipe) return null;
    const n = ThemeRecipe.normalize(displayConfig.themeRecipe.recipe, { allowPhoto: true });   // the server already decided who may have a photo
    return n.ok ? n.recipe : null;
  } catch { return null; }
}
const recipeIsLight = () => { const r = recipeThemeOf(); return !!r && r.mood === 'light'; };

// background, accent colors and text color of the recipe; cleared again for any other theme (called at the start of every applyTheme)
function applyRecipeLook(rec) {
  const bg = document.getElementById('theme-bg');
  const body = document.body;
  if (bg) { bg.style.background = ''; bg.style.backgroundSize = ''; }
  ['--accent', '--accent2'].forEach((p) => body.style.removeProperty(p));
  if (!rec) return;
  if (bg) bg.style.background = ThemeRecipe.bgCss(rec, (bg.offsetWidth || window.innerWidth) / (bg.offsetHeight || window.innerHeight || 1));
  body.style.setProperty('--accent', rec.palette.accent);
  body.style.setProperty('--accent2', rec.palette.accent2);
}

// the particles: one group per decoration, using the same helpers as the built-in themes (make = count scaled by the screen's effect density, el = a particle, rnd, rndSize)
function applyRecipeFx(h, rec) {
  const { make, el, rnd, rndSize } = h;
  for (const d of ThemeRecipe.decorationSpecs(rec)) {
    const color = d.color || rec.palette.accent;
    make(d.count, () => {
      const size = rndSize(d.size * 0.6, d.size * 1.2), left = rnd(0, 100);
      let inner, style = `left:${left.toFixed(1)}%;opacity:${d.opacity};`;
      if (d.shape === 'circle') inner = `<div style="width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;border-radius:50%;background:${color}"></div>`;
      else if (d.shape === 'ring') inner = `<div style="width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;border-radius:50%;border:2px solid ${color}"></div>`;
      else { inner = d.char; style += `font-size:${size.toFixed(1)}px;line-height:1;` + (d.shape ? `color:${color};` : ''); }
      const drift = `--drift:${rnd(-60, 60).toFixed(0)}px;`;
      if (d.motion === 'twinkle') return el(inner, `${style}top:${rnd(2, 92).toFixed(1)}%;animation:fx-twinkle ${rnd(2.5, 6).toFixed(2)}s ease-in-out ${rnd(-6, 0).toFixed(2)}s infinite;`);
      if (d.motion === 'rise') return el(inner, `${style}${drift}animation:fx-rise ${rnd(9, 18).toFixed(2)}s linear ${rnd(-18, 0).toFixed(2)}s infinite;`);
      if (d.motion === 'float') return el(inner, `${style}--drift:${rnd(-140, 140).toFixed(0)}px;animation:fx-rise ${rnd(22, 36).toFixed(2)}s ease-in-out ${rnd(-36, 0).toFixed(2)}s infinite;`);
      return el(inner, `${style}${drift}animation:fx-fall ${rnd(8, 16).toFixed(2)}s linear ${rnd(-16, 0).toFixed(2)}s infinite;`);
    });
  }
}

// A surface (wood, linen...) is drawn for the screen's shape. A photo that is zoomed, fitted inside or stretched is sized from the screen's shape, so it is worked out again when that shape changes (turning the screen, a window resize)
let _recipePhotoShape = 0;
window.addEventListener('resize', () => {
  const r = recipeThemeOf();
  if (!r || !(r.photo ? (r.photo.fit !== 'cover' || r.photo.zoom !== 1) : ThemeScenes.TEXTURES.includes(r.background.style))) return;
  const bg = document.getElementById('theme-bg'); if (!bg) return;
  const shape = Math.round(((bg.offsetWidth || window.innerWidth) / (bg.offsetHeight || window.innerHeight || 1)) * 100);
  if (shape === _recipePhotoShape) return;
  _recipePhotoShape = shape;
  bg.style.background = ThemeRecipe.bgCss(r, shape / 100);
});
