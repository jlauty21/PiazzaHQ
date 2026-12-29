// The drawn, still scenery behind the holiday and season themes, and the small drawn shapes that drift over it.
// Used in two places: the wall display (as the picture on #theme-bg, see applyTheme) and the control app (the previews in the theme picker and the setup wizard).
// Everything is a small SVG made here in code: no image files, nothing to download, sharp on any screen. A scene never moves, so the screen draws it once.
//
// A scene is drawn for the shape of the screen it is on. The shorter side is always 1080 units. Two sets of coordinates:
//   screen  W x H, for the sky and what hangs from the top (bunting, garlands)
//   ground  G x 1080, standing on the bottom edge; a tall screen gets the same ground a little larger, with fewer things in it instead of a cropped picture
// Pure functions, no DOM; the same theme and size always give the same picture. Covered by test/unit/theme-scenes.test.js.
(function (root) {
  'use strict';

  const n1 = (v) => Math.round(v * 10) / 10;

  // ── the drawing tools of one picture ─────────────────────────────────────────────
  function pen(W, H, seed) {
    const tall = H > W, k = tall ? 1.15 : 1, G = W / k;
    let s = seed; const defs = [];
    const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const r = (a, b) => a + (b - a) * R();
    const p = { W, H, G, k, tall, r, R, defs, X: (f) => f * G, many: (n) => Math.max(1, Math.round(n * G / 1920)) };
    const stopsOf = (st) => st.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ''}/>`).join('');
    p.lin = (id, ...st) => { defs.push(`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stopsOf(st)}</linearGradient>`); return `url(#${id})`; };
    p.rad = (id, ...st) => { defs.push(`<radialGradient id="${id}">${stopsOf(st)}</radialGradient>`); return `url(#${id})`; };
    // the sky ends at height `to` of the ground, so its colors meet the horizon on every screen shape
    p.sky = (st, to = 1080) => `<rect width="${W}" height="${n1(H - (1080 - to) * k + 2)}" fill="${p.lin('sk', ...st)}"/>`;
    p.glow = (x, y, rad, c, a) => { const id = 'g' + defs.length; p.rad(id, [0, c, a], [1, c, 0]); return `<circle cx="${n1(x)}" cy="${n1(y)}" r="${rad}" fill="url(#${id})"/>`; };
    p.c = (x, y, rad, c, o) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(rad)}" fill="${c}"${o != null ? ` opacity="${o}"` : ''}/>`;
    p.e = (x, y, a, b, c, o) => `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(a)}" ry="${n1(b)}" fill="${c}"${o != null ? ` opacity="${o}"` : ''}/>`;
    p.b = (x, y, w, h, c, rx = 0) => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${c}"${rx ? ` rx="${rx}"` : ''}/>`;
    p.path = (d, c, more = '') => `<path d="${d}" fill="${c}" ${more}/>`;
    p.line = (d, c, w, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${n1(w)}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
    p.at = (x, y, sc, body, rot = 0) => `<g transform="translate(${n1(x)} ${n1(y)})${rot ? ` rotate(${n1(rot)})` : ''} scale(${Math.round(sc * 1000) / 1000})">${body}</g>`;
    p.stars = (n, depth) => { let o = ''; for (let i = 0; i < n; i++) o += p.c(r(0, W), r(0, H * depth), r(.6, 1.9), '#fff', r(.25, .85).toFixed(2)); return o; };
    p.hill = (y, a, f, ph, c) => {
      const at = (x) => y + a * Math.sin(x * f + ph) + a * .4 * Math.sin(x * f * 2.3 + ph * 2);
      let d = `M-20 1090V${n1(at(-20))}`; for (let x = 20; x <= G + 40; x += 40) d += `L${x} ${n1(at(x))}`;
      return { d: p.path(d + 'V1090Z', c), y: at };
    };
    // ── things that stand on the ground: x, foot y, height
    p.pine = (x, y, h, c, snow) => {
      let o = p.path(`M${n1(x - h * .03)} ${n1(y + 6)}h${n1(h * .06)}v${n1(-h * .2)}h${n1(-h * .06)}Z`, c);
      for (let i = 0; i < 4; i++) {
        const w = h * (.30 - .055 * i), b = y - h * (.12 + .2 * i), t = b - h * .34, q = (...v) => v.map(n1).join(' ');
        o += p.path(`M${q(x, t)} Q${q(x + w * .35, b - h * .12, x + w, b)} Q${q(x, b + h * .045, x - w, b)} Q${q(x - w * .35, b - h * .12, x, t)}Z`, c);
        if (snow) o += p.path(`M${q(x, t)} Q${q(x + w * .3, t + h * .16, x + w * .55, b - h * .075)} Q${q(x + w * .25, b - h * .1, x + w * .1, b - h * .055)} Q${q(x - w * .15, b - h * .11, x - w * .5, b - h * .08)} Q${q(x - w * .25, t + h * .14, x, t)}Z`, snow);
      }
      return o;
    };
    p.tree = (x, y, h, c, trunk) => {
      let o = p.path(`M${n1(x - h * .035)} ${n1(y + 8)} Q${n1(x - h * .01)} ${n1(y - h * .3)} ${n1(x - h * .015)} ${n1(y - h * .5)} h${n1(h * .03)} Q${n1(x + h * .01)} ${n1(y - h * .3)} ${n1(x + h * .035)} ${n1(y + 8)}Z`, trunk);
      for (const [a, b, q] of [[0, .74, .24], [-.17, .6, .19], [.17, .6, .19], [-.09, .82, .17], [.1, .83, .16]]) o += p.c(x + a * h, y - b * h, q * h, c);
      return o;
    };
    // a tree without leaves; `tips` collects the ends of the twigs (for hearts or blossom)
    p.bare = (x, y, h, c, fl = 1, tips = null, deep = 4) => {
      const br = (x, y, a, l, w, d) => {
        const X = x + Math.cos(a) * l, Y = y - Math.sin(a) * l;
        let o = `<path d="M${n1(x)} ${n1(y)} Q${n1((x + X) / 2 + Math.sin(a) * l * .12 * fl)} ${n1((y + Y) / 2)} ${n1(X)} ${n1(Y)}" stroke-width="${n1(w)}"/>`;
        if (tips && d < deep - 1) tips.push([X, Y]);
        if (d > 0) for (const q of [-.55, .42, d > 3 ? .05 : .8]) o += br(X, Y, a + q * fl + r(-.12, .12), l * r(.62, .78), w * .62, d - 1);
        return o;
      };
      return `<g fill="none" stroke="${c}" stroke-linecap="round">${br(x, y, 1.57 + .08 * fl, h * .34, h * .06, deep)}</g>`;
    };
    p.pumpkin = (x, y, w, face, c = ['#c9611c', '#e8782a']) => p.line(`M${n1(x - 3)} ${n1(y - w * .72)}q-2 ${n1(-w * .2)} ${n1(w * .16)} ${n1(-w * .28)}`, '#4d5b2a', w * .1)
      + p.e(x - w * .28, y - w * .36, w * .3, w * .38, c[0]) + p.e(x + w * .28, y - w * .36, w * .3, w * .38, c[0]) + p.e(x, y - w * .36, w * .3, w * .4, c[1])
      + (face ? `<g fill="#ffe08a"><path d="M${n1(x - w * .27)} ${n1(y - w * .42)}l${n1(w * .1)} ${n1(-w * .13)}l${n1(w * .08)} ${n1(w * .13)}Z"/><path d="M${n1(x + w * .09)} ${n1(y - w * .42)}l${n1(w * .08)} ${n1(-w * .13)}l${n1(w * .1)} ${n1(w * .13)}Z"/><path d="M${n1(x - w * .32)} ${n1(y - w * .28)}q${n1(w * .32)} ${n1(w * .26)} ${n1(w * .64)} 0q${n1(-w * .32)} ${n1(w * .12)} ${n1(-w * .64)} 0Z"/></g>` : '');
    p.candle = (x, y, w, h, c, big = 1) => p.glow(x, y - h - 16 * big, 90 * big, '#ffd27a', .5) + p.b(x - w / 2, y - h, w, h, c, 3)
      + p.path(`M${n1(x)} ${n1(y - h - 34 * big)}q${n1(11 * big)} ${n1(19 * big)} 0 ${n1(30 * big)}q${n1(-11 * big)} ${n1(-11 * big)} 0 ${n1(-30 * big)}Z`, '#ffc04d') + p.e(x, y - h - 11 * big, 3.4 * big, 6 * big, '#fff3cf');
    p.gift = (x, y, w, h, c, rib) => p.b(x, y - h, w, h, c, 4) + p.b(x + w * .43, y - h, w * .14, h, rib) + p.b(x - 3, y - h - 2, w + 6, h * .2, c, 3) + p.b(x + w * .43, y - h - 2, w * .14, h * .2, rib)
      + p.line(`M${n1(x + w / 2)} ${n1(y - h)}q${n1(-w * .34)} ${n1(-h * .1 - w * .24)} ${n1(-w * .2)} ${n1(-w * .02)}q${n1(w * .1)} ${n1(w * .05)} ${n1(w * .2)} ${n1(w * .02)}q${n1(w * .34)} ${n1(-h * .1 - w * .24)} ${n1(w * .2)} ${n1(-w * .02)}`, rib, w * .055);
    p.balloon = (x, y, q, c, len) => p.line(`M${n1(x)} ${n1(y + q * 1.2)}q${n1(q * .25)} ${n1(len / 3)} 0 ${n1(len / 2)}t0 ${n1(len / 2)}`, 'rgba(255,255,255,.4)', 2) + p.e(x, y, q, q * 1.18, c) + p.path(`M${n1(x - q * .13)} ${n1(y + q * 1.3)}L${n1(x)} ${n1(y + q * 1.12)}L${n1(x + q * .13)} ${n1(y + q * 1.3)}Z`, c) + p.e(x - q * .36, y - q * .42, q * .16, q * .3, '#fff', .35);
    p.heart = (x, y, q, c, rot = 0) => p.at(x, y, q, p.path(HEART, c), rot);
    p.cloud = (x, y, q, c, o) => `<g fill="${c}" opacity="${o}">` + [[-1.2, 0, .5], [-.55, -.35, .72], [.25, -.5, .85], [1, -.12, .6]].map(([a, b, z]) => `<circle cx="${n1(x + a * q)}" cy="${n1(y + b * q)}" r="${n1(z * q)}"/>`).join('') + `<rect x="${n1(x - 1.7 * q)}" y="${n1(y - .1 * q)}" width="${n1(3.3 * q)}" height="${n1(.6 * q)}" rx="${n1(.3 * q)}"/></g>`;
    // rows of round bumps: cloud tops
    p.puffs = (y, size, c, step) => { let o = `<g fill="${c}"><rect x="-20" y="${y}" width="${n1(G + 40)}" height="${1100 - y}"/>`; for (let x = -20; x < G + 60; x += step * r(.6, 1.2)) o += `<circle cx="${n1(x)}" cy="${n1(y + r(-.1, .35) * size)}" r="${n1(size * r(.55, 1))}"/>`; return o + '</g>'; };
    p.egg = (x, y, w, c, band) => p.path(`M${n1(x)} ${n1(y - w * 1.32)}C${n1(x + w * .42)} ${n1(y - w * 1.32)} ${n1(x + w * .56)} ${n1(y - w * .62)} ${n1(x + w * .5)} ${n1(y - w * .4)}C${n1(x + w * .42)} ${n1(y + w * .06)} ${n1(x - w * .42)} ${n1(y + w * .06)} ${n1(x - w * .5)} ${n1(y - w * .4)}C${n1(x - w * .56)} ${n1(y - w * .62)} ${n1(x - w * .42)} ${n1(y - w * 1.32)} ${n1(x)} ${n1(y - w * 1.32)}Z`, c)
      + p.line(`M${n1(x - w * .46)} ${n1(y - w * .66)}l${n1(w * .155)} ${n1(-w * .12)}l${n1(w * .155)} ${n1(w * .12)}l${n1(w * .15)} ${n1(-w * .12)}l${n1(w * .15)} ${n1(w * .12)}l${n1(w * .155)} ${n1(-w * .12)}l${n1(w * .155)} ${n1(w * .12)}`, band, w * .08) + p.line(`M${n1(x - w * .42)} ${n1(y - w * .3)}q${n1(w * .42)} ${n1(w * .12)} ${n1(w * .84)} 0`, band, w * .09);
    p.daisy = (x, y, h, c, mid) => { let o = p.line(`M${n1(x)} ${n1(y)}q${n1(h * .12)} ${n1(-h * .5)} 0 ${n1(-h)}`, '#4d9a5e', h * .07); for (let a = 0; a < 360; a += 60) o += `<ellipse cx="${n1(x)}" cy="${n1(y - h - h * .2)}" rx="${n1(h * .12)}" ry="${n1(h * .2)}" fill="${c}" transform="rotate(${a} ${n1(x)} ${n1(y - h)})"/>`; return o + p.c(x, y - h, h * .12, mid); };
    p.tulip = (x, y, h, c, dark) => p.line(`M${n1(x)} ${n1(y)}V${n1(y - h * .75)}`, '#3f8a56', h * .06) + p.path(`M${n1(x)} ${n1(y)}q${n1(-h * .3)} ${n1(-h * .2)} ${n1(-h * .22)} ${n1(-h * .56)}q${n1(h * .2)} ${n1(h * .16)} ${n1(h * .22)} ${n1(h * .56)}Z`, '#55a46b')
      + p.path(`M${n1(x - h * .17)} ${n1(y - h)}q${n1(h * .1)} ${n1(h * .02)} ${n1(h * .09)} ${n1(h * .1)}q${n1(h * .02)} ${n1(-h * .12)} ${n1(h * .08)} ${n1(-h * .14)}q${n1(h * .06)} ${n1(h * .02)} ${n1(h * .08)} ${n1(h * .14)}q${n1(-h * .01)} ${n1(-h * .08)} ${n1(h * .09)} ${n1(-h * .1)}q${n1(h * .06)} ${n1(h * .34)} ${n1(-h * .17)} ${n1(h * .34)}q${n1(-h * .23)} 0 ${n1(-h * .17)} ${n1(-h * .34)}Z`, c) + p.path(`M${n1(x)} ${n1(y - h * 1.02)}q${n1(h * .12)} ${n1(h * .16)} 0 ${n1(h * .34)}q${n1(-h * .12)} ${n1(-h * .18)} 0 ${n1(-h * .34)}Z`, dark);
    p.burst = (x, y, q, c, o) => { let d = ''; for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, w = q * (i % 2 ? .72 : 1); d += `M${n1(x + Math.cos(a) * w * .22)} ${n1(y + Math.sin(a) * w * .22)}L${n1(x + Math.cos(a) * w)} ${n1(y + Math.sin(a) * w)}`; } let t = ''; for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, w = q * (i % 2 ? .8 : 1.09); t += p.c(x + Math.cos(a) * w, y + Math.sin(a) * w, q * .025, '#fff'); } return `<g opacity="${o}">${p.line(d, c, q * .022)}${t}</g>`; };
    // ── things that hang from the top edge of the screen
    p.swags = (count, y, sag, fn) => { const w = W / count; let o = ''; for (let i = 0; i < count; i++) o += fn(i * w, w, y, sag, i); return o; };
    p.along = (x, w, y, sag, t) => [x + w * t, y + sag * 4 * t * (1 - t)];
    p.bunting = (cols, count = tall ? 3 : 5, sag = 34) => p.swags(count, -6, sag, (x, w, y, g, i) => { let o = p.line(`M${n1(x)} ${y}q${n1(w / 2)} ${g * 2} ${n1(w)} 0`, 'rgba(255,255,255,.55)', 3); for (let j = 0; j < 7; j++) { const [a, b] = p.along(x, w, y, g, (j + .5) / 7); o += p.path(`M${n1(a - 21)} ${n1(b)}h42l-21 44Z`, cols[(i * 7 + j) % cols.length]); } return o; });
    return p;
  }
  const HEART = 'M0 .92C-1.35 .02 -.82 -.95 0 -.38C.82 -.95 1.35 .02 0 .92Z';
  const starPath = (q, inner = .42, pts = 5) => { let d = ''; for (let i = 0; i < pts * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / pts, w = i % 2 ? q * inner : q; d += (i ? 'L' : 'M') + n1(Math.cos(a) * w) + ' ' + n1(Math.sin(a) * w); } return d + 'Z'; };
  const DAVID = 'M0 -10L8.7 5H-8.7ZM0 10L-8.7 -5H8.7Z';

  // ── the scenes: p => [sky and hanging things (screen), ground] ────────────────────
  const S = {};

  S.halloween = (p) => {
    const { X, G, W, H } = p, h1 = p.hill(905, 26, .0042, .6, '#1d0f33'), h2 = p.hill(975, 20, .0052, 2.4, '#120821');
    const mx = W * (p.tall ? .7 : .525), my = p.tall ? H * .3 : 250, q = p.tall ? 1.25 : 1;
    const back = p.sky([[0, '#130a2a'], [.55, '#2f1452'], [1, '#6a2a63']]) + p.stars(p.tall ? 70 : 90, .5) + p.glow(mx, my, 330 * q, '#ffdf9c', .42) + p.c(mx, my, 118 * q, '#f6dfa8')
      + `<g fill="#e2c17c" opacity=".55">` + [[-40, -30, 21], [37, 33, 28], [23, -50, 12], [-31, 45, 11]].map(([a, b, z]) => `<circle cx="${n1(mx + a * q)}" cy="${n1(my + b * q)}" r="${n1(z * q)}"/>`).join('') + '</g>';
    const hx = X(p.tall ? .62 : .78), hy = h1.y(hx) + 14;
    let g = h1.d + p.path(`M${hx - 95} ${hy}v-125l55 -62l55 62v125Z M${hx + 5} ${hy}v-190l-9 0l48 -78l48 78l-9 0v190Z M${hx + 80} ${hy}v-95l-10 0l50 -48l50 48l-10 0v95Z M${hx - 72} ${hy - 200}h15v48h-15Z`, '#0f0620')
      + p.path(`M${hx - 62} ${hy - 70}v-24a11 11 0 0 1 22 0v24Z M${hx + 36} ${hy - 140}v-22a9 9 0 0 1 18 0v22Z M${hx + 36} ${hy - 68}v-22a9 9 0 0 1 18 0v22Z M${hx + 110} ${hy - 42}v-18a9 9 0 0 1 18 0v18Z`, '#ffb347');
    g += h2.d + p.bare(X(.0625), h2.y(X(.0625)) + 12, 430, '#0c0518') + p.bare(X(.958), h2.y(X(.958)) + 12, 330, '#0c0518', -1);
    for (const [a, w] of p.tall ? [[.3, 78], [.42, 52], [.72, 64]] : [[.172, 64], [.219, 44], [.62, 52], [.66, 72], [.735, 48]]) g += p.pumpkin(X(a), h2.y(X(a)) + 14, w, true);
    return [back, g];
  };

  // the green one: a room on Christmas Eve
  S.christmas = (p) => {
    const { X, G, W } = p;
    let back = p.sky([[0, '#0c2a1e'], [.5, '#14452f'], [1, '#1c5a3c']]);
    // pine garland with lights along the top
    back += p.swags(p.tall ? 3 : 5, 0, 30, (x, w, y, sag) => { let o = ''; for (let j = 0; j <= 40; j++) { const [a, b] = p.along(x, w, y, sag, j / 40); o += `<path d="M${n1(a - 15)} ${n1(b + 13)}L${n1(a)} ${n1(b - 9)}L${n1(a + 15)} ${n1(b + 13)}L${n1(a)} ${n1(b + 7)}Z" fill="${j % 2 ? '#1f6b45' : '#2c8055'}"/>`; } const L = ['#ffd27a', '#e4574c', '#7fd0ff', '#ffd27a']; for (let j = 0; j < 8; j++) { const [a, b] = p.along(x, w, y, sag, (j + .5) / 8); o += p.c(a, b + 14, 13, L[j % 4], .25) + p.c(a, b + 14, 5.5, L[j % 4]); } return o; });
    back += p.swags(p.tall ? 2 : 4, 0, 0, (x, w, y, sag, i) => i ? `<g transform="translate(${n1(p.tall ? x : [0, W * .4, W * .6][i % 3] || W * .2)} 8)">${p.path('M0 6C-34 -18 -40 26 0 10C40 26 34 -18 0 6Z', '#c8323a')}${p.path('M-4 10L-20 46L-9 42L0 14L9 42L20 46L4 10Z', '#a8242d')}${p.c(0, 9, 7, '#e4574c')}</g>` : '');
    let g = '';
    // wall panels and floor
    for (let x = 0; x < G; x += 160) g += p.b(x + 14, 800, 132, 150, 'rgba(255,255,255,.035)', 4);
    g += p.b(-10, 780, G + 20, 8, '#26694a') + p.b(-10, 962, G + 20, 130, '#4a2c1c') + p.b(-10, 962, G + 20, 7, '#6b4329') + p.line(`M-10 1002H${n1(G)}M-10 1042H${n1(G)}`, '#3b2215', 3);
    // window with the snowy night outside
    if (!p.tall) { const x = X(.075), y = 400; p.lin('wn', [0, '#12294d'], [1, '#3a6a8c']); g += p.b(x - 14, y - 14, 268, 338, '#e9dcc3', 6) + p.b(x, y, 240, 310, 'url(#wn)'); for (let i = 0; i < 34; i++) g += p.c(x + p.r(6, 234), y + p.r(6, 250), p.r(1.5, 4), '#fff', .8); g += p.path(`M${x} ${y + 310}v-54q70 -34 130 -10t110 -8v72Z`, '#e6f1f7') + p.pine(x + 60, y + 268, 100, '#1b4a45', '#f4fafd') + p.pine(x + 185, y + 276, 74, '#1b4a45', '#f4fafd') + p.b(x + 116, y, 9, 310, '#e9dcc3') + p.b(x, y + 146, 240, 9, '#e9dcc3') + p.b(x - 26, y + 322, 292, 18, '#f3e9d5', 4); }
    // fireplace
    const fx = X(p.tall ? .33 : .43), fw = p.tall ? 230 : 250, top = 610;
    g += p.glow(fx, 880, 460, '#ff9a3c', .42) + p.b(fx - fw, top + 40, fw * 2, 372, '#7a3326', 4);
    let mortar = ''; for (let y = top + 72, i = 0; y < 1010; y += 32, i++) { mortar += `M${n1(fx - fw)} ${y}h${fw * 2}`; for (let x = fx - fw + (i % 2 ? 32 : 64); x < fx + fw; x += 64) mortar += `M${n1(x)} ${y}v-32`; } g += p.line(mortar, 'rgba(255,220,190,.16)', 3);
    g += p.path(`M${fx - 140} 1012V800q140 -90 280 0V1012Z`, '#1a0d0a') + p.b(fx - fw - 30, top + 10, fw * 2 + 60, 36, '#8d5a34', 5) + p.b(fx - fw - 30, top + 10, fw * 2 + 60, 9, '#ab7345', 4);
    g += p.path(`M${fx} 800q70 80 58 130q46 -20 34 -64q44 74 4 130h-196q-36 -58 10 -118q2 40 32 52q-16 -70 58 -130Z`, '#f0742a') + p.path(`M${fx + 4} 868q44 54 32 92q22 -8 20 -32q18 44 -6 70h-98q-24 -36 8 -74q4 26 20 32q-6 -46 24 -88Z`, '#ffc04d') + p.line(`M${fx - 90} 1000L${fx + 92} 984M${fx - 86} 984L${fx + 90} 1002`, '#5a3420', 20);
    [[-175, '#c8323a'], [-88, '#f0e6d2'], [88, '#2c8055'], [175, '#c8323a']].forEach(([a, c]) => { const x = fx + a; g += p.path(`M${n1(x - 19)} ${top + 48}h38v66q0 10 14 16q12 22 -12 26h-32q-14 -4 -12 -22Z`, c) + p.b(x - 23, top + 44, 46, 20, c === '#f0e6d2' ? '#c8323a' : '#fbf6ea', 5); });
    g += p.candle(fx - fw + 20, top + 10, 18, 62, '#f3e9d5') + p.candle(fx - fw + 58, top + 10, 18, 40, '#f3e9d5') + p.candle(fx + fw - 24, top + 10, 18, 54, '#f3e9d5');
    // tree and presents
    const tx = X(p.tall ? .8 : .845), th = p.tall ? 640 : 700, ty = 1004; g += p.glow(tx, ty - 330, 420, '#ffd27a', .2) + p.b(tx - 20, ty - 40, 40, 44, '#5a3420') + p.pine(tx, ty + 24, th, '#1c6a45') + p.pine(tx, ty + 24, th * .97, 'rgba(255,255,255,.04)');
    const B = ['#e4574c', '#ffd27a', '#7fd0ff', '#f3e9d5', '#d98ad0']; for (let i = 0; i < 40; i++) { const t = (i + .5) / 40, y = ty - 90 - (th - 210) * t, w = th * .27 * (1 - t * .86); const x = tx + Math.sin(i * 2.4) * w * p.r(.4, .92); g += p.c(x, y, i % 3 ? 5 : 10, B[i % 5]); if (i % 3) g += p.c(x, y, 13, B[i % 5], .22); }
    g += p.glow(tx, ty - th + 6, 90, '#ffe08a', .6) + p.at(tx, ty - th + 6, 1, p.path(starPath(34), '#ffd766'));
    g += p.gift(tx - 200, 1034, 104, 74, '#c8323a', '#ffd766') + p.gift(tx - 84, 1046, 78, 96, '#f3e9d5', '#c8323a') + p.gift(tx + 40, 1040, 118, 66, '#2f7fa8', '#f3e9d5');
    return [back, g];
  };

  // the snowy night
  S.christmasnight = (p) => {
    const { X, G } = p, h1 = p.hill(850, 30, .0036, 1.2, '#24506a'), h2 = p.hill(925, 24, .0045, 3.1, '#86a9c0'), h3 = p.hill(1000, 16, .005, .4, '#a9c6d8');
    const back = p.sky([[0, '#0b1f3a'], [.55, '#1b4257'], [1, '#4d8295']]) + p.stars(p.tall ? 90 : 120, .55) + p.glow(p.W * .52, p.tall ? p.H * .3 : 210, 210, '#dcecff', .35) + p.c(p.W * .52, p.tall ? p.H * .3 : 210, 46, '#eef5ff');
    let g = h1.d; for (let i = 0; i < p.many(34); i++) { const x = i * 58 + p.r(-14, 14); g += p.pine(x, h1.y(x) + 8, p.r(70, 125), '#1b4156', '#7ea6ba'); } g += h2.d;
    for (const [a, h] of p.tall ? [[.07, 260], [.2, 185], [.86, 200], [.97, 290]] : [[.036, 250], [.107, 185], [.172, 140], [.8125, 150], [.88, 215], [.956, 280]]) g += p.pine(X(a), h2.y(X(a)) + 14, h, '#17443a', '#f4fafd');
    const cabin = (x, k) => { const y = h2.y(x) + 12; return p.glow(x, y - 45, 150 * k, '#ffd27a', .5) + p.at(x, y, k, p.b(38, -150, 20, 46, '#57301f') + p.path('M-78 0v-72h156v72Z', '#6b3b2a') + p.path('M-96 -66l96 -72l96 72Z', '#f4fafd') + p.b(-56, -54, 30, 28, '#ffd27a', 2) + p.b(28, -54, 30, 28, '#ffd27a', 2) + p.b(-13, -50, 26, 50, '#8f2230', 3) + p.line('M48 -156q-12 -22 4 -40t0 -40', 'rgba(255,255,255,.35)', 8)); };
    g += p.tall ? cabin(X(.5), 1.15) + cabin(X(.7), .7) : cabin(X(.7), 1) + cabin(X(.625), .72) + cabin(X(.36), .8); g += h3.d;
    const mx = X(p.tall ? .32 : .27), my = h3.y(mx) + 16; g += p.c(mx, my - 34, 40, '#fff') + p.c(mx, my - 92, 28, '#fff') + p.path(`M${n1(mx)} ${n1(my - 90)}l26 6l-26 4Z`, '#e8782a') + p.c(mx - 9, my - 98, 3, '#24384a') + p.c(mx + 9, my - 98, 3, '#24384a') + p.b(mx - 25, my - 120, 50, 7, '#24384a', 2) + p.b(mx - 17, my - 150, 34, 32, '#24384a', 3) + p.line(`M${n1(mx - 24)} ${n1(my - 68)}q24 12 48 0m-14 4l6 26`, '#c8323a', 9);
    return [back, g];
  };

  S.autumn = (p) => {
    const { X, G } = p, h0 = p.hill(735, 36, .0028, 2.6, '#b96a3c'), h1 = p.hill(800, 34, .0034, .4, '#a4552c'), h2 = p.hill(890, 28, .0043, 2.2, '#7a3819'), h3 = p.hill(985, 18, .005, 4.1, '#4a2010');
    const back = p.sky([[0, '#4a2018'], [.5, '#8f4424'], [.82, '#e09a4e'], [1, '#f3c27a']], 850), C = ['#c9652a', '#d98a34', '#b04a26', '#e0a040', '#9c3f22'];
    let g = p.glow(X(.78), 640, 420, '#ffe0a0', .65) + p.c(X(.78), 640, 78, '#ffe0a0') + h0.d + h1.d; for (let i = 0; i < p.many(46); i++) { const x = i * 43 + p.r(-15, 15); g += p.tree(x, h1.y(x) + 6, p.r(42, 74), C[i % 5], '#5a2a14'); } g += h2.d;
    const ry = h2.y(X(.5)); g += p.path(`M${n1(X(.46))} 1090Q${n1(X(.6))} 1000 ${n1(X(.5))} ${n1(ry + 60)}T${n1(X(.55))} ${n1(ry + 6)}h18Q${n1(X(.53))} ${n1(ry + 60)} ${n1(X(.56))} ${n1(ry + 74)}T${n1(X(.58))} 1090Z`, '#c58a55', 'opacity=".55"');
    for (const [a, h, c] of p.tall ? [[.04, 280, 0], [.2, 200, 3], [.8, 215, 4], [.97, 300, 1]] : [[.031, 270, 0], [.12, 200, 3], [.19, 150, 2], [.765, 150, 1], [.833, 205, 4], [.909, 250, 3], [.98, 300, 0]]) g += p.tree(X(a), h2.y(X(a)) + 14, h, C[c], '#3a1a0c');
    g += h3.d; for (let i = 0; i < p.many(60); i++) { const x = p.r(0, G); g += p.e(x, h3.y(x) + p.r(8, 70), 9, 4.5, C[i % 5], .8); }
    return [back, g];
  };

  // Thanksgiving: the table, set
  S.thanksgiving = (p) => {
    const { X, G, W } = p, L = ['#c9652a', '#d98a34', '#8f2a2e', '#e0a040', '#7d7a35'];
    let back = p.sky([[0, '#3a1218'], [.5, '#6b2622'], [1, '#a4552c']]);
    back += p.swags(p.tall ? 3 : 5, 0, 28, (x, w, y, sag) => { let o = p.line(`M${n1(x)} ${y}q${n1(w / 2)} ${sag * 2} ${n1(w)} 0`, '#4a2c1c', 5); for (let j = 0; j < 20; j++) { const [a, b] = p.along(x, w, y, sag, (j + .5) / 20); o += j % 5 === 4 ? p.c(a, b + 10, 7, '#c8323a') + p.c(a + 9, b + 16, 6, '#a8242d') : p.at(a, b + 4, .5, p.path('M0 -4Q24 22 0 54Q-24 22 0 -4Z', L[j % 5]), p.r(-55, 55)); } return o; });
    let g = p.glow(X(.5), 760, p.tall ? 520 : 820, '#ffb35c', .42);
    // the window behind the table, with the last light over a field
    if (!p.tall) { p.lin('tw', [0, '#7a3a2c'], [.6, '#e09a4e'], [1, '#f3c27a']); const x = X(.5) - 260, y = 330; g += p.b(x - 16, y - 16, 552, 372, '#4a2318', 6) + p.b(x, y, 520, 340, 'url(#tw)') + p.c(x + 370, y + 222, 34, '#ffe7b0') + p.path(`M${x} ${y + 340}v-76q130 -40 260 -14t260 -10v100Z`, '#8a4524') + p.tree(x + 80, y + 270, 110, '#a8451f', '#4a2010') + p.tree(x + 160, y + 262, 70, '#c9702c', '#4a2010') + p.tree(x + 455, y + 262, 86, '#b9562a', '#4a2010') + p.b(x + 254, y, 12, 340, '#4a2318') + p.b(x, y + 160, 520, 12, '#4a2318') + p.b(x - 34, y + 356, 588, 18, '#5e2f20', 4); }
    // table and runner
    g += p.b(-10, 880, G + 20, 220, '#5a2e19') + p.b(-10, 880, G + 20, 10, '#8a4d2a') + p.line(`M-10 940H${n1(G)}M-10 1000H${n1(G)}M-10 1050H${n1(G)}`, '#47230f', 3) + p.path(`M${n1(X(.2))} 886H${n1(X(.8))}L${n1(X(.84))} 1090H${n1(X(.16))}Z`, '#8f2a2e') + p.line(`M${n1(X(.2) + 14)} 886L${n1(X(.16) + 16)} 1090M${n1(X(.8) - 14)} 886L${n1(X(.84) - 16)} 1090`, '#e0a040', 5);
    // roast turkey on a platter
    const turkey = (x, y, k) => p.at(x, y, k, p.e(0, 0, 190, 34, '#f3e9d5') + p.e(0, -4, 168, 24, '#dccdb0') + [-140, -112, 112, 140].map((a) => p.e(a, -14, 30, 14, '#6d8a3c')).join('') + p.path('M-118 -14C-140 -110 -60 -158 10 -150C96 -146 142 -84 118 -14Z', '#b5641f') + p.path('M-96 -40C-100 -104 -40 -134 10 -130', 'none', 'stroke="#dd9447" stroke-width="16" stroke-linecap="round"')
      + p.path('M52 -28C40 -84 96 -104 128 -74L170 -102L182 -84L144 -56C140 -22 80 -6 52 -28Z', '#9c5018') + p.c(176, -104, 13, '#f7efdc') + p.c(188, -90, 13, '#f7efdc') + p.e(-150, -22, 14, 13, '#c8323a') + p.e(154, -20, 13, 12, '#c8323a'));
    const pie = (x, y, k) => p.at(x, y, k, p.path('M-104 -34L-84 0H84L104 -34Z', '#cfc4b2') + p.e(0, -36, 106, 26, '#d99a52') + p.e(0, -40, 86, 18, '#a8501f') + p.line('M-70 -44L20 -26M-34 -54L62 -34M70 -44L-20 -26M34 -54L-62 -34', '#e8b26a', 7));
    const corn = (x, y, k, a) => p.at(x, y, k, p.path('M-22 0C-30 -60 -14 -112 0 -122C14 -112 30 -60 22 0Z', '#f0c04a') + p.line('M-10 -96V-6M10 -96V-6M-18 -70H18M-21 -44H21M-21 -20H21', '#d29a2c', 4) + p.path('M0 10C-52 -14 -42 -70 -34 -86C-22 -54 -12 -30 0 10ZM0 10C52 -14 42 -70 34 -86C22 -54 12 -30 0 10Z', '#8a9a45'), a);
    const wheat = (x, y, k) => { let o = ''; for (const a of [-26, -15, -5, 6, 16, 27]) { let e = p.line('M0 0V-210', '#d9a94e', 5); for (let j = 0; j < 6; j++) e += p.e(-9, -214 + j * 17, 6, 13, '#ecc266') + p.e(9, -214 + j * 17, 6, 13, '#d9a94e'); o += `<g transform="rotate(${a})">${e}${p.e(0, -230, 6, 14, '#ecc266')}</g>`; } return p.at(x, y, k, o + p.path('M-40 60H40L28 -36H-28Z', '#7c4a2a') + p.b(-30, -44, 60, 14, '#a56a3e', 4)); };
    if (p.tall) g += wheat(X(.1), 870, 1.1) + wheat(X(.92), 870, 1) + p.candle(X(.3), 896, 24, 130, '#f3e9d5', 1.3) + p.candle(X(.72), 896, 24, 100, '#f3e9d5', 1.3) + turkey(X(.5), 930, 1.05) + p.pumpkin(X(.12), 1010, 130) + p.pumpkin(X(.24), 1020, 84, false, ['#c98a34', '#e0a040']) + pie(X(.52), 1030, .95) + p.pumpkin(X(.88), 1016, 118) + corn(X(.75), 1030, .8, 60);
    else g += wheat(X(.045), 870, 1.15) + wheat(X(.955), 870, 1.1) + p.candle(X(.36), 900, 26, 170, '#f3e9d5', 1.4) + p.candle(X(.395), 900, 26, 120, '#f3e9d5', 1.4) + p.candle(X(.62), 900, 26, 150, '#f3e9d5', 1.4) + turkey(X(.507), 944, 1.15) + pie(X(.285), 980, 1) + p.pumpkin(X(.12), 960, 150) + p.pumpkin(X(.18), 984, 96, false, ['#c98a34', '#e0a040']) + p.pumpkin(X(.085), 1000, 78, false, ['#b8452a', '#cf5a30']) + corn(X(.70), 980, .9, 62) + corn(X(.725), 1000, .85, 74) + p.pumpkin(X(.85), 968, 140) + p.pumpkin(X(.795), 990, 88, false, ['#c98a34', '#e0a040']) + p.pumpkin(X(.905), 1000, 80, false, ['#b8452a', '#cf5a30']);
    return [back, g];
  };

  S.hanukkah = (p) => {
    const { X, G, W } = p; let back = p.sky([[0, '#0a1638'], [.55, '#142c5e'], [1, '#24508a']]) + p.stars(p.tall ? 80 : 110, .6);
    // stars of David hanging on threads
    const hang = p.tall ? [[.06, 60], [.2, 120], [.36, 50], [.52, 90], [.7, 54], [.84, 130], [.95, 70]] : [[.13, 34], [.2, 120], [.3, 48], [.415, 96], [.48, 170], [.545, 70], [.605, 130], [.68, 40], [.78, 46], [.88, 38], [.97, 90]];
    hang.forEach(([a, l], i) => { const x = a * W; back += p.line(`M${n1(x)} -4V${l - 22}`, 'rgba(255,255,255,.35)', 2) + p.at(x, l, i % 3 ? 1.9 : 2.5, p.line(DAVID, i % 2 ? '#f2c94c' : '#bcd4ff', 1.9)); });
    const cx = X(.5), k = p.tall ? 1.12 : 1.1, top = 640, foot = 905, gold = '#d9a93a', lite = '#f4d47a';
    let g = p.glow(cx, 560, p.tall ? 520 : 760, '#ffd27a', .5) + p.b(-10, 900, G + 20, 200, '#3d62a8') + p.b(-10, 900, G + 20, 10, '#cfe0ff'); 
    for (let x = 0; x < G + 80; x += 80) g += p.path(`M${x - 40} 1000l40 40l40 -40v-14h-80Z`, '#2f5192') + p.at(x, 965, 1.1, p.line(DAVID, '#a9c4f5', 1.6));
    g += p.b(-10, 1000, G + 20, 6, '#7f9fd6');
    // the menorah
    let m = ''; for (const q of [62, 124, 186, 248]) m += p.line(`M${-q} ${top - foot}A${q} ${q * .86} 0 0 0 ${q} ${top - foot}`, gold, 15) + p.line(`M${-q} ${top - foot}A${q} ${q * .86} 0 0 0 0 ${n1(top - foot + q * .86)}`, lite, 4);
    m += p.b(-9, top - foot - 22, 18, 280, gold, 4) + p.path('M-92 0q10 -34 74 -42h36q64 8 74 42Z', gold) + p.path('M-70 -8q18 -20 58 -24', 'none', `stroke="${lite}" stroke-width="5" stroke-linecap="round"`) + p.c(0, -66, 17, gold) + p.c(0, -190, 13, gold);
    for (const x of [-248, -186, -124, -62, 0, 62, 124, 186, 248]) { const y = top - foot - (x ? 0 : 34); m += p.path(`M${x - 19} ${y - 12}h38l-9 22h-20Z`, gold) + p.candle(x, y - 12, 15, 74, x ? (Math.abs(x / 62) % 2 ? '#8fb6ff' : '#fff') : '#fff', 1.15); }
    g += p.at(cx, foot, k, m);
    const dreidel = (x, y, q, c, a) => p.at(x, y, q, p.b(-5, -92, 10, 30, c, 3) + p.path('M-34 -64H34V-14L0 26L-34 -14Z', c) + p.path('M34 -64V-14L0 26V-64Z', 'rgba(0,0,0,.16)') + p.at(-15, -38, .9, p.line(DAVID, '#fff', 2)), a);
    const coins = (x, y) => [[0, 0], [38, 6], [18, -12], [66, 0]].map(([a, b]) => p.e(x + a, y + b, 24, 9, '#b98a26') + p.e(x + a, y + b - 5, 24, 9, '#f2c94c')).join('');
    g += p.tall ? dreidel(X(.13), 962, 1.1, '#3f74c9', 14) + dreidel(X(.87), 966, 1, '#d9a93a', -18) + coins(X(.2), 990) + coins(X(.72), 985) : dreidel(X(.2), 960, 1.25, '#3f74c9', 14) + dreidel(X(.255), 984, .95, '#d9a93a', -20) + dreidel(X(.78), 964, 1.2, '#2f5cab', -12) + dreidel(X(.9), 980, 1, '#d9a93a', 18) + coins(X(.3), 990) + coins(X(.7), 985) + coins(X(.09), 978) + coins(X(.83), 1000);
    return [back, g];
  };

  S.july4 = (p) => {
    const { X, G, W, H } = p, back = p.sky([[0, '#070d26'], [.6, '#15245c'], [1, '#3a4a8f']], 800) + p.stars(p.tall ? 80 : 110, .5)
      + (p.tall ? [[.24, .2, 150, '#ff7a86'], [.72, .16, 180, '#dfe9ff'], [.5, .33, 130, '#7fb0ff'], [.85, .4, 100, '#ff7a86']] : [[.47, .2, 150, '#ff7a86'], [.585, .3, 110, '#dfe9ff'], [.14, .36, 130, '#7fb0ff'], [.86, .33, 140, '#ff7a86'], [.33, .5, 100, '#dfe9ff']]).map(([a, b, q, c]) => p.glow(W * a, H * b, q * 1.5, c, .22) + p.burst(W * a, H * b, q, c, .5)).join('')
      + p.bunting(['#d8404b', '#f5f3ec', '#3f6ec2']);
    const h1 = p.hill(770, 26, .0036, 1.4, '#0e1740'); let g = h1.d; for (let i = 0; i < p.many(40); i++) { const x = i * 50 + p.r(-14, 14); g += p.pine(x, h1.y(x) + 8, p.r(40, 90), '#0a1130'); }
    // the lake, with the colors of the fireworks on it
    p.lin('lk', [0, '#1d2f70'], [1, '#0a1234']); g += p.b(-10, 806, G + 20, 290, 'url(#lk)'); for (let i = 0; i < p.many(70); i++) { const y = p.r(816, 1040), w = p.r(20, 110); g += p.b(p.r(0, G), y, w, 3.4, ['#ff7a86', '#dfe9ff', '#7fb0ff'][i % 3], 2).replace('/>', ` opacity="${p.r(.12, .42).toFixed(2)}"/>`); }
    // a dock with a family watching, and the near bank
    const dx = X(p.tall ? .5 : .56), kid = (x, h, c) => p.c(x, 868 - h - h * .2, h * .2, c) + p.path(`M${n1(x - h * .26)} 868q0 ${n1(-h)} ${n1(h * .26)} ${n1(-h)}t${n1(h * .26)} ${n1(h)}Z`, c); g += p.b(dx - 190, 866, 380, 13, '#0b0f26') + [-170, -60, 60, 170].map((a) => p.b(dx + a - 5, 870, 10, 70, '#0b0f26')).join('') + kid(dx - 84, 74, '#060919') + kid(dx - 34, 50, '#060919') + kid(dx + 4, 42, '#060919') + kid(dx + 54, 70, '#060919');
    const h2 = p.hill(1010, 16, .005, .3, '#060a1e'); g += h2.d; const flag = (x, h, k) => { const y = h2.y(x) + 10; let f = ''; for (let i = 0; i < 7; i++) f += p.path(`M0 ${i * 13}q30 -10 62 0t62 0v13q-30 10 -62 0t-62 0Z`, i % 2 ? '#f5f3ec' : '#d8404b'); f += p.path('M0 0q26 -9 54 -2v52q-28 -7 -54 2Z', '#3f6ec2'); for (let i = 0; i < 9; i++) f += p.c(9 + (i % 3) * 17, 8 + Math.floor(i / 3) * 14, 2.6, '#fff'); return p.b(x - 4, y - h, 8, h, '#c9cfe2', 3) + p.c(x, y - h, 8, '#ffd766') + p.at(x + 4, y - h + 14, k, f); };
    g += p.tall ? flag(X(.12), 300, 1.2) + p.pine(X(.93), h2.y(X(.93)) + 14, 260, '#050818') : flag(X(.105), 320, 1.25) + p.pine(X(.03), h2.y(X(.03)) + 14, 300, '#050818') + p.pine(X(.93), h2.y(X(.93)) + 14, 280, '#050818') + p.pine(X(.98), h2.y(X(.98)) + 14, 220, '#050818') + flag(X(.86), 230, .9);
    return [back, g];
  };

  S.newyear = (p) => {
    const { X, G, W, H } = p; const back = p.sky([[0, '#0d0a22'], [.55, '#241a4a'], [1, '#6a4a5c']], 860) + p.stars(p.tall ? 80 : 110, .5) + (p.tall ? [[.26, .2, 150, '#ffd766'], [.74, .27, 170, '#f4e2ff'], [.45, .38, 110, '#ffd766']] : [[.46, .2, 150, '#ffd766'], [.59, .34, 110, '#f4e2ff'], [.12, .4, 130, '#ffb36b'], [.86, .34, 150, '#ffd766']]).map(([a, b, q, c]) => p.glow(W * a, H * b, q * 1.6, c, .22) + p.burst(W * a, H * b, q, c, .5)).join('');
    let g = p.glow(X(.5), 860, p.tall ? 520 : 900, '#ffc46b', .5);
    const city = (base, lo, hi, wMin, wMax, c, win, o) => { let out = ''; for (let x = -20; x < G + 10;) { const w = p.r(wMin, wMax), h = p.r(lo, hi), t = p.R(); out += p.b(x, base - h, w, h + 6, c); if (t < .22) out += p.path(`M${n1(x)} ${n1(base - h + 1)}l${n1(w / 2)} ${n1(-w * .5)}l${n1(w / 2)} ${n1(w * .5)}Z`, c); else if (t < .42) out += p.b(x + w / 2 - 2, base - h - 54, 4, 56, c) + p.c(x + w / 2, base - h - 54, 4, '#ff8a6b'); else if (t < .62) out += p.b(x + w * .2, base - h - 22, w * .6, 24, c); let d = ''; for (let y = base - h + 16; y < base - 18; y += 22) for (let q = x + 10; q < x + w - 12; q += 17) if (p.R() < .5) d += `M${n1(q)} ${n1(y)}h8v11h-8Z`; out += p.path(d, win, `opacity="${o}"`); x += w + p.r(2, 14); } return out; };
    g += city(872, 90, 290, 60, 110, '#2a1f4e', '#ffd98c', .45);
    const tower = (x) => p.b(x - 46, 430, 92, 450, '#171030') + p.path(`M${x - 58} 432L${x} 280L${x + 58} 432Z`, '#171030') + p.b(x - 3, 230, 6, 60, '#171030') + p.glow(x, 500, 130, '#ffe7b0', .5) + p.c(x, 500, 40, '#d9a93a') + p.c(x, 500, 33, '#fff6df') + p.line(`M${x} 500V474M${x} 500L${x - 9} 480`, '#2a1f4e', 5) + p.path([560, 610, 660, 710, 760].map((y) => `M${x - 26} ${y}h14v26h-14ZM${x + 12} ${y}h14v26h-14Z`).join(''), '#ffd98c', 'opacity=".75"');
    g += tower(X(p.tall ? .62 : .6)) + city(884, 50, 190, 70, 140, '#171030', '#ffd98c', .7);
    p.lin('rv', [0, '#3a2a55'], [1, '#0f0a24']); g += p.b(-10, 880, G + 20, 220, 'url(#rv)') + p.b(-10, 876, G + 20, 7, '#0f0a24'); for (let i = 0; i < p.many(90); i++) g += p.b(p.r(0, G), p.r(892, 1068), p.r(14, 80), 3.4, ['#ffd98c', '#ffc46b', '#f4e2ff'][i % 3], 2).replace('/>', ` opacity="${p.r(.15, .5).toFixed(2)}"/>`);
    // a bridge with lamps
    let d = ''; for (let x = -60; x < G + 200; x += 240) d += `M${x} 950a120 60 0 0 1 240 0`; g += p.line(d, '#0c0820', 10) + p.b(-10, 946, G + 20, 16, '#0c0820'); for (let x = 60; x < G; x += 240) g += p.b(x - 9, 950, 18, 140, '#0c0820') + p.b(x - 3, 850, 6, 100, '#0c0820') + p.c(x, 846, 26, '#ffd98c', .25) + p.c(x, 846, 8, '#ffe7b0');
    return [back, g];
  };

  S.valentine = (p) => {
    const { X, G, W, H } = p, back = p.sky([[0, '#3a0d22'], [.5, '#7a2340'], [1, '#e0798a']], 880) + p.stars(50, .35);
    const h1 = p.hill(800, 30, .0034, .5, '#a83a56'), h2 = p.hill(895, 24, .0044, 2.5, '#7a2340'), h3 = p.hill(995, 16, .0052, 4.4, '#4a1026'); const hx = X(p.tall ? .5 : .58);
    let g = p.glow(hx, 720, 420, '#ffd0b8', .7) + p.c(hx, 730, 74, '#ffe3d0') + h1.d;
    // heart-shaped hot-air balloons
    const air = (x, y, k, c, c2) => p.at(x, y, k, p.at(0, 0, 100, p.path(HEART, c)) + p.at(0, 4, 58, p.path(HEART, c2)) + p.line('M-34 58L-18 128M34 58L18 128M0 90V128', '#f7dfe4', 3) + p.b(-24, 126, 48, 34, '#8a4d2a', 6) + p.b(-26, 124, 52, 9, '#b06a3e', 4));
    g += h2.d;
    const loveTree = (x, y, h, fl) => { const t = []; let o = p.bare(x, y, h, '#33091a', fl, t); t.forEach(([a, b], i) => { if (i % 2 === 0) o += p.heart(a, b, h * p.r(.028, .058), ['#ff7d97', '#ffb3c1', '#e8506e', '#ffd0d9'][i % 4], p.r(-28, 28)); }); return o; };
    g += p.tall ? loveTree(X(.14), h2.y(X(.14)) + 40, 520, 1) + loveTree(X(.9), h2.y(X(.9)) + 34, 380, -1) : loveTree(X(.07), h2.y(X(.07)) + 40, 560, 1) + loveTree(X(.93), h2.y(X(.93)) + 40, 480, -1);
    g += h3.d; const F = ['#ffb3c1', '#ff7d97', '#ffd0d9']; for (let i = 0; i < p.many(46); i++) { const x = p.r(0, G), y = h3.y(x) + p.r(14, 66); g += p.line(`M${n1(x)} ${n1(y)}v-22`, '#7a5a3a', 3) + p.heart(x, y - 28, p.r(8, 13), F[i % 3]); }
    // two on a bench, looking at the sun
    const bx = X(p.tall ? .5 : .44), by = h3.y(bx) + 8; g += p.b(bx - 74, by - 40, 148, 9, '#26060f', 3) + p.b(bx - 74, by - 66, 148, 8, '#26060f', 3) + p.b(bx - 64, by - 66, 8, 70, '#26060f') + p.b(bx + 56, by - 66, 8, 70, '#26060f') + p.c(bx - 18, by - 104, 15, '#1c040b') + p.c(bx + 16, by - 98, 14, '#1c040b') + p.path(`M${n1(bx - 44)} ${n1(by - 38)}q2 -52 26 -52q14 0 18 14q6 -10 16 -10q24 2 26 48Z`, '#1c040b');
    const up = p.tall ? air(W * .74, H * .27, 1.35, '#e8506e', '#ff8fa3') + air(W * .24, H * .4, .9, '#ffb3c1', '#ffd9e0') : air(W * .555, 176, 1.05, '#e8506e', '#ff8fa3') + air(W * .45, 300, .62, '#ffb3c1', '#ffd9e0') + air(W * .3, 420, .5, '#ff7d97', '#ffb3c1');
    return [back + up, g];
  };

  S.easter = (p) => {
    const { X, G, W, H } = p; let back = p.sky([[0, '#bfe3f7'], [.6, '#e8f4f6'], [1, '#fff0dc']], 880) + p.glow(W * .55, p.tall ? H * .24 : 190, 260, '#fff3c4', .9) + p.c(W * .55, p.tall ? H * .24 : 190, 58, '#ffe79a');
    for (const [a, b, q, o] of p.tall ? [[.2, .16, 46, .9], [.82, .3, 54, .85], [.3, .42, 40, .7]] : [[.47, .28, 44, .9], [.12, .3, 50, .8], [.88, .27, 52, .85], [.62, .4, 34, .7], [.33, .42, 40, .7]]) back += p.cloud(W * a, H * b, q, '#fff', o);
    const h1 = p.hill(780, 34, .0034, .8, '#c4e6bd'), h2 = p.hill(870, 28, .0043, 2.6, '#a5d8a0'), h3 = p.hill(975, 18, .005, 4.4, '#7fc486');
    let g = h1.d; for (let i = 0; i < p.many(9); i++) { const x = X((i + .5) / p.many(9)) + p.r(-50, 50); g += p.tree(x, h1.y(x) + 8, p.r(70, 120), ['#f7c6d6', '#fbdde6', '#b7deac'][i % 3], '#a3806a'); } g += h2.d;
    let fence = ''; for (let x = X(.0); x < G + 40; x += 52) { const y = h2.y(x) + 22; fence += `M${n1(x - 9)} ${n1(y)}v-58l9 -13l9 13v58Z`; } g += p.path(fence, '#fffdf6') + p.line((() => { let a = '', b = ''; for (let x = -10; x <= G + 20; x += 26) { const y = h2.y(x); a += (a ? 'L' : 'M') + n1(x) + ' ' + n1(y + 2); b += (b ? 'L' : 'M') + n1(x) + ' ' + n1(y - 22); } return a + b; })(), '#fffdf6', 8);
    g += h3.d; const C = [['#f7a8c0', '#fff'], ['#9ccdf0', '#fff6c9'], ['#ffe08a', '#f7a8c0'], ['#c9aef0', '#fff'], ['#9fdcb8', '#fff6c9'], ['#ffc09a', '#fff']];
    const bunny = (x, y, k, c, c2) => p.at(x, y, k, p.e(-15, -128, 11, 40, c) + p.e(15, -128, 11, 40, c) + p.e(-15, -126, 5, 28, c2) + p.e(15, -126, 5, 28, c2) + p.e(0, -34, 46, 44, c) + p.c(0, -84, 32, c) + p.e(0, -28, 26, 30, '#fff', .55) + p.c(-11, -88, 3.6, '#4a3a44') + p.c(11, -88, 3.6, '#4a3a44') + p.e(0, -77, 5, 3.6, '#e58a9c') + p.e(-24, 4, 20, 10, c) + p.e(24, 4, 20, 10, c));
    const eggs = p.tall ? [[.1, 62], [.2, 48], [.42, 54], [.62, 60], [.72, 46], [.92, 64]] : [[.045, 66], [.09, 50], [.2, 58], [.3, 46], [.35, 62], [.5, 54], [.545, 44], [.64, 62], [.75, 56], [.79, 46], [.9, 64], [.945, 50]]; eggs.forEach(([a, w], i) => { const x = X(a); g += p.egg(x, h3.y(x) + 40 + (i % 3) * 14, w, C[i % 6][0], C[i % 6][1]); });
    for (const [a, k, c, c2] of p.tall ? [[.31, 1.15, '#fffaf2', '#f7c6d6'], [.82, .9, '#cfa98a', '#f0cdb5']] : [[.145, 1.2, '#fffaf2', '#f7c6d6'], [.43, .85, '#cfa98a', '#f0cdb5'], [.7, 1.05, '#fffaf2', '#f7c6d6'], [.85, .8, '#cfa98a', '#f0cdb5']]) g += bunny(X(a), h3.y(X(a)) + 34, k, c, c2);
    let blades = ''; for (let i = 0; i < p.many(260); i++) { const x = p.r(0, G), y = h3.y(x) + p.r(34, 100); blades += `M${n1(x)} ${n1(y)}q${n1(p.r(-5, 5))} -12 ${n1(p.r(-8, 8))} ${n1(p.r(-26, -14))}`; } g += p.line(blades, '#5fae6e', 3.4); for (let i = 0; i < p.many(34); i++) { const x = p.r(0, G); g += p.daisy(x, h3.y(x) + p.r(50, 96), p.r(24, 38), ['#fff', '#ffe2ec', '#fff6c9'][i % 3], '#f5b942'); }
    return [back, g];
  };

  S.birthday = (p) => {
    const { X, G, W, H } = p, C = ['#ff5d8f', '#4cc9f0', '#ffd166', '#9b5de5', '#06d6a0']; let back = p.sky([[0, '#2a1450'], [.6, '#4a2370'], [1, '#7a3a86']]) + p.glow(W * .5, H * .62, Math.min(W, H) * .7, '#ff9ecb', .3);
    for (let i = 0; i < (p.tall ? 60 : 90); i++) { const x = p.r(0, W), y = p.r(70, H * .8); back += i % 3 ? p.c(x, y, p.r(3, 6), C[i % 5], .55) : `<rect x="${n1(x)}" y="${n1(y)}" width="16" height="6" rx="2" fill="${C[i % 5]}" opacity=".55" transform="rotate(${n1(p.r(0, 180))} ${n1(x)} ${n1(y)})"/>`; } back += p.bunting(C);
    let g = ''; const bunch = (x, y, k, m) => { let o = ''; for (const [a, b, q, c] of [[-70, -10, 50, 0], [64, -26, 52, 1], [0, -96, 56, 2], [-38, 74, 46, 3], [48, 70, 46, 4]]) { const bx = x + a * k * m, by = y + b * k; o += p.line(`M${n1(bx)} ${n1(by + q * k)}Q${n1(bx)} ${n1(by + 160 * k)} ${n1(x)} 960`, 'rgba(255,255,255,.4)', 2.4) + p.balloon(bx, by, q * k, C[c], 0); } return o; };
    g += p.tall ? bunch(X(.13), 560, 1, 1) + bunch(X(.87), 520, 1.05, -1) : bunch(X(.075), 500, 1.15, 1) + bunch(X(.925), 470, 1.2, -1) + bunch(X(.27), 640, .8, -1);
    // table, cake, presents
    g += p.b(-10, 920, G + 20, 180, '#8a5bb0') + p.b(-10, 920, G + 20, 8, '#e9d3f5'); let sc = ''; for (let x = -10; x < G + 60; x += 70) sc += `M${x} 928h70a35 34 0 0 1 -70 0Z`; g += p.path(sc, '#ff9ecb'); 
    const cx = X(.5), tier = (w, y, h, c, ic) => { let o = p.b(cx - w, y - h, w * 2, h, c, 12), d = `M${n1(cx - w)} ${y - h + 10}`; const nn = Math.round(w / 22); for (let i = 0; i < nn; i++) d += `q${n1(w / nn)} ${i % 2 ? 58 : 34} ${n1(w * 2 / nn)} 0`; return o + p.path(d + `V${y - h}H${n1(cx - w)}Z`, ic) + p.b(cx - w, y - h - 6, w * 2, 18, ic, 8); };
    g += p.e(cx, 930, 270, 26, '#cdbad8') + p.e(cx, 924, 262, 20, '#fff') + tier(210, 924, 110, '#ffd9e8', '#fff') + tier(150, 816, 96, '#bfeaf7', '#fff') + tier(92, 722, 84, '#fff0bf', '#ff9ecb'); for (let i = 0; i < 12; i++) g += p.c(cx - 184 + i * 33.5, 892, 8, C[i % 5]); for (let i = 0; i < 8; i++) g += p.c(cx - 122 + i * 35, 790, 7, C[(i + 2) % 5]);
    [-60, -30, 0, 30, 60].forEach((a, i) => { g += p.candle(cx + a, 634, 10, 46, C[i], .85); });
    g += p.tall ? p.gift(X(.08), 1010, 150, 110, '#4cc9f0', '#fff') + p.gift(X(.8), 1016, 140, 124, '#ffd166', '#ff5d8f') + p.gift(X(.25), 1040, 96, 70, '#ff5d8f', '#ffd166') : p.gift(X(.14), 1000, 170, 130, '#4cc9f0', '#fff') + p.gift(X(.235), 1024, 120, 86, '#ff5d8f', '#ffd166') + p.gift(X(.325), 1010, 90, 116, '#9b5de5', '#fff') + p.gift(X(.655), 1010, 130, 96, '#06d6a0', '#fff') + p.gift(X(.735), 1000, 160, 140, '#ffd166', '#ff5d8f') + p.gift(X(.835), 1024, 110, 80, '#ff5d8f', '#fff');
    return [back, g];
  };

  S.spring = (p) => {
    const { X, G, W, H } = p; let back = p.sky([[0, '#d3ecf7'], [.6, '#ecf7f3'], [1, '#fdf6e0']], 880) + p.glow(W * .5, p.tall ? H * .26 : 200, 250, '#fff6cf', .9) + p.c(W * .5, p.tall ? H * .26 : 200, 54, '#ffeaa6');
    for (const [a, b, q, o] of p.tall ? [[.78, .22, 50, .9], [.2, .36, 44, .8]] : [[.58, .24, 42, .9], [.14, .32, 48, .8], [.84, .3, 50, .8], [.38, .4, 38, .7]]) back += p.cloud(W * a, H * b, q, '#fff', o);
    const h0 = p.hill(740, 36, .003, 2.2, '#cfe8d3'), h1 = p.hill(810, 32, .0035, .6, '#b4dcb8'), h2 = p.hill(895, 26, .0044, 2.9, '#92cc9c'), h3 = p.hill(990, 14, .005, 4.6, '#6fb87f'), P = ['#f4a6c0', '#fbd0dd', '#fff', '#f7bccf'];
    let g = h0.d + h1.d; for (let i = 0; i < p.many(16); i++) { const x = X((i + .5) / p.many(16)) + p.r(-40, 40); g += p.tree(x, h1.y(x) + 6, p.r(50, 90), ['#8cc793', '#f7bccf', '#a3d3a2'][i % 3], '#8a7058'); }
    const hx = X(p.tall ? .6 : .56), hy = h1.y(hx) + 26; g += p.path(`M${n1(hx - 52)} ${n1(hy)}v-52h104v52Z`, '#fffaf0') + p.path(`M${n1(hx - 66)} ${n1(hy - 48)}l66 -50l66 50Z`, '#d9705c') + p.b(hx - 10, hy - 34, 20, 34, '#7aa7c7', 2) + p.b(hx - 40, hy - 36, 18, 18, '#a9cfe6', 2) + p.b(hx + 22, hy - 36, 18, 18, '#a9cfe6', 2) + h2.d;
    const blossom = (x, y, h, fl) => { const t = []; let o = p.bare(x, y, h, '#7a5646', fl, t); t.forEach(([a, b], i) => { o += p.c(a, b, h * p.r(.022, .045), P[i % 4], .92); }); return o; };
    g += p.tall ? blossom(X(.12), h2.y(X(.12)) + 40, 560, 1) + blossom(X(.92), h2.y(X(.92)) + 40, 420, -1) : blossom(X(.065), h2.y(X(.065)) + 40, 600, 1) + blossom(X(.94), h2.y(X(.94)) + 40, 520, -1);
    g += h3.d; const T = [['#e8506e', '#c93a58'], ['#ffc93c', '#eaa51f'], ['#f48fb1', '#e06a94'], ['#b388e8', '#9468cf'], ['#ff8a5c', '#e86c3c']]; for (const [dy, hh, off] of [[26, 66, 0], [74, 82, 21]]) for (let x = off + 12, i = 0; x < G + 10; x += 42, i++) { const q = T[(i + (off ? 2 : 0)) % 5]; g += p.tulip(x + p.r(-6, 6), h3.y(x) + dy, hh * p.r(.88, 1.12), q[0], q[1]); }
    return [back, g];
  };

  S.summer = (p) => {
    const { X, G, W, H } = p, sx = W * (p.tall ? .7 : .555), sy = p.tall ? H * .27 : 190; let back = p.sky([[0, '#0a5f9c'], [.5, '#1787c4'], [1, '#8edcf2']], 650) + p.glow(sx, sy, 330, '#fff0a8', .7) + p.c(sx, sy, 76, '#ffe27a');
    for (const [a, b, q, o] of p.tall ? [[.24, .22, 48, .75], [.8, .38, 42, .65]] : [[.44, .3, 40, .75], [.67, .4, 46, .6], [.16, .42, 50, .55], [.9, .36, 46, .55]]) back += p.cloud(W * a, H * b, q, '#fff', o);
    p.lin('se', [0, '#0f7fb4'], [.55, '#1fa9cc'], [1, '#6fdbd8']); let g = p.b(-10, 648, G + 20, 260, 'url(#se)'); for (let i = 0; i < p.many(60); i++) { const y = p.r(662, 850); g += p.b(p.r(0, G), y, p.r(24, 100), 4, '#fff', 2).replace('/>', ` opacity="${p.r(.12, .4).toFixed(2)}"/>`); }
    const boat = (x, y, k, c) => p.at(x, y, k, p.path('M-70 0h150q-14 34 -40 34h-78q-22 0 -32 -34Z', c) + p.b(0, -150, 5, 150, '#5a3a28') + p.path('M10 -146q62 60 60 128h-60Z', '#fff') + p.path('M-5 -128q-44 50 -52 110h52Z', '#ffe08a')); g += p.path(`M${n1(X(.7))} 650q${n1(X(.05))} -46 ${n1(X(.1))} -34t${n1(X(.12))} 34Z`, '#2b8f7a') + boat(X(p.tall ? .3 : .42), 720, .75, '#d9534f') + (p.tall ? '' : boat(X(.65), 684, .42, '#fff'));
    const w1 = p.hill(842, 10, .008, 1, '#d9f7f3'), w2 = p.hill(860, 12, .0062, 2.2, '#f6dfae'), w3 = p.hill(960, 16, .004, .4, '#efcf94'); g += w1.d + w2.d + w3.d; for (let i = 0; i < p.many(120); i++) g += p.c(p.r(0, G), p.r(890, 1075), p.r(1.5, 3), '#c99f5f', .6);
    const palm = (x, y, h, fl) => { const tx = x + h * .2 * fl, ty = y - h; let o = p.path(`M${n1(x - h * .035)} ${n1(y)}Q${n1(x + h * .01 * fl)} ${n1(y - h * .6)} ${n1(tx - h * .015)} ${n1(ty)}h${n1(h * .03)}Q${n1(x + h * .1 * fl)} ${n1(y - h * .5)} ${n1(x + h * .04)} ${n1(y)}Z`, '#8a5a34'); for (let i = 1; i < 11; i++) { const t = i / 11, q = x + (tx - x) * t * t + h * .01; o += p.line(`M${n1(q - h * .024)} ${n1(y - h * t)}q${n1(h * .024)} ${n1(h * .014)} ${n1(h * .046)} 0`, '#6b4325', 3); } for (const [a, l, c] of [[-172, .42, '#1f7a4a'], [-8, .42, '#1f7a4a'], [-140, .44, '#2f9a5c'], [-40, .44, '#2f9a5c'], [-108, .36, '#3fae6a'], [-72, .38, '#3fae6a'], [160, .34, '#1f7a4a'], [20, .36, '#1f7a4a']]) { const q = a * Math.PI / 180, ex = tx + Math.cos(q) * h * l, ey = ty + Math.sin(q) * h * l * .55 + h * .2, mx = tx + Math.cos(q) * h * l * .6, my = ty + Math.sin(q) * h * l * .9 - h * .04; o += p.path(`M${n1(tx)} ${n1(ty)}Q${n1(mx)} ${n1(my - h * .05)} ${n1(ex)} ${n1(ey)}Q${n1(mx)} ${n1(my + h * .07)} ${n1(tx)} ${n1(ty)}Z`, c); } return o + p.c(tx - h * .02, ty + h * .02, h * .024, '#5a3a22') + p.c(tx + h * .025, ty + h * .025, h * .024, '#6b4528'); };
    g += p.tall ? palm(X(.09), 1010, 640, 1) + palm(X(.97), 1000, 430, -1) : palm(X(.05), 1010, 660, 1) + palm(X(.105), 1020, 460, 1) + palm(X(.975), 1010, 600, -1);
    const ux = X(p.tall ? .68 : .8); g += p.at(ux, 1000, 1, p.path('M-170 34L-40 10H120L20 44H-150Z', '#e4574c') + p.line('M-110 32L10 12M-70 40L60 14', '#fff', 7) + `<g transform="rotate(-10)">${p.b(-4, -220, 8, 230, '#fff', 3)}${p.path('M-150 -170Q0 -330 150 -170Z', '#ffd166')}${p.path('M-90 -170Q-40 -262 0 -250Q40 -262 90 -170Q50 -186 0 -170Q-50 -186 -90 -170Z', '#ff7a5c')}${p.path('M-32 -170Q-18 -244 0 -250Q18 -244 32 -170Z', '#ffd166')}</g>`);
    const bx = X(p.tall ? .32 : .36); g += p.c(bx, 1012, 32, '#fff') + p.path(`M${n1(bx)} 980A32 32 0 0 1 ${n1(bx + 32)} 1012L${n1(bx)} 1012Z`, '#e4574c') + p.path(`M${n1(bx)} 1044A32 32 0 0 1 ${n1(bx - 32)} 1012L${n1(bx)} 1012Z`, '#2f9ad0') + p.path(`M${n1(bx - 28)} 996A32 32 0 0 1 ${n1(bx)} 980V1012Z`, '#ffd166');
    const cx = X(p.tall ? .46 : .53); g += p.at(cx, 1030, 1, p.path('M-90 0V-60h14v10h14v-10h14v10h14v-10h14v10h14v-10h14v10h14v-10h14v10h14v-10h14v10h14v-10h12V0Z', '#dcb36c') + p.path('M-60 -56v-54h12v10h12v-10h12v10h12v-10h12v54ZM14 -56v-70h12v10h12v-10h12v10h12v-10h12v70Z', '#e8c480') + p.path('M-14 0v-26a14 14 0 0 1 28 0V0Z', '#a97f42') + p.b(43, -172, 4, 50, '#8a5a34') + p.path('M47 -172l34 12l-34 12Z', '#e4574c')) + p.at(X(p.tall ? .2 : .25), 1046, 1.4, p.path(starPath(20, .5), '#f08a5c'), 18);
    return [back, g];
  };

  S.aviation = (p) => {
    const { X, G, W, H } = p, sx = X(p.tall ? .6 : .6); const back = p.sky([[0, '#0d2240'], [.45, '#24507e'], [.75, '#7f7f9a'], [.92, '#e8955a'], [1, '#ffc98a']], 820) + p.stars(p.tall ? 50 : 60, .25)
      + p.line(`M${n1(W * .3)} ${n1(H * .34)}L${n1(W * .62)} ${n1(H * .1)}`, '#fff', 5, 'opacity=".22"') + p.line(`M${n1(W * .3)} ${n1(H * .34 + 9)}L${n1(W * .62)} ${n1(H * .1 + 9)}`, '#fff', 3, 'opacity=".16"');
    let g = p.glow(sx, 760, 460, '#ffe0a8', .8) + p.c(sx, 760, 70, '#fff0c9');
    const peak = (x, y, w, h, c) => p.path(`M${n1(x - w)} ${y}L${n1(x - w * .42)} ${n1(y - h * .56)}L${n1(x - w * .3)} ${n1(y - h * .5)}L${n1(x)} ${n1(y - h)}L${n1(x + w * .24)} ${n1(y - h * .62)}L${n1(x + w * .36)} ${n1(y - h * .66)}L${n1(x + w)} ${y}Z`, c) + p.path(`M${n1(x)} ${n1(y - h)}L${n1(x + w * .24)} ${n1(y - h * .62)}L${n1(x + w * .1)} ${n1(y - h * .68)}L${n1(x)} ${n1(y - h * .56)}L${n1(x - w * .1)} ${n1(y - h * .7)}L${n1(x - w * .19)} ${n1(y - h * .68)}Z`, '#f7dcc8');
    g += p.puffs(800, 60, '#c98f86', 60) + (p.tall ? peak(X(.22), 900, 260, 230, '#4a4f78') + peak(X(.9), 900, 220, 170, '#545a84') : peak(X(.2), 900, 330, 260, '#4a4f78') + peak(X(.32), 900, 230, 170, '#545a84') + peak(X(.87), 900, 300, 230, '#4a4f78')) + p.puffs(890, 74, '#94708f', 70) + p.puffs(960, 84, '#b98a9c', 80) + p.puffs(1040, 80, '#d9b0b0', 84);
    return [back, g];
  };

  S.nautical = (p) => {
    const { X, G } = p, sx = X(p.tall ? .62 : .77); const back = p.sky([[0, '#0a2438'], [.55, '#1d4f68'], [.85, '#7c8f8b'], [1, '#f0b56a']], 747) + p.stars(50, .3);
    p.lin('se', [0, '#3f8194'], [1, '#134a5e']); let g = p.glow(sx, 742, 470, '#ffd98c', .7) + p.c(sx, 742, 92, '#ffd98c') + p.b(-10, 745, G + 20, 345, 'url(#se)'); for (let i = 0; i < 13; i++) { const w = p.r(30, 130) * (1 + i * .12); g += p.b(sx - w / 2 + p.r(-20, 20), 757 + i * 22, w, 5, '#ffd98c', 2.5).replace('/>', ` opacity="${(.6 - .035 * i).toFixed(2)}"/>`); }
    // the lighthouse on its rock
    const lx = X(p.tall ? .13 : .07); g += p.path(`M${n1(lx + 12)} 608L${n1(lx + X(p.tall ? .6 : .26))} 540V660L${n1(lx + 12)} 624Z`, '#ffe7a8', 'opacity=".1"') + p.path(`M${n1(lx - 150)} 762q30 -20 100 -22h110q80 2 120 22Z`, '#0c2c3b') + p.path(`M${n1(lx - 24)} 744l7 -116h34l7 116Z`, '#e9e2d0') + p.path(`M${n1(lx - 22)} 716l2 -30h40l2 30ZM${n1(lx - 18)} 658l1.500 -26h33l1.500 26Z`, '#d9534f') + p.b(lx - 22, 602, 44, 26, '#0c2c3b', 3) + p.b(lx - 14, 606, 28, 18, '#ffe7a8') + p.path(`M${n1(lx - 26)} 604l26 -24l26 24Z`, '#0c2c3b') + p.glow(lx, 615, 90, '#ffe7a8', .6);
    const boat = (x, y, k) => p.at(x, y, k, p.path('M-70 0h150q-14 34 -40 34h-78q-22 0 -32 -34Z', '#7b2f2a') + p.line('M-66 8h140', '#f3e3c3', 5) + p.b(0, -150, 5, 150, '#3b2418') + p.path('M10 -146q62 60 60 128h-60Z', '#fbf3df') + p.path('M-5 -128q-44 50 -52 110h52Z', '#e9d6b0'));
    g += boat(X(p.tall ? .5 : .58), 838, .95) + boat(X(p.tall ? .8 : .32), 800, .5);
    const wave = (y, c, a, off) => { let d = `M${-off} 1090V${y}`; for (let x = -off; x < G + 40; x += 80) d += `q20 ${-a} 40 0t40 0`; return p.path(d + 'V1090Z', c); }; g += wave(890, '#1a5a70', 10, 10) + wave(955, '#13495d', 13, 45) + wave(1020, '#0d3848', 15, 0);
    const ax = X(p.tall ? .84 : .9); g += p.at(ax, 960, 1, p.path('M-16 0L-24 52H24L16 0Z', '#d9534f') + p.path('M-20 26L-22 40H22L20 26Z', '#f3e3c3') + p.b(-3, -40, 6, 42, '#3b2418') + p.c(0, -44, 9, '#ffe7a8'), 7);
    return [back, g];
  };

  // the easier-to-read chalkboard: a slate in a wooden frame, wiped but not clean, with a few drawings in the corners
  S.chalk = (p) => {
    const { W, H, G } = p; let back = `<rect width="${W}" height="${H}" fill="${p.lin('sk', [0, '#2c3a34'], [1, '#22302b'])}"/>`; 
    back += TEX.chalk(p);
    back += `<g fill="none" stroke="#8a6238" stroke-width="20"><rect x="4" y="4" width="${n1(W - 8)}" height="${n1(H - 8)}"/></g><g fill="none" stroke="#a87c4a" stroke-width="4"><rect x="2" y="2" width="${n1(W - 4)}" height="${n1(H - 4)}"/></g><rect x="14" y="14" width="${n1(W - 28)}" height="${n1(H - 28)}" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="4"/>`;
    const ch = (d, c, w = 4) => p.line(d, c, w) + p.line(d, c, w * 2.2, 'opacity=".14"');
    const sun = (x, y, k) => { let d = 'M26 0A26 26 0 1 1 25.900 -1'; for (let i = 0; i < 10; i++) { const a = i * .628 + .1; d += `M${n1(Math.cos(a) * 37)} ${n1(Math.sin(a) * 37)}L${n1(Math.cos(a) * 54)} ${n1(Math.sin(a) * 54)}`; } return p.at(x, y, k, ch(d, '#ffe08a')); };
    const cloud = (x, y, k) => p.at(x, y, k, ch('M-50 20a22 22 0 0 1 6 -42a32 32 0 0 1 60 -8a24 24 0 0 1 34 50Z', '#dfe9ee'));
    const flower = (x, y, k, c) => p.at(x, y, k, ch('M0 0q-6 -40 0 -74M0 -20q-24 -2 -28 -22q22 -2 28 22M0 -34q22 -2 26 -20q-22 -2 -26 20', '#a9d8a0') + ch([0, 60, 120, 180, 240, 300].map((a) => { const q = a * Math.PI / 180; return `M0 -90Q${n1(Math.cos(q + .5) * 34)} ${n1(-90 + Math.sin(q + .5) * 34)} ${n1(Math.cos(q) * 34)} ${n1(-90 + Math.sin(q) * 34)}Q${n1(Math.cos(q - .5) * 34)} ${n1(-90 + Math.sin(q - .5) * 34)} 0 -90`; }).join(''), c, 3.4));
    const star = (x, y, q, c) => p.at(x, y, 1, ch(starPath(q, .45), c, 3));
    back += p.tall ? sun(W * .87, H * .055, 1) : sun(W * .52, 96, 1.05) + cloud(W * .585, 116, .95) + star(W * .44, 70, 13, '#f7b8c8') + star(W * .625, 58, 11, '#ffe08a') + star(W * .465, 176, 10, '#a9d3f0');
    return [back, ''];
  };

  // ── plain surfaces ───────────────────────────────────────────────────────────────
  // Only light and shadow on a clear ground, so each one works on any color: the basic themes below give them their usual color, and "Make or manage my themes"
  // puts them under whatever colors someone picks (theme-recipe.js, BG_STYLES).
  const TEX = {
    linen: (p) => { p.defs.push('<pattern id="ln" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 1.500H12M0 7.500H12" stroke="#000" stroke-opacity=".05" stroke-width="1.600"/><path d="M0 4.500H12M0 10.500H12" stroke="#fff" stroke-opacity=".12" stroke-width="1.600"/><path d="M1.500 0V12M7.500 0V12" stroke="#000" stroke-opacity=".045" stroke-width="1.600"/><path d="M4.500 0V12M10.500 0V12" stroke="#fff" stroke-opacity=".1" stroke-width="1.600"/></pattern>'); let o = p.b(0, 0, p.W, p.H, 'url(#ln)'), d = ''; for (let i = 0; i < 70; i++) { const x = p.r(0, p.W), y = p.r(0, p.H), w = p.r(40, 200); d += i % 2 ? 'M' + n1(x) + ' ' + n1(y) + 'h' + n1(w) : 'M' + n1(x) + ' ' + n1(y) + 'v' + n1(w); } return o + p.line(d, '#000', 2, 'opacity=".05"'); },
    lines: (p) => { let d = ''; for (let y = 108; y < p.H; y += 54) d += 'M0 ' + y + 'H' + p.W; return p.line(d, '#5b8bd0', 2, 'opacity=".34"') + p.line('M74 0V' + p.H, '#d9534f', 2.5, 'opacity=".5"'); },
    grid: (p) => { let a = '', b = ''; for (let x = 0, i = 0; x <= p.W; x += 30, i++) { if (i % 5) a += 'M' + x + ' 0V' + p.H; else b += 'M' + x + ' 0V' + p.H; } for (let y = 0, i = 0; y <= p.H; y += 30, i++) { if (i % 5) a += 'M0 ' + y + 'H' + p.W; else b += 'M0 ' + y + 'H' + p.W; } return p.line(a, '#8fb4e8', 1.2, 'opacity=".2"') + p.line(b, '#8fb4e8', 1.8, 'opacity=".34"'); },
    wood: (p) => {
      let o = ''; for (let y = 0; y < p.H; y += 135) {
        let x = -p.r(100, 900); while (x < p.W) { const w = p.r(800, 1500), t = p.r(0, .2); o += p.b(x, y, w, 135, '#000').replace('/>', ' opacity="' + t.toFixed(2) + '"/>'); let d = ''; for (let i = 0; i < 8; i++) { const q = y + 12 + i * 15 + p.r(-4, 4), a = p.r(-7, 7); d += 'M' + n1(x + 4) + ' ' + n1(q) + 'c' + n1(w * .3) + ' ' + n1(a) + ' ' + n1(w * .6) + ' ' + n1(-a) + ' ' + n1(w - 8) + ' ' + n1(p.r(-3, 3)); }
          o += p.line(d, '#000', 2, 'opacity=".1"'); if (p.R() < .55) { const kx = x + p.r(.2, .8) * w, ky = y + p.r(45, 90); o += [26, 18, 10].map((q) => '<ellipse cx="' + n1(kx) + '" cy="' + n1(ky) + '" rx="' + q * 1.7 + '" ry="' + q * .8 + '" fill="none" stroke="#000" stroke-width="2.500" opacity=".13"/>').join('') + p.e(kx, ky, 8, 4, '#000', .22); } o += p.b(x + w - 2, y, 4, 135, 'rgba(0,0,0,.38)'); x += w; }
        o += p.b(0, y, p.W, 5, 'rgba(0,0,0,.42)') + p.b(0, y + 5, p.W, 2.5, 'rgba(255,255,255,.08)'); } return o; },
    brick: (p) => { let o = ''; for (let y = 0, j = 0; y < p.H; y += 72, j++) for (let x = j % 2 ? -90 : 0; x < p.W; x += 180) o += '<rect x="' + (x + 4) + '" y="' + (y + 4) + '" width="172" height="64" rx="5" fill="#000" opacity="' + p.r(.015, .075).toFixed(3) + '"/><path d="M' + (x + 8) + ' ' + (y + 69) + 'h164" stroke="#000" stroke-opacity=".13" stroke-width="3" stroke-linecap="round"/><path d="M' + (x + 8) + ' ' + (y + 5) + 'h164" stroke="#fff" stroke-opacity=".3" stroke-width="2.500" stroke-linecap="round"/>'; return o; },
    marble: (p) => {
      let o = ''; for (let i = 0; i < 9; i++) o += p.glow(p.r(0, p.W), p.r(0, p.H), Math.round(p.r(200, 480)), '#6b7280', .1);
      const vein = (x, y, a, n, w, op) => { let d = 'M' + n1(x) + ' ' + n1(y), c = ''; for (let i = 0; i < n; i++) { a += p.r(-.5, .5); const s = p.r(60, 170), X = x + Math.cos(a) * s, Y = y + Math.sin(a) * s; d += 'Q' + n1(x + Math.cos(a + .5) * s * .5) + ' ' + n1(y + Math.sin(a + .5) * s * .5) + ' ' + n1(X) + ' ' + n1(Y); x = X; y = Y; if (w > 2 && p.R() < .4) c += vein(x, y, a + p.r(-1.1, 1.1), 4, w * .45, op * .8); a += (.55 - a) * .25; } return p.line(d, '#6b7280', w * 3.4, 'opacity="' + (op * .35).toFixed(2) + '"') + p.line(d, '#4b5563', w, 'opacity="' + op.toFixed(2) + '"') + c; };
      for (let i = 0; i < (p.tall ? 5 : 7); i++) o += vein(p.r(-.25, .8) * p.W, p.r(-.15, .5) * p.H, p.r(.2, .9), 14, p.r(1.5, 4), p.r(.14, .3)); return o; },
    felt: (p) => { let a = '', b = ''; for (let y = 9; y < p.H; y += 18) { a += 'M0 ' + y + 'H' + p.W; b += 'M0 ' + (y + 5) + 'H' + p.W; } return p.line(a, '#000', 5, 'opacity=".3"') + p.line(b, '#fff', 2, 'opacity=".045"'); },
    chalk: (p) => { let o = ''; for (let i = 0; i < 9; i++) o += '<ellipse cx="' + n1(p.r(0, p.W)) + '" cy="' + n1(p.r(0, p.H)) + '" rx="' + n1(p.r(220, 520)) + '" ry="' + n1(p.r(40, 120)) + '" fill="' + p.rad('sm' + i, [0, '#fff', .055], [1, '#fff', 0]) + '" transform="rotate(' + n1(p.r(-14, 14)) + ' ' + p.W / 2 + ' ' + p.H / 2 + ')"/>'; return o; },
  };
  const ground = (p, a, b) => '<rect width="' + p.W + '" height="' + p.H + '" fill="' + p.lin('sk', [0, a], [1, b]) + '"/>';
  // a frame on the edge of the screen: outer color, inner highlight
  const frame = (p, w, c, hi) => '<g fill="none"><rect x="' + w / 2 + '" y="' + w / 2 + '" width="' + (p.W - w) + '" height="' + (p.H - w) + '" stroke="' + c + '" stroke-width="' + w + '"/><rect x="2" y="2" width="' + (p.W - 4) + '" height="' + (p.H - 4) + '" stroke="' + hi + '" stroke-width="4"/><rect x="' + w + '" y="' + w + '" width="' + (p.W - 2 * w) + '" height="' + (p.H - 2 * w) + '" stroke="#000" stroke-opacity=".3" stroke-width="4"/></g>';

  S.whiteboard = (p) => {
    const { W, H } = p; let o = ground(p, '#fbfcfd', '#eef1f4') + p.path('M' + n1(W * .52) + ' 0H' + n1(W * .7) + 'L' + n1(W * .36) + ' ' + H + 'H' + n1(W * .18) + 'Z', '#fff', 'opacity=".75"') + p.path('M' + n1(W * .74) + ' 0H' + n1(W * .78) + 'L' + n1(W * .44) + ' ' + H + 'H' + n1(W * .4) + 'Z', '#fff', 'opacity=".75"') + frame(p, 14, '#b9c0c8', '#dfe4e8');
    o += p.b(W * .34, H - 20, W * .32, 14, '#8d959e', 5); ['#d8404b', '#2f6fc9', '#2f9a5c', '#22252b'].forEach((c, i) => { const x = W * .37 + i * 92; o += p.b(x, H - 30, 62, 11, c, 5) + p.b(x + 48, H - 30, 22, 11, '#f3f4f6', 4); }); return [o + p.b(W * .6, H - 36, 74, 18, '#3b4048', 4), ''];
  };
  S.letterboard = (p) => [ground(p, '#26262a', '#1b1b1e') + TEX.felt(p) + frame(p, 26, '#b08a5a', '#c9a572'), ''];
  S.notebook = (p) => { let o = ground(p, '#fdfaf0', '#f8f3e3') + TEX.lines(p); for (const y of [.16, .5, .84]) o += p.c(34, p.H * y, 17, '#cfc8b4') + p.c(35, p.H * y + 2, 14, '#8f8a7a'); return [o, '']; };
  S.blueprint = (p) => [ground(p, '#1b4f8c', '#123a6d') + TEX.grid(p) + '<g fill="none" stroke="#dbe8ff" stroke-opacity=".55"><rect x="12" y="12" width="' + (p.W - 24) + '" height="' + (p.H - 24) + '" stroke-width="3"/><rect x="20" y="20" width="' + (p.W - 40) + '" height="' + (p.H - 40) + '" stroke-width="1.500"/></g>', ''];
  S.wood = (p) => [ground(p, '#7a5234', '#5f3e27') + TEX.wood(p), ''];
  S.linen = (p) => [ground(p, '#efe7d8', '#e4d9c5') + TEX.linen(p), ''];
  S.marble = (p) => [ground(p, '#fafafa', '#eeeff1') + TEX.marble(p), ''];
  S.brick = (p) => [ground(p, '#f0ede8', '#e3dfd8') + TEX.brick(p), ''];

  // which theme draws what behind its calendar and lists, so the words stay readable on the picture: red, green, blue of the panel, and whether it is a light one
  const PANELS = {
    halloween: '18,8,38', christmas: '8,34,24', christmasnight: '8,30,48', autumn: '52,22,12', thanksgiving: '48,16,16', hanukkah: '8,22,56', july4: '8,14,44', newyear: '18,12,42',
    valentine: '52,12,30', easter: '255,255,255', birthday: '36,16,66', spring: '255,255,255', summer: '4,56,92', aviation: '14,34,64', nautical: '8,36,52',
    wood: '26,15,8', linen: '255,255,255', marble: '255,255,255', brick: '255,255,255',
  };
  const LIGHT = new Set(['easter', 'spring', 'linen', 'marble', 'brick']);
  const IDS = Object.keys(S);
  // the surface alone, on a clear ground, to lay over any colors
  const TEXTURES = Object.keys(TEX);
  const has = (id) => Object.prototype.hasOwnProperty.call(S, id);

  // The picture as SVG text. ratio = width / height of the screen.
  function svg(id, ratio) {
    const tex = typeof id === 'string' && id.startsWith('tex:') && TEXTURES.includes(id.slice(4)) ? id.slice(4) : '';
    if (!tex && !has(id)) return '';
    const q = Math.min(4, Math.max(.25, Number(ratio) || 16 / 9)), W = q >= 1 ? Math.round(1080 * q) : 1080, H = q >= 1 ? 1080 : Math.round(1080 / q);
    const p = pen(W, H, tex ? 11 + TEXTURES.indexOf(tex) * 97 : 7 + IDS.indexOf(id) * 131), [back, ground] = tex ? [TEX[tex](p), ''] : S[id](p);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="none"><defs>${p.defs.join('')}</defs>${back}<g transform="translate(0 ${n1(H - 1080 * p.k)}) scale(${p.k})">${ground}</g></svg>`;
  }
  const uri = (t) => 'data:image/svg+xml,' + encodeURIComponent(t).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');
  const cache = new Map();
  // A CSS `background` value; '' when the theme has no scene. Safe inside a style="" attribute.
  function css(id, ratio) {
    if (!svg(id, ratio)) return '';
    const key = id + ':' + (Math.round((Number(ratio) || 16 / 9) * 100) / 100);
    if (!cache.has(key)) { if (cache.size > 40) cache.clear(); cache.set(key, `url('${uri(svg(id, ratio))}') center / 100% 100% no-repeat`); }
    return cache.get(key);
  }
  const thumbCss = (id) => css(id, 16 / 9).replace('100% 100%', 'cover');

  // ── small drawn shapes: what drifts over a scene, and the calendar decorations ─────
  const g = (box, body) => `<svg viewBox="${box}" width="100%" height="100%" aria-hidden="true">${body}</svg>`;
  const f = (d, c, more = '') => `<path d="${d}" fill="${c}" ${more}/>`;
  const l = (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const GLYPHS = {
    bat: (c = '#0b0416') => g('0 0 100 50', f('M50 14l4 -8l3 7q3 3 3 7q8 -13 22 -17q-2 7 2 11q8 1 14 9q-10 -2 -15 5q-8 -4 -14 3q-10 -3 -19 10q-9 -13 -19 -10q-6 -7 -14 -3q-5 -7 -15 -5q6 -8 14 -9q4 -4 2 -11q14 4 22 17q0 -4 3 -7l3 -7Z', c)),
    flake: (c = '#fff') => g('-50 -50 100 100', [0, 60, 120, 180, 240, 300].map((a) => `<g transform="rotate(${a})">${l('M0 0V-44M0 -28L-11 -39M0 -28L11 -39M0 -15L-8 -23M0 -15L8 -23', c, 5)}</g>`).join('')),
    maple: (c = '#c9502a') => g('0 0 100 110', f('M50 2l9 20l13 -7l-3 24l19 -10l-5 16l14 5l-21 17l4 9l-24 -3h-12l-24 3l4 -9l-21 -17l14 -5l-5 -16l19 10l-3 -24l13 7Z', c) + l('M50 26V106', 'rgba(60,20,0,.5)', 4)),
    leaf: (c = '#e0862f') => g('0 0 60 90', f('M30 2Q62 36 30 74Q-2 36 30 2Z', c) + l('M30 10V88M30 34l12 -9M30 34l-12 -9M30 50l12 -9M30 50l-12 -9', 'rgba(60,20,0,.45)', 2.5)),
    acorn: () => g('0 0 60 72', f('M10 30Q10 58 30 70Q50 58 50 30Z', '#b5733a') + f('M4 32Q4 12 30 12Q56 12 56 32Q30 38 4 32Z', '#6b4325') + l('M30 12V3', '#6b4325', 5)),
    wheat: (c = '#ecc266') => g('0 0 40 100', l('M20 98V20', '#c99a44', 3) + [0, 1, 2, 3].map((i) => `<ellipse cx="13" cy="${22 + i * 13}" rx="5" ry="9" fill="${c}" transform="rotate(24 13 ${22 + i * 13})"/><ellipse cx="27" cy="${22 + i * 13}" rx="5" ry="9" fill="${c}" transform="rotate(-24 27 ${22 + i * 13})"/>`).join('') + `<ellipse cx="20" cy="10" rx="5" ry="9" fill="${c}"/>`),
    heart: (c = '#ff7d97') => g('-1.150 -.85 2.300 1.900', f(HEART, c) + '<ellipse cx="-.5" cy="-.32" rx=".17" ry=".11" fill="#fff" opacity=".45" transform="rotate(-35 -.5 -.32)"/>'),
    blossom: (c = '#f7a8c0') => g('-50 -50 100 100', [0, 72, 144, 216, 288].map((a) => `<path d="M0 -4C-24 -18 -18 -46 0 -40C18 -46 24 -18 0 -4Z" fill="${c}" transform="rotate(${a})"/>`).join('') + '<circle r="9" fill="#ffd766"/>'),
    petal: (c = '#fbd0dd') => g('0 0 40 50', f('M20 48C-6 30 2 4 14 4L20 10L26 4C38 4 46 30 20 48Z', c)),
    gull: (c = '#fff') => g('0 0 100 40', l('M4 22Q26 2 49 24Q74 2 96 20', c, 6)),
    david: (c = '#f2c94c') => g('-13 -13 26 26', l(DAVID, c, 2.2)),
    sail: (c = '#fbf3df', hull = '#7b2f2a') => g('-75 -155 160 192', f('M-70 0h150q-14 34 -40 34h-78q-22 0 -32 -34Z', hull) + f('M0 -150h5v150h-5Z', '#3b2418') + f('M10 -146q62 60 60 128h-60Z', c) + f('M-5 -128q-44 50 -52 110h52Z', '#e9d6b0')),
    motor: (c = '#f4f1e6') => g('-85 -60 170 96', f('M-80 -6h160q-10 38 -44 38h-88q-22 0 -28 -38Z', c) + f('M-30 -6v-34h48l26 34Z', '#2a6f8a') + f('M-78 10h154l-5 10h-146Z', '#d9534f')),
    star: (c = '#ffd766') => g('-22 -22 44 44', f(starPath(20, .45), c)),
    sparkle: (c = '#ffe08a') => g('-20 -20 40 40', f('M0 -19Q3 -3 19 0Q3 3 0 19Q-3 3 -19 0Q-3 -3 0 -19Z', c)),
    ornament: (c = '#d8404b') => g('0 0 60 72', f('M24 6h12v12h-12Z', '#e8c468') + `<circle cx="30" cy="43" r="26" fill="${c}"/>` + l('M6 40q12 10 24 0t24 0', '#fff3d6', 5) + '<ellipse cx="21" cy="31" rx="5" ry="8" fill="#fff" opacity=".4"/>'),
    egg: (c = '#f7a8c0') => g('0 0 60 74', f('M30 3C47 3 56 30 56 44C56 62 45 71 30 71C15 71 4 62 4 44C4 30 13 3 30 3Z', c) + l('M7 34l9 -8l9 8l9 -8l9 8l9 -8', '#fff', 5) + l('M8 54q22 9 44 0', '#fff6c9', 6)),
    pumpkin: () => g('0 0 80 72', l('M40 16q-1 -9 8 -12', '#5d7a35', 7) + '<ellipse cx="20" cy="43" rx="18" ry="25" fill="#d2691e"/><ellipse cx="60" cy="43" rx="18" ry="25" fill="#d2691e"/><ellipse cx="40" cy="43" rx="19" ry="27" fill="#f08a34"/>' + f('M24 40l6 -9l6 9ZM44 40l6 -9l6 9ZM20 48q20 18 40 0q-20 9 -40 0Z', '#3a1a08')),
    balloon: (c = '#4cc9f0') => g('0 0 50 84', l('M25 58q6 8 0 14t0 11', 'rgba(255,255,255,.55)', 2) + `<ellipse cx="25" cy="28" rx="22" ry="26" fill="${c}"/>` + f('M20 60L25 52L30 60Z', c) + '<ellipse cx="17" cy="19" rx="4" ry="8" fill="#fff" opacity=".4"/>'),
    sun: (c = '#ffc93c') => g('-30 -30 60 60', l([0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const q = a * Math.PI / 180; return `M${n1(Math.cos(q) * 20)} ${n1(Math.sin(q) * 20)}L${n1(Math.cos(q) * 27)} ${n1(Math.sin(q) * 27)}`; }).join(''), c, 4) + `<circle r="14" fill="${c}"/>`),
    wave: (c = '#5fc4e8') => g('0 0 80 50', l('M4 18q12 -14 24 0t24 0t24 0M4 36q12 -14 24 0t24 0t24 0', c, 7)),
    turkey: () => g('0 0 80 76', [[-62, '#8f2a2e'], [-31, '#d98a34'], [0, '#c9502a'], [31, '#d98a34'], [62, '#8f2a2e']].map(([a, c]) => `<ellipse cx="40" cy="20" rx="10" ry="20" fill="${c}" transform="rotate(${a} 40 46)"/>`).join('') + '<circle cx="40" cy="50" r="20" fill="#7a4524"/><circle cx="40" cy="33" r="11" fill="#8f5730"/><circle cx="36" cy="31" r="2" fill="#1c0d05"/><circle cx="44" cy="31" r="2" fill="#1c0d05"/>' + f('M36 36h8l-4 6Z', '#f2b134') + l('M33 70v5M47 70v5', '#f2b134', 3)),
    menorah: (c = '#f2c94c') => g('0 0 90 80', l('M45 22V70M30 76h30M35 24a10 14 0 0 0 20 0M25 24a20 24 0 0 0 40 0M15 24a30 34 0 0 0 60 0M5 24a40 44 0 0 0 80 0', c, 4) + [5, 15, 25, 35, 55, 65, 75, 85].map((x) => `<ellipse cx="${x}" cy="13" rx="3" ry="6" fill="#ffb84d"/>`).join('') + '<ellipse cx="45" cy="10" rx="4" ry="8" fill="#ffb84d"/>'),
  };
  const glyph = (name, ...a) => (Object.prototype.hasOwnProperty.call(GLYPHS, name) ? GLYPHS[name](...a) : '');

  const textureCss = (name, ratio) => css('tex:' + name, ratio);
  const api = { TEXTURES, textureCss, IDS, PANELS, has, svg, css, thumbCss, glyph, GLYPH_NAMES: Object.keys(GLYPHS), isLight: (id) => LIGHT.has(id) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ThemeScenes = api;
})(typeof window !== 'undefined' ? window : globalThis);
