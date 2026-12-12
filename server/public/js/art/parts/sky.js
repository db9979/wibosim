// Himmel: Verlauf, Sonne, Mond, Sterne, Wolken (vier Formen), Vögel, Regenbogen, Polarlicht.
import { n, rect, circ, ell, path, g, op, lin, rad } from '../svg.js';
import { mix } from '../color.js';
import { fxHook } from './weatherfx.js';

export function skyBg(c) {
  const P = c.P, f = lin(c, [[0, P.skyA], [0.5, mix(P.skyA, P.skyB, 0.5)], [0.86, P.skyB], [1, P.horizon]]);
  let s = rect(0, 0, c.W, c.hz + 2, f);
  // Leuchten am Horizont auf der Seite der Sonne (Morgen- und Abendrot stärker)
  const a = c.T.k === 'dusk' || c.T.k === 'dawn' ? 0.7 : c.T.night ? 0.25 : c.T.sun === 'sun' && !c.T.wx ? 0.35 : 0;
  if (a) s += ell(c.sunX, c.hz, c.W * 0.75, c.hz * 0.55, rad(c, [[0, P.horizon, a], [0.5, P.horizon, a * 0.35], [1, P.horizon, 0]]));
  return s;
}

/** Sonne mit Hof, Kranz und (bei klarem Himmel) Strahlen */
export function sun(c, x, y, r) {
  const P = c.P, low = c.T.k === 'dusk' || c.T.k === 'dawn';
  const glow = rad(c, [[0, P.sun, 0.8], [0.2, P.sun, 0.35], [0.5, P.sun, 0.1], [1, P.sun, 0]]);
  let s = circ(x, y, r * (low ? 9 : 7), glow);
  const rays = c.r.chance(low ? 0.8 : 0.55);
  fxHook(c, { t: 'sun', x, y, r, rays });
  if (rays) {
    // Strahlenfächer: schmale Keile, die mit dem Abstand verblassen
    const id = `§${(c.k++).toString(36)}`, R = c.H * 1.1;
    c.defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(x)}" cy="${n(y)}" r="${n(R)}"><stop offset="0" stop-color="${P.sun}" stop-opacity="${low ? 0.34 : 0.24}"/><stop offset="1" stop-color="${P.sun}" stop-opacity="0"/></radialGradient>`);
    let d = '';
    const a0 = c.r() * 0.5, k = c.r.int(6, 9);
    for (let i = 0; i < k; i++) {
      const a = a0 + (i / k) * Math.PI * 2, w = 0.05 + c.r() * 0.07;
      d += `M${n(x)} ${n(y)}L${n(x + Math.cos(a - w) * R)} ${n(y + Math.sin(a - w) * R)}L${n(x + Math.cos(a + w) * R)} ${n(y + Math.sin(a + w) * R)}z`;
    }
    s += path(d, `url(#${id})`);
  }
  return s + circ(x, y, r * 1.35, P.sunCore, op(0.35)) + circ(x, y, r, rad(c, [[0, '#ffffff'], [0.6, P.sunCore], [1, P.sun]]));
}

/** Mond (Sichel, Halbmond oder voll) mit Krater */
export function moon(c, x, y, r) {
  // Sichel und Halbmond als eigene Form (ohne Abdeckscheibe, die sich vom Himmelsverlauf abheben würde)
  const ph = c.r.int(0, 2), face = rad(c, [[0, '#ffffff'], [1, '#d9e1f3']], { cx: 0.4, cy: 0.4, r: 0.7 });
  const glow = rad(c, [[0, '#e8eefc', 0.5], [0.25, '#c9d6f5', 0.18], [1, '#c9d6f5', 0]]);
  let s = circ(x, y, r * 6, glow);
  if (ph === 0) s += path(`M${n(x)} ${n(y - r)}A${n(r)} ${n(r)} 0 1 0 ${n(x)} ${n(y + r)}A${n(r * 0.72)} ${n(r)} 0 1 1 ${n(x)} ${n(y - r)}z`, face);
  else if (ph === 1) s += circ(x, y, r, '#c9d6f5', op(0.12)) + path(`M${n(x)} ${n(y - r)}A${n(r)} ${n(r)} 0 0 0 ${n(x)} ${n(y + r)}z`, face);
  else s += circ(x, y, r, face) + circ(x - r * 0.3, y - r * 0.2, r * 0.22, '#d5dcea') + circ(x + r * 0.35, y + r * 0.3, r * 0.15, '#d5dcea') + circ(x + r * 0.1, y - r * 0.5, r * 0.1, '#d5dcea');
  return s;
}

