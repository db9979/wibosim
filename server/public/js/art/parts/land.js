// Hintergründe: 20 Landschaften Wiboriens (erfundene Orte), je mit Fern- und Mittelschicht und Boden.
// Jeder Hintergrund ist parametrisch (Höhen, Anzahl, Lage, Fensterbilder) und gibt { svg, label } zurück.
import { n, rect, circ, ell, poly, path, line, g, op, box, lin, pattern, once } from '../svg.js';
import { shadeV } from './light.js';
import { mix, darken, lighten } from '../color.js';
import { tower, house, hall, chimney, tank, dome, columns, wall } from './build.js';
import { forest, tree, pylon, turbine, fence } from './props.js';

/** Hügelkamm als Fläche von links nach rechts, Höhe um y mit Amplitude amp */
export function ridge(c, y, amp, col, { step = 24, sharp = false, base } = {}) {
  const a = [0, base ?? c.H];
  const ph = c.r() * 6, f = c.r.range(0.6, 1.6);
  for (let x = -step; x <= c.W + step; x += step * c.r.range(0.7, 1.3)) {
    const yy = y - amp * (0.5 + 0.5 * Math.sin(ph + (x / c.W) * Math.PI * 2 * f)) - (sharp ? c.r() * amp * 0.8 : c.r() * amp * 0.2);
    a.push(x, yy);
  }
  a.push(c.W, base ?? c.H);
  // Hügel mit Verlauf: Kamm im Licht, Fuß im Dunst
  col = lin(c, [[0, lighten(col, 0.1)], [0.5, col], [1, mix(darken(col, 0.06), c.P.horizon ?? col, 0.25)]]);
  if (sharp) return poly(a, col);
  // weich: als Kurve
  let d = `M${n(a[0])} ${n(a[1])}L${n(a[2])} ${n(a[3])}`;
  for (let i = 4; i < a.length - 2; i += 2) d += `Q${n(a[i - 2])} ${n(a[i - 1])} ${n((a[i - 2] + a[i]) / 2)} ${n((a[i - 1] + a[i + 1]) / 2)}`;
  return path(`${d}L${n(a[a.length - 4])} ${n(a[a.length - 3])}L${n(a[a.length - 2])} ${n(a[a.length - 1])}z`, col);
}

/** Wasserfläche mit Glanzlinien und Spiegelung der Sonne */
export function water(c, y0, y1, o = {}) {
  const P = c.P, f = lin(c, [[0, mix(P.water, P.skyB, 0.35)], [1, darken(P.water, 0.15)]]);
  let s = rect(0, y0, c.W, y1 - y0, f), d = '';
  for (let i = 0; i < (o.lines ?? 9); i++) { const y = y0 + (y1 - y0) * Math.pow(c.r(), 0.7), x = c.r() * c.W, w = 6 + (y - y0) * 0.4; d += `M${n(x)} ${n(y)}h${n(w)}`; }
  s += path(d, 'none', ` stroke="${lighten(P.water, 0.4)}" stroke-width="0.6"${op(0.6)}`);
  // Himmelsspiegel am Horizont, Glitzerbahn der Sonne oder des Mondes aus kurzen Strichen
  s += rect(0, y0, c.W, Math.min(y1 - y0, 3), P.horizon ?? P.skyB, op(0.5)) + rect(0, y0, c.W, 0.6, '#ffffff', op(0.35));
  if (c.T.sun && !c.T.wx && c.T.k !== 'overcast') {
    let g2 = '';
    for (let i = 0; i < 16; i++) { const t = i / 16, yy = y0 + 1 + (y1 - y0 - 2) * t * t, ww = 3 + t * 16 * c.r.range(0.5, 1.2); g2 += `M${n(c.sunX - ww / 2 + c.r.range(-2, 2) * (1 + t * 3))} ${n(yy)}h${n(ww)}`; }
    s += path(g2, 'none', ` stroke="${c.T.sun === 'moon' ? '#eef2fb' : c.P.sunCore}" stroke-width="0.9" stroke-linecap="round"${op(0.7)}`);
  }
  return s;
}

