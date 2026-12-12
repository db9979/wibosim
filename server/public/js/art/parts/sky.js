// Himmel: Verlauf, Sonne, Mond, Sterne, Wolken (vier Formen), Vögel, Regenbogen, Polarlicht.
import { n, rect, circ, ell, path, g, op, lin, rad } from '../svg.js';
import { mix } from '../color.js';

export function skyBg(c) {
  const f = lin(c, [[0, c.P.skyA], [0.62, mix(c.P.skyA, c.P.skyB, 0.6)], [1, c.P.skyB]]);
  return rect(0, 0, c.W, c.hz + 2, f);
}

/** Sonne mit Hof */
export function sun(c, x, y, r) {
  const glow = rad(c, [[0, c.P.sun, 0.75], [0.35, c.P.sun, 0.25], [1, c.P.sun, 0]]);
  return `${circ(x, y, r * 4.2, glow)}${circ(x, y, r, c.P.sunCore)}`;
}

/** Mond (Sichel, Halbmond oder voll) mit Krater */
export function moon(c, x, y, r) {
  const ph = c.r.int(0, 2);
  const glow = rad(c, [[0, '#e8eefc', 0.4], [1, '#e8eefc', 0]]);
  let s = circ(x, y, r * 3.2, glow) + circ(x, y, r, '#eef2fb');
  if (ph === 0) s += circ(x + r * 0.45, y - r * 0.2, r * 0.92, c.P.skyA);
  else if (ph === 1) s += path(`M${n(x)} ${n(y - r)}a${n(r)} ${n(r)} 0 0 1 0 ${n(2 * r)}z`, c.P.skyA, op(0.85));
  else s += circ(x - r * 0.3, y - r * 0.2, r * 0.22, '#d5dcea') + circ(x + r * 0.35, y + r * 0.3, r * 0.15, '#d5dcea');
  return s;
}

/** Sterne als ein Pfad (kleine Rauten), dazu einige helle */
export function stars(c, count) {
  let d = '', big = '';
  for (let i = 0; i < count; i++) {
    const x = c.r() * c.W, y = c.r() * c.hz * 0.8, s = 0.5 + c.r() * 0.7;
    d += `M${n(x)} ${n(y - s)}l${n(s)} ${n(s)}l${n(-s)} ${n(s)}l${n(-s)} ${n(-s)}z`;
    if (i % 9 === 0) big += circ(x, y, s * 1.6, '#ffffff', op(0.25));
  }
  return path(d, '#f4f6ff', op(0.85)) + big;
}

/** Wolke: Form k = puff | streak | layer | tower */
export function cloud(c, x, y, w, k, col, sh) {
  const h = w * 0.32;
  if (k === 'streak') {
    return g(`${path(`M${n(x)} ${n(y)}h${n(w)}a${n(h * 0.25)} ${n(h * 0.25)} 0 0 1 0 ${n(h * 0.5)}h${n(-w)}a${n(h * 0.25)} ${n(h * 0.25)} 0 0 1 0 ${n(-h * 0.5)}z`, col)}${path(`M${n(x + w * 0.3)} ${n(y + h * 0.9)}h${n(w * 0.6)}a${n(h * 0.15)} ${n(h * 0.15)} 0 0 1 0 ${n(h * 0.3)}h${n(-w * 0.6)}a${n(h * 0.15)} ${n(h * 0.15)} 0 0 1 0 ${n(-h * 0.3)}z`, col, op(0.7))}`);
  }
  if (k === 'layer') return ell(x + w / 2, y + h * 0.3, w * 0.6, h * 0.28, col, op(0.8)) + ell(x + w * 0.6, y + h * 0.15, w * 0.35, h * 0.2, col);
  const parts = k === 'tower' ? 5 : 3 + c.r.int(0, 2);
  let s = ell(x + w / 2, y + h * 0.82, w / 2, h * 0.22, sh);
  for (let i = 0; i < parts; i++) {
    const t = (i + 0.5) / parts, rr = (k === 'tower' ? h * 0.75 : h * 0.55) * (1 - Math.abs(t - 0.5) * 0.9) * (0.8 + c.r() * 0.4);
    s += circ(x + w * (0.12 + t * 0.76), y + h * 0.75 - rr * (k === 'tower' ? 1.1 : 0.7), rr, col);
  }
  return s + path(`M${n(x)} ${n(y + h * 0.8)}h${n(w)}v${n(h * 0.2)}h${n(-w)}z`, col, ' rx="2"');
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
    s += rect(0, 0, c.W, c.hz * 0.45, c.P.cloud, op(0.35));
    s += clouds(c, cn + 2, T.wx === 'storm' ? 'tower' : 'layer');
  } else s += clouds(c, cn);
  if (!T.night && !T.wx && c.r.chance(0.25)) s += birds(c, c.r.range(0.2, 0.8) * c.W, c.hz * 0.35, c.r.int(3, 7));
  if (c.mood > 0 && (T.k === 'day' || T.k === 'rain') && c.r.chance(0.3)) s += rainbow(c, c.r.range(0.3, 0.7) * c.W, c.hz, c.W * 0.28);
  return s;
}