/** Sterne als ein Pfad (kleine Rauten), dazu einige helle */
export function stars(c, count) {
  let d = '', big = '';
  for (let i = 0; i < count; i++) {
    const x = c.r() * c.W, y = c.r() * c.hz * 0.8, s = 0.5 + c.r() * 0.7;
    d += `M${n(x)} ${n(y - s)}l${n(s)} ${n(s)}l${n(-s)} ${n(s)}l${n(-s)} ${n(-s)}z`;
    if (i % 7 === 0) big += `M${n(x - s * 3)} ${n(y)}h${n(s * 6)}M${n(x)} ${n(y - s * 3)}v${n(s * 6)}`;
  }
  return path(d, '#f4f6ff', op(0.85)) + (big ? path(big, 'none', ` stroke="#ffffff" stroke-width="0.5" stroke-linecap="round"${op(0.6)}`) : '');
}

/** Wolke: Form k = puff | streak | layer | tower */
export function cloud(c, x, y, w, k, col, sh) {
  const h = w * 0.32;
  if (k === 'streak') {
    col = lin(c, [[0, col], [1, sh]]);
    return g(`${path(`M${n(x)} ${n(y)}h${n(w)}a${n(h * 0.25)} ${n(h * 0.25)} 0 0 1 0 ${n(h * 0.5)}h${n(-w)}a${n(h * 0.25)} ${n(h * 0.25)} 0 0 1 0 ${n(-h * 0.5)}z`, col)}${path(`M${n(x + w * 0.3)} ${n(y + h * 0.9)}h${n(w * 0.6)}a${n(h * 0.15)} ${n(h * 0.15)} 0 0 1 0 ${n(h * 0.3)}h${n(-w * 0.6)}a${n(h * 0.15)} ${n(h * 0.15)} 0 0 1 0 ${n(-h * 0.3)}z`, col, op(0.7))}`);
  }
  if (k === 'layer') { const f = lin(c, [[0, col], [1, sh]]); return ell(x + w / 2, y + h * 0.3, w * 0.6, h * 0.28, f, op(0.8)) + ell(x + w * 0.6, y + h * 0.15, w * 0.35, h * 0.2, f) + ell(x + w * 0.3, y + h * 0.36, w * 0.25, h * 0.12, sh, op(0.6)); }
  // Haufenwolke zweifarbig: Schattenkörper, darüber die beleuchteten Kuppen (zur Sonne versetzt), helle Säume
  const parts = k === 'tower' ? 5 : 3 + c.r.int(0, 2), lx = -(c.lx ?? 1);
  let body = `M${n(x)} ${n(y + h)}h${n(w)}v${n(-h * 0.22)}h${n(-w)}z`, lit = '', hi = '';
  for (let i = 0; i < parts; i++) {
    const t = (i + 0.5) / parts, rr = (k === 'tower' ? h * 0.75 : h * 0.55) * (1 - Math.abs(t - 0.5) * 0.9) * (0.8 + c.r() * 0.4);
    const cx = x + w * (0.12 + t * 0.76), cy = y + h * 0.75 - rr * (k === 'tower' ? 1.1 : 0.7);
    body += `M${n(cx - rr)} ${n(cy)}a${n(rr)} ${n(rr)} 0 1 0 ${n(2 * rr)} 0a${n(rr)} ${n(rr)} 0 1 0 ${n(-2 * rr)} 0z`;
    const lr = rr * 0.86, lcx = cx - lx * rr * 0.12, lcy = cy - rr * 0.16;
    lit += `M${n(lcx - lr)} ${n(lcy)}a${n(lr)} ${n(lr)} 0 1 0 ${n(2 * lr)} 0a${n(lr)} ${n(lr)} 0 1 0 ${n(-2 * lr)} 0z`;
    if (i % 2 === 0) hi += `M${n(lcx - lr * 0.7)} ${n(lcy - lr * 0.55)}a${n(lr * 0.9)} ${n(lr * 0.9)} 0 0 1 ${n(lr * 1.1)} ${n(-lr * 0.3)}`;
  }
  return path(body, sh) + path(lit, col) + (hi ? path(hi, 'none', ` stroke="#ffffff" stroke-width="${n(Math.max(0.6, h * 0.06))}" stroke-linecap="round"${op(c.T.night ? 0.12 : 0.45)}`) : '');
}