/** Boden ab Horizont: Farbe, dazu Struktur */
function ground(c, col, tex, y0 = c.hz) {
  const P = c.P, f = lin(c, [[0, mix(col, P.haze, 0.25)], [1, darken(col, 0.12)]]);
  c.gy = y0;
  // Straße, Kai oder Werkshof zeichnet street.js darüber: hier nur die Grundfläche
  if (c.street) return rect(0, y0, c.W, c.H - y0, f);
  let s = rect(0, y0, c.W, c.H - y0, f);
  if (tex === 'tiles') {
    let d = '';
    for (let i = 1; i < 6; i++) { const y = y0 + (c.H - y0) * Math.pow(i / 6, 1.6); d += `M0 ${n(y)}H${n(c.W)}`; }
    for (let i = -6; i <= 6; i++) d += `M${n(c.W / 2 + i * c.W * 0.06)} ${n(y0)}L${n(c.W / 2 + i * c.W * 0.3)} ${n(c.H)}`;
    s += path(d, 'none', ` stroke="${darken(col, 0.18)}" stroke-width="0.5"${op(0.6)}`);
  } else if (tex === 'road') {
    s += rect(0, y0 + (c.H - y0) * 0.55, c.W, (c.H - y0) * 0.3, mix(P.dk, P.mid, 0.4)) + path(`M0 ${n(y0 + (c.H - y0) * 0.7)}H${n(c.W)}`, 'none', ` stroke="${P.lt}" stroke-width="1" stroke-dasharray="8 7"${op(0.7)}`);
  } else if (tex === 'dots') {
    let d = '';
    for (let i = 0; i < 40; i++) { const y = y0 + c.r() * (c.H - y0); d += box(c.r() * c.W, y, 1 + (y - y0) * 0.02, 0.8); }
    s += path(d, darken(col, 0.2), op(0.5));
  } else if (tex === 'rows') {
    let d = '';
    for (let i = -10; i <= 10; i++) d += `M${n(c.W / 2 + i * c.W * 0.02)} ${n(y0)}L${n(c.W / 2 + i * c.W * 0.22)} ${n(c.H)}`;
    s += path(d, 'none', ` stroke="${darken(col, 0.2)}" stroke-width="0.8"${op(0.55)}`);
  }
  if (tex === 'dots' || tex === undefined || tex === 'rows') s += rect(0, y0, c.W, c.H - y0, once(c, 'gt', () => pattern(c, 9, 6, `<path d="M1 5l.6-2.2M5.5 2.5l.5-2M7.6 5.6l.5-1.8" stroke="${darken(col, 0.25)}" stroke-width=".5" stroke-linecap="round"/><path d="M3.2 4.4l.4-1.6" stroke="${lighten(col, 0.2)}" stroke-width=".5"/>`)), op(0.6));
  if (c.T.k === 'snow') s += rect(0, y0, c.W, c.H - y0, '#f3f6fa', op(0.55));
  return s;
}

/** Skyline aus Hochhäusern über die ganze Breite (Fernschicht mit Musterfenstern) */
export function skyline(c, yb, hmin, hmax, col, o = {}) {
  const win = pattern(c, 5, 6, `<rect x="1" y="1" width="2" height="2.4" fill="${c.T.night ? c.P.lamp : lighten(col, 0.25)}"/>`);
  let s = '', x = -c.r() * 10, sd = '', rd = '', wd = '';
  while (x < c.W) {
    const w = c.r.range(10, 26) * (o.wide ?? 1), h = c.r.range(hmin, hmax);
    s += box(x, yb - h, w, h);
    wd += box(x + 2, yb - h + 3, w - 4, h - 5); sd += box(c.lx < 0 ? x + w * 0.72 : x, yb - h, w * 0.28, h); rd += box(c.lx < 0 ? x : x + w - 0.7, yb - h, 0.7, h);
    const rk = c.r();
    if (rk < 0.15) s += box(x + w / 2 - 0.5, yb - h - h * 0.25, 1, h * 0.25);
    else if (rk < 0.25) s += `M${n(x)} ${n(yb - h)}l${n(w / 2)} ${n(-w * 0.5)}l${n(w / 2)} ${n(w * 0.5)}z`;
    x += w + c.r.range(0, 4);
  }
  return path(s, col) + path(wd, win, op(c.T.night ? 0.8 : 0.35)) + path(sd, '#000000', op(0.1)) + path(rd, c.P.hl, op(0.3));
}

const L = {
  kueste(c) {
    const P = c.P, sea = c.hz + (c.H - c.hz) * c.r.range(0.25, 0.45), left = c.r.chance(0.5);
    let s = ridge(c, c.hz - 4, 6, P.far, { base: c.hz + 1 });
    s += water(c, c.hz, sea);
    const cx = left ? c.W * c.r.range(0.02, 0.15) : c.W * c.r.range(0.7, 0.85), cw = c.W * c.r.range(0.15, 0.3);
    s += poly([cx, c.hz + 2, cx + cw * 0.15, c.hz - c.H * 0.12, cx + cw * 0.8, c.hz - c.H * 0.14, cx + cw, c.hz + 2], P.mid);
    const lx = cx + cw * 0.45, ly = c.hz - c.H * 0.13;
    s += poly([lx - 3, ly, lx - 2, ly - 20, lx + 2, ly - 20, lx + 3, ly], P.lt) + rect(lx - 2, ly - 14, 4, 3, P.a1) + rect(lx - 2.5, ly - 24, 5, 4, c.T.night ? P.lamp : P.dk);
    if (c.T.night) s += poly([lx, ly - 22, lx + (left ? 60 : -60), ly - 30, lx + (left ? 60 : -60), ly - 14], P.lamp, op(0.2));
    return { svg: s + ground(c, mix(P.ground, '#e8d7a8', 0.6), 'dots', sea), label: 'an der Küste bei Nordhafen' };
  },
  huegel(c) {
    const P = c.P;
    return { svg: ridge(c, c.hz - 10, 14, P.far) + ridge(c, c.hz - 2, 10, mix(P.mid, P.ground, 0.4)) + forest(c, c.r() * c.W * 0.5, c.W * c.r.range(0.6, 1), c.hz + 1, 10, darken(P.mid, 0.15)) + ground(c, P.ground, 'dots'), label: 'im Hügelland bei Fichtau' };
  },
  skyline(c) {
    const P = c.P;
    // ferne Reihe in Luftperspektive (Dunst nach oben), dann die nähere, dunklere Reihe
    let s = skyline(c, c.hz, c.H * 0.08, c.H * 0.2, mix(P.far, P.mid, 0.22)) + rect(0, c.hz - c.H * 0.2, c.W, c.H * 0.2, lin(c, [[0, P.skyB, 0.35], [1, P.horizon, 0.05]]));
    const tx = c.r.range(0.1, 0.9) * c.W, th = c.H * c.r.range(0.3, 0.42);
    s += rect(tx - 1.5, c.hz - th, 3, th, P.far) + ell(tx, c.hz - th * 0.75, 6, 4, P.far) + rect(tx - 0.5, c.hz - th * 1.15, 1, th * 0.15, P.far);
    s += skyline(c, c.hz + 2, c.H * 0.04, c.H * 0.12, P.mid, { wide: 1.3 });
    return { svg: s + ground(c, mix(P.ground, P.lt, 0.35), 'tiles'), label: 'vor der Skyline von Wiborg' };
  },
  hafen(c) {
    const P = c.P, q = c.hz + (c.H - c.hz) * c.r.range(0.3, 0.45);
    let s = ridge(c, c.hz - 3, 4, P.far, { base: c.hz + 1 }) + skyline(c, c.hz, 4, 12, P.far, { wide: 2 });
    for (let i = 0, k = c.r.int(2, 4); i < k; i++) {
      const x = c.W * (0.1 + (i / k) * 0.8 + c.r.range(-0.04, 0.04)), h = c.H * c.r.range(0.18, 0.28);
      s += path(`M${n(x - h * 0.2)} ${n(c.hz)}l${n(h * 0.1)} ${n(-h * 0.7)}l${n(h * 0.1)} ${n(h * 0.7)}M${n(x - h * 0.25)} ${n(c.hz - h * 0.7)}h${n(h * 0.9)}M${n(x - h * 0.1)} ${n(c.hz - h * 0.7)}l${n(-h * 0.05)} ${n(-h * 0.2)}l${n(h * 0.6)} ${n(h * 0.2)}`, 'none', ` stroke="${c.r.pick([P.a1, P.mid, P.a2])}" stroke-width="1.6"`);
    }
    s += water(c, c.hz, q) + rect(0, q - 2, c.W, 3, darken(P.mid, 0.2));
    return { svg: s + ground(c, mix(P.mid, P.lt, 0.3), 'tiles', q), label: 'im Hafen von Stahlhafen' };
  },
  industrie(c) {
    const P = c.P;
    let s = ridge(c, c.hz - 6, 6, P.far, { base: c.hz + 1 });
    let x = c.r() * 20;
    while (x < c.W) {
      const k = c.r();
      if (k < 0.35) { s += hall(c, x, c.hz, c.r.range(26, 50), c.H * c.r.range(0.05, 0.09), { col: P.far, k: 'shed' }); x += 50; }
      else if (k < 0.6) { s += chimney(c, x, c.hz, 6, c.H * c.r.range(0.18, 0.3), true); x += 16; }
      else { s += tank(c, x, c.hz, 14, 12, P.far); x += 20; }
      x += c.r.range(4, 20);
    }
    return { svg: s + ground(c, mix(P.ground, P.mid, 0.6), 'road'), label: 'im Industriepark Weidenau' };
  },
  felder(c) {
    const P = c.P;
    let s = ridge(c, c.hz - 4, 8, P.far, { base: c.hz + 1 });
    const cols = [P.ground, mix(P.ground, P.a2, 0.4), darken(P.ground, 0.12), mix(P.ground, '#d9c27a', 0.5), lighten(P.ground, 0.1)];
    s += rect(0, c.hz, c.W, c.H - c.hz, cols[0]);
    const k = c.r.int(5, 8);
    for (let i = 0; i < k; i++) {
      const x0 = (i / k) * c.W, x1 = ((i + 1) / k) * c.W, sp = 4;
      s += poly([x0 + (c.W / 2 - x0) * 0.1, c.hz, x1 + (c.W / 2 - x1) * 0.1, c.hz, c.W / 2 + (x1 - c.W / 2) * sp, c.H, c.W / 2 + (x0 - c.W / 2) * sp, c.H], cols[i % cols.length]);
    }
    s += house(c, c.r.range(0.1, 0.85) * c.W, c.hz + 1, 12, 7, { col: P.lt });
    s += tree(c, c.r.range(0.05, 0.95) * c.W, c.hz + 1, 12, 'round');
    return { svg: s + (c.T.k === 'snow' ? rect(0, c.hz, c.W, c.H - c.hz, '#f3f6fa', op(0.65)) : ''), label: 'in den Feldern der Wiborischen Ebene' };
  },
  berge(c) {
    const P = c.P;
    let s = '';
    const peaks = c.r.int(2, 4);
    for (let i = 0; i < peaks; i++) {
      const x = c.W * (i + 0.5) / peaks + c.r.range(-20, 20), h = c.H * c.r.range(0.25, 0.42), w = h * c.r.range(1.2, 1.8);
      s += poly([x - w, c.hz, x, c.hz - h, x + w, c.hz], P.far) + poly([x - w * 0.22, c.hz - h * 0.78, x, c.hz - h, x + w * 0.22, c.hz - h * 0.78, x + w * 0.08, c.hz - h * 0.72, x - w * 0.05, c.hz - h * 0.8], lighten(P.far, 0.6));
    }
    s += ridge(c, c.hz, 8, P.mid, { sharp: true, step: 14 }) + forest(c, 0, c.W, c.hz + 3, 9, darken(P.mid, 0.2));
    return { svg: s + ground(c, P.ground, 'dots'), label: 'vor dem Kammgebirge' };
  },
  fluss(c) {
    const P = c.P;
    let s = ridge(c, c.hz - 8, 10, P.far) + ridge(c, c.hz - 1, 6, P.mid) + ground(c, P.ground, 'dots');
    const x0 = c.r.range(0.3, 0.7) * c.W, xb = c.r.range(0.1, 0.9) * c.W;
    s += path(`M${n(x0 - 3)} ${n(c.hz)}C${n(x0 - 30)} ${n(c.hz + (c.H - c.hz) * 0.4)} ${n(xb + 40)} ${n(c.hz + (c.H - c.hz) * 0.6)} ${n(xb - c.W * 0.2)} ${n(c.H)}H${n(xb + c.W * 0.2)}C${n(xb + 60)} ${n(c.hz + (c.H - c.hz) * 0.6)} ${n(x0 - 10)} ${n(c.hz + (c.H - c.hz) * 0.4)} ${n(x0 + 3)} ${n(c.hz)}z`, mix(P.water, P.skyB, 0.3));
    const by = c.hz - 1;
    s += path(`M${n(x0 - 26)} ${n(by)}q26 -9 52 0`, 'none', ` stroke="${P.dk}" stroke-width="1.4"${op(0.7)}`);
    return { svg: s, label: 'am Fluss Wibra' };
  },
  seewald(c) {
    const P = c.P, ly = c.hz + (c.H - c.hz) * c.r.range(0.2, 0.35);
    let s = ridge(c, c.hz - 6, 8, P.far, { base: c.hz + 1 }) + forest(c, -10, c.W + 10, c.hz + 1, c.H * 0.12, darken(P.mid, 0.25));
    s += water(c, c.hz, ly, { lines: 6 });
    return { svg: s + ground(c, P.ground, undefined, ly), label: 'am Fichtensee' };
  },
  altstadt(c) {
    const P = c.P;
    let s = ridge(c, c.hz - 6, 4, P.far, { base: c.hz + 1 });
    const sx = c.r.range(0.15, 0.85) * c.W;
    s += rect(sx - 5, c.hz - c.H * 0.3, 10, c.H * 0.3, P.far) + poly([sx - 6, c.hz - c.H * 0.3, sx, c.hz - c.H * 0.45, sx + 6, c.hz - c.H * 0.3], darken(P.far, 0.1));
    let x = -5;
    // Giebelhäuser in leicht verschiedenen Farben, mit Fensterpunkten (nachts teils erleuchtet) und Schattenseite
    const wp = once(c, 'aw', () => pattern(c, 4, 5, `<path d="M1 1.2h1.2v1.8H1z" fill="${c.T.night ? P.lamp : darken(P.mid, 0.3)}" fill-opacity="${c.T.night ? 0.8 : 0.55}"/>`, { y: c.hz }));
    let wd = '', sd = '';
    while (x < c.W) {
      const w = c.r.range(10, 18), h = c.r.range(9, 16), col = mix(P.mid, wall(c, c.r.int(0, 7)), 0.3);
      s += rect(x, c.hz - h, w, h, col) + poly([x - 1, c.hz - h, x + w / 2, c.hz - h - w * 0.55, x + w + 1, c.hz - h], darken(mix(P.mid, P.a1, 0.25), 0.12));
      if (c.r.chance(0.4)) s += rect(x + w * 0.65, c.hz - h - w * 0.45, 1.6, w * 0.3, darken(col, 0.3));
      wd += box(x + 1, c.hz - h + 2, w - 2, h - 3); sd += box(c.lx < 0 ? x + w * 0.75 : x, c.hz - h, w * 0.25, h);
      x += w + 1;
    }
    s += path(wd, wp) + path(sd, '#000000', op(0.1));
    return { svg: s + ground(c, mix(P.ground, P.lt, 0.4), 'tiles'), label: 'in der Altstadt von Fichtau' };
  },
  vorstadt(c) {
    // Reihen kleiner Häuser als wenige Pfade (Wände in drei Farben, Dächer, Fenstermuster, Schattenseiten, Bäume)
    const P = c.P, yb = c.hz + 1;
    let s = ridge(c, c.hz - 6, 6, P.far, { base: c.hz + 1 }), x = c.r() * 10, sd = '', td = '', tk = '';
    const wc = [0, 1, 2].map(() => mix(wall(c, c.r.int(0, 7)), P.haze, 0.3)), walls = ['', '', ''], rc = [mix(P.a1, P.haze, 0.3), mix(darken(P.mid, 0.3), P.haze, 0.3)], roofs = ['', ''];
    const wp = once(c, 'aw', () => pattern(c, 4, 5, `<path d="M1 1.2h1.2v1.8H1z" fill="${c.T.night ? P.lamp : darken(P.mid, 0.3)}" fill-opacity="${c.T.night ? 0.8 : 0.55}"/>`, { y: c.hz }));
    let wd = '';
    while (x < c.W) {
      const w = c.r.range(12, 18), h = w * 0.6, y = yb - h, rh = h * c.r.range(0.4, 0.6);
      walls[c.r.int(0, 2)] += box(x, y, w, h); roofs[c.r.int(0, 1)] += `M${n(x - w * 0.06)} ${n(y)}L${n(x + w / 2)} ${n(y - rh)}L${n(x + w * 1.06)} ${n(y)}z`;
      wd += box(x + w * 0.12, y + h * 0.15, w * 0.76, h * 0.5); sd += box(c.lx < 0 ? x + w * 0.72 : x, y, w * 0.28, h);
      x += w + c.r.range(5, 14);
      if (c.r.chance(0.5)) { const r = c.r.range(4, 6); td += `M${n(x - 3 - r)} ${n(yb - r * 1.4)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`; tk += box(x - 3.4, yb - r * 0.8, 0.8, r * 0.8); }
    }
    s += walls.map((d, i) => (d ? path(d, wc[i]) : '')).join('') + roofs.map((d, i) => (d ? path(d, rc[i]) : '')).join('') + path(wd, wp) + path(sd, '#000000', op(0.1));
    s += path(tk, P.dk) + path(td, mix(P.leaf, P.haze, 0.25));
    return { svg: s + ground(c, P.ground, 'road'), label: 'in der Vorstadt von Weidenau' };
  },
  duenen(c) {
    const P = c.P, sea = c.hz + 4;
    let s = water(c, c.hz, sea, { lines: 3 });
    s += ridge(c, c.hz + 10, 10, mix(P.ground, '#e3cf98', 0.6), { base: c.H }) + ridge(c, c.hz + 22, 8, mix(P.ground, '#d8bf86', 0.5), { base: c.H });
    s += fence(c, c.W * 0.1, c.W * c.r.range(0.5, 0.9), c.hz + 20, 6, darken(P.mid, 0.3));
    return { svg: s, label: 'in den Dünen bei Nordhafen' };
  },
  weinberge(c) {
    const P = c.P;
    let s = ridge(c, c.hz - 18, 16, P.mid, { base: c.hz + 2 });
    let d = '';
    for (let i = 0; i < 10; i++) d += `M0 ${n(c.hz - 30 + i * 3.4)}Q${n(c.W / 2)} ${n(c.hz - 40 + i * 4)} ${n(c.W)} ${n(c.hz - 26 + i * 3)}`;
    s += path(d, 'none', ` stroke="${darken(P.mid, 0.25)}" stroke-width="1"${op(0.7)}`);
    s += house(c, c.r.range(0.2, 0.8) * c.W, c.hz - 18, 12, 8, { col: P.lt });
    return { svg: s + ground(c, mix(P.ground, P.a3, 0.2), 'rows'), label: 'an den Weinhängen von Talheim' };
  },
  bucht(c) {
    const P = c.P, sea = c.hz + (c.H - c.hz) * c.r.range(0.3, 0.5);
    let s = ridge(c, c.hz - 6, 10, P.far, { base: c.hz + 1 }) + water(c, c.hz, sea);
    const x0 = c.r.range(-0.1, 0.3) * c.W, x1 = x0 + c.W * c.r.range(0.6, 0.9), ty = c.hz - c.H * 0.2, dy = c.hz - c.H * 0.03;
    const col = c.r.pick([P.a1, mix(P.a1, P.dk, 0.3), P.lt]);
    s += rect(x0, dy, x1 - x0, 1.6, col);
    for (const t of [0.25, 0.75]) { const tx = x0 + (x1 - x0) * t; s += rect(tx - 1.5, ty, 3, c.hz - ty, col); }
    const tA = x0 + (x1 - x0) * 0.25, tB = x0 + (x1 - x0) * 0.75;
    s += path(`M${n(x0)} ${n(dy)}Q${n((x0 + tA) / 2)} ${n(dy - 2)} ${n(tA)} ${n(ty)}Q${n((tA + tB) / 2)} ${n(dy + 6)} ${n(tB)} ${n(ty)}Q${n((tB + x1) / 2)} ${n(dy - 2)} ${n(x1)} ${n(dy)}`, 'none', ` stroke="${col}" stroke-width="0.9"`);
    return { svg: s + ground(c, mix(P.ground, P.lt, 0.2), 'tiles', sea), label: 'an der Bucht mit der Wiborbrücke' };
  },
  bankenviertel(c) {
    const P = c.P;
    let s = '', sd = '', rd = '', bd = '';
    let x = -c.r() * 10;
    while (x < c.W) {
      const w = c.r.range(16, 30), h = c.H * c.r.range(0.18, 0.45);
      s += rect(x, c.hz - h, w, h, P.far) + windowsFar(c, x, c.hz - h, w, h);
      sd += box(c.lx < 0 ? x + w * 0.7 : x, c.hz - h, w * 0.3, h); rd += box(c.lx < 0 ? x : x + w - 0.7, c.hz - h, 0.7, h); bd += box(x, c.hz - h, w, h);
      if (c.r.chance(0.3)) s += poly([x, c.hz - h, x + w, c.hz - h - w * 0.4, x + w, c.hz - h], P.far);
      x += w + c.r.range(2, 8);
    }
    s += path(sd, '#000000', op(0.08)) + path(rd, c.P.hl, op(0.35)) + path(bd, shadeV(c));
    return { svg: s + ground(c, mix(P.mid, P.lt, 0.45), 'tiles'), label: 'im Bankenviertel von Wiborg' };
  },
  werft(c) {
    const P = c.P, q = c.hz + (c.H - c.hz) * c.r.range(0.25, 0.4);
    let s = ridge(c, c.hz - 4, 5, P.far, { base: c.hz + 1 }) + water(c, c.hz, q, { lines: 5 });
    const hx = c.r.range(0.1, 0.6) * c.W, hw = c.W * c.r.range(0.25, 0.4), hh = c.H * 0.08;
    s += path(`M${n(hx)} ${n(c.hz - hh)}h${n(hw)}l${n(-hw * 0.1)} ${n(hh)}h${n(-hw * 0.82)}z`, mix(P.a1, P.far, 0.45));
    const gx = hx - 6, gw = hw + 12, gh = c.H * c.r.range(0.25, 0.32);
    s += path(`M${n(gx)} ${n(c.hz)}v${n(-gh)}h${n(gw)}v${n(gh)}M${n(gx)} ${n(c.hz - gh * 0.85)}h${n(gw)}`, 'none', ` stroke="${mix(P.a2, P.far, 0.4)}" stroke-width="2.4"`);
    s += rect(0, q - 2, c.W, 3, darken(P.mid, 0.2));
    return { svg: s + ground(c, mix(P.mid, P.lt, 0.35), 'tiles', q), label: 'auf der Werft von Stahlhafen' };
  },
  steinbruch(c) {
    const P = c.P, col = mix(P.far, '#cfc3ad', 0.4);
    let s = ridge(c, c.hz - 20, 10, col, { base: c.hz + 1, sharp: true, step: 30 });
    for (let i = 0; i < 4; i++) { const y = c.hz - 18 + i * 4.5; s += rect(0, y, c.W, 1.4, darken(col, 0.15), op(0.7)); }
    s += forest(c, -5, c.W * c.r.range(0.2, 0.4), c.hz + 1, 10, darken(P.mid, 0.2)) + rect(c.r.range(0.4, 0.8) * c.W, c.hz - 9, 16, 9, mix(P.a2, P.far, 0.4));
    return { svg: s + ground(c, mix(P.ground, '#bfb39b', 0.5), 'dots'), label: 'am Steinbruch bei Silberau' };
  },
  kanal(c) {
    const P = c.P, brick = mix('#a65a45', P.far, 0.45);
    let s = '', x = -c.r() * 10;
    while (x < c.W) { const w = c.r.range(18, 30), h = c.H * c.r.range(0.12, 0.2); s += rect(x, c.hz - h, w, h, brick) + poly([x, c.hz - h, x + w / 2, c.hz - h - w * 0.4, x + w, c.hz - h], darken(brick, 0.15)) + windowsFar(c, x, c.hz - h, w, h); x += w + 1; }
    const q = c.hz + (c.H - c.hz) * c.r.range(0.25, 0.4);
    s += water(c, c.hz, q, { lines: 6 }) + rect(0, q - 2, c.W, 2.5, darken(P.mid, 0.25));
    return { svg: s + ground(c, mix(P.lt, P.mid, 0.4), 'tiles', q), label: 'am Speicherkanal von Stahlhafen' };
  },
  promenade(c) {
    const P = c.P, sea = c.hz + (c.H - c.hz) * c.r.range(0.2, 0.35);
    let s = water(c, c.hz, sea, { lines: 6 });
    const px = c.r.range(0.1, 0.7) * c.W, pw = c.W * 0.25;
    s += rect(px, c.hz - 2, pw, 2, P.mid) + path(Array.from({ length: 8 }, (_, i) => box(px + (i * pw) / 7, c.hz, 1, sea - c.hz)).join(''), P.mid);
    s += rect(px + pw - 12, c.hz - 9, 12, 7, P.lt) + path(`M${n(px + pw - 14)} ${n(c.hz - 9)}a8 5 0 0 1 16 0z`, P.a1);
    let d = '';
    for (let x = 6; x < c.W; x += 16) d += `M${n(x)} ${n(sea)}v-5h1v5`;
    s += ground(c, mix(P.lt, P.a2, 0.25), 'tiles', sea) + rect(0, sea, c.W, 1.6, P.dk, op(0.6));
    return { svg: s + path(d, P.dk, op(0.7)), label: 'an der Seepromenade von Wiborg' };
  },
  moor(c) {
    const P = c.P;
    let s = ridge(c, c.hz - 3, 5, P.far, { base: c.hz + 1 });
    for (let i = 0, k = c.r.int(2, 5); i < k; i++) s += turbine(c, c.r() * c.W, c.hz + 1, c.H * c.r.range(0.1, 0.16));
    s += ground(c, mix(P.ground, P.a3, 0.25), 'dots');
    for (let i = 0; i < 4; i++) s += ell(c.r() * c.W, c.hz + (c.H - c.hz) * c.r.range(0.1, 0.5), c.r.range(14, 30), c.r.range(1.5, 3), mix(P.water, P.skyB, 0.4), op(0.8));
    for (let i = 0; i < 3; i++) s += tree(c, c.r() * c.W, c.hz + 2, c.H * c.r.range(0.08, 0.14), 'birch');
    return { svg: s, label: 'im Moor bei Silberau' };
  },
};
const windowsFar = (c, x, y, w, h) => {
  const k = c.r.int(0, 2);
  const col = c.T.night ? c.P.lamp : lighten(c.P.far, 0.3);
  if (k === 0) { let d = ''; for (let yy = y + 3; yy < y + h - 2; yy += 4) d += `M${n(x + 2)} ${n(yy)}h${n(w - 4)}`; return path(d, 'none', ` stroke="${col}" stroke-width="1.2"${op(0.5)}`); }
  if (k === 1) { let d = ''; for (let xx = x + 3; xx < x + w - 2; xx += 4) d += `M${n(xx)} ${n(y + 3)}v${n(h - 5)}`; return path(d, 'none', ` stroke="${col}" stroke-width="1.4"${op(0.45)}`); }
  return rect(x + 2, y + 3, w - 4, h - 5, lin(c, [[0, col, 0.6], [1, col, 0.05]], { x2: 1, y2: 1 }));
};

export const BACKGROUNDS = Object.keys(L);
/** Ortsangabe je Hintergrund (für die Bildbeschreibung) */
export const BG_LABEL = { kueste: 'an der Küste bei Nordhafen', huegel: 'im Hügelland bei Fichtau', skyline: 'vor der Skyline von Wiborg', hafen: 'im Hafen von Stahlhafen', industrie: 'im Industriepark Weidenau', felder: 'in den Feldern der Wiborischen Ebene', berge: 'vor dem Kammgebirge', fluss: 'am Fluss Wibra', seewald: 'am Fichtensee', altstadt: 'in der Altstadt von Fichtau', vorstadt: 'in der Vorstadt von Weidenau', duenen: 'in den Dünen bei Nordhafen', weinberge: 'an den Weinhängen von Talheim', bucht: 'an der Bucht mit der Wiborbrücke', bankenviertel: 'im Bankenviertel von Wiborg', werft: 'auf der Werft von Stahlhafen', steinbruch: 'am Steinbruch bei Silberau', kanal: 'am Speicherkanal von Stahlhafen', promenade: 'an der Seepromenade von Wiborg', moor: 'im Moor bei Silberau' };
export function background(c, k) { return L[k](c); }