export function clouds(c, num, k) {
  let s = '';
  for (let i = 0; i < num; i++) {
    const w = c.W * c.r.range(0.14, 0.32), x = c.r.range(-0.1, 0.95) * c.W, y = c.r.range(0.05, 0.6) * c.hz;
    const kk = k ?? c.r.pick(['puff', 'puff', 'streak', 'layer']);
    s += cloud(c, x, y, w, kk, mix(c.P.cloud, c.P.skyB, i / (num + 1) * 0.3), c.P.cloudSh);
  }
  return s;
}

/** Vogelschwarm (kleine „v“) */
export function birds(c, x, y, num) {
  let d = '';
  for (let i = 0; i < num; i++) {
    const bx = x + c.r.range(-30, 30), by = y + c.r.range(-12, 12), s = c.r.range(2, 4);
    d += `M${n(bx - s)} ${n(by - s * 0.5)}q${n(s * 0.5)} ${n(-s * 0.2)} ${n(s)} ${n(s * 0.5)}q${n(s * 0.5)} ${n(-s * 0.7)} ${n(s)} ${n(-s * 0.5)}`;
  }
  return path(d, 'none', ` stroke="${c.P.dk}" stroke-width="0.9" stroke-linecap="round"${op(0.7)}`);
}

export function rainbow(c, x, y, r) {
  const cols = ['#e05a5a', '#f0a050', '#f2d65a', '#6cc070', '#5aa0e0', '#8a6ad0'];
  return g(cols.map((col, i) => path(`M${n(x - r + i * 3)} ${n(y)}a${n(r - i * 3)} ${n(r - i * 3)} 0 0 1 ${n(2 * (r - i * 3))} 0`, 'none', ` stroke="${col}" stroke-width="3"`)).join(''), op(0.45));
}

export function aurora(c) {
  const f = lin(c, [[0, '#5ef0b0', 0], [0.5, '#5ef0b0', 0.45], [1, '#7a6cf0', 0]], { x2: 1, y2: 0 });
  const y = c.hz * c.r.range(0.2, 0.4);
  return path(`M0 ${n(y)}C${n(c.W * 0.3)} ${n(y - 30)} ${n(c.W * 0.6)} ${n(y + 25)} ${n(c.W)} ${n(y - 10)}v18C${n(c.W * 0.6)} ${n(y + 40)} ${n(c.W * 0.3)} ${n(y - 10)} 0 ${n(y + 16)}z`, f, op(0.8));
}

/** ganzer Himmel nach Tageszeit und Wetter */
export function skyLayer(c) {
  const T = c.T;
  let s = skyBg(c);
  if (T.stars) s += stars(c, Math.round(26 * T.stars));
  if (T.night && c.r.chance(0.15)) s += aurora(c);
  if (T.sun === 'sun' && !T.wx) s += sun(c, c.sunX, c.sunY, c.H * 0.055);
  else if (T.sun === 'moon') s += moon(c, c.sunX, c.sunY, c.H * 0.045);
  else if (T.wx === 'fog' || T.k === 'overcast') s += circ(c.sunX, c.sunY, c.H * 0.06, '#ffffff', op(0.35));
  const cn = T.clouds ?? c.r.int(0, 3);
  if (T.k === 'overcast' || T.wx === 'storm' || T.wx === 'rain') {
    s += rect(0, 0, c.W, c.hz * 0.7, lin(c, [[0, c.P.cloudSh, 0.7], [0.6, c.P.cloud, 0.35], [1, c.P.cloud, 0]]));
    s += clouds(c, cn + 1, T.wx === 'storm' ? 'tower' : 'layer');
  } else s += clouds(c, cn);
  if (!T.night && !T.wx && c.r.chance(0.25)) s += birds(c, c.r.range(0.2, 0.8) * c.W, c.hz * 0.35, c.r.int(3, 7));
  if (c.mood > 0 && (T.k === 'day' || T.k === 'rain') && c.r.chance(0.3)) s += rainbow(c, c.r.range(0.3, 0.7) * c.W, c.hz, c.W * 0.28);
  return s;
}
