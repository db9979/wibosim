// Stufe 3: Siegerehrungen im Saal (Innenraum-Motive des Sports) mit Menschen statt schwebender Riesenobjekte.
// sport:medaillen – drei Medaillengewinnerinnen in Großansicht vor einer Pressewand mit erfundenen Sponsoren;
// sport:festhalle – Bühne mit Banner des Vereins, Mannschaft mit Pokal, Publikum von hinten, Wimpelketten über der
// Bühne, Konfetti und Bühnenlicht. Alle Namen sind erfunden; Figuren stehen auf Boden bzw. Bühne (Fußpunkte gemeldet).
import { lighten, darken, n, P, R, O } from './core.js';
import { textAt } from './bau3.js';
import { standing } from './figur.js';
import { ROOM, wallPre, screen, stage, stageDressing } from './moebel.js';
import { medal, cup, confetti, bunting, clubs } from './sport.js';

/** erfundene Sponsoren der Pressewand */
const SPONS = ['NORDKAMM', 'VELTRA', 'HOLM GETRÄNKE', 'SEEFELD', 'KANTEN ENERGIE', 'OSTHAFEN BANK', 'WIBO MOBIL', 'LINDQVIST'];
const MED = [['#e8c23a', 0], ['#c8ccd0', -1], ['#c88a4a', 1]];

/** Pressewand: Rückwand im Raster mit Sponsorennamen (versetzte Reihen), oben ein Band in Vereinsfarbe */
function pressWall(c, half, Yc, Zw, r, col) {
  const Z = Zw - 0.02, names = r.shuffle(SPONS);
  let s = solidWall(c, -half, half, 0, Yc, Z, '#f2f0ea');
  s += R(...box(c, -half, half, Yc - 0.55, Yc, Z), col);
  let k = 0;
  for (let y = 0.55, row = 0; y < Yc - 0.7; y += 0.62, row++) for (let x = -half + 0.7 + (row % 2) * 0.75; x < half - 0.4; x += 1.5, k++) {
    s += textAt(c, x, y, Z - 0.005, 0.15, names[k % names.length], k % 3 === 0 ? col : '#2a2e3a', { weight: 800 });
  }
  return s;
}
const box = (c, x0, x1, y0, y1, Z) => { const a = c.p(x0, y1, Z), b = c.p(x1, y0, Z); return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; };
const solidWall = (c, x0, x1, y0, y1, Z, col) => R(...box(c, x0, x1, y0, y1, Z), c.lgu([[0, lighten(col, 0.04)], [1, darken(col, 0.1)]], 0, c.p(0, y1, Z)[1], 0, c.p(0, y0, Z)[1]));

/** Medaillen: drei Sportlerinnen dicht vor der Pressewand, die Siegerin in der Mitte, Medaillen am Band */
function medaillen(c, p, pl, r) {
  const R3 = c.room3, Zw = R3.Zw, X0 = pl.X, items = [], [club] = clubs(r.fork('verein'));
  const col = club[2];
  items.push({ z: Zw - 0.01, f: () => pressWall(c, R3.half, R3.Yc, Zw, r.fork('wand'), col) });
  const Zi = Zw - 2.2, ar = r.fork('athletinnen');
  MED.forEach(([mc, sd], i) => {
    const rr = ar.fork(`a${i}`), Xi = X0 + sd * 0.78, Z = Zi + (i ? 0.25 : 0), hm = rr.range(1.66, 1.8);
    // Siegerin hält die Medaille vor die Brust, die anderen winken bzw. stehen locker (Hand in der Tasche)
    const o = i === 0 ? { hands: [[-11, 47], [3, 72]] } : i === 1 ? { hands: [[-12, 110], [11, 47]] } : { pose: 'tasche1' };
    items.push({ z: Z, f: () => standing(c, Xi, Z, rr, { ...o, hm, coat: i === 0 ? col : rr.pick([darken(col, 0.2), '#f2f2ee', '#2a2e3a']), pants: '#1e2024', kind: 'jacke', dir: -sd || rr.sign(), t3: 0.2, name: 'Sportlerin' }) + medal(c, Xi, Z, 0, hm, mc) });
  });
  // Blitzlichter der Fotografen auf der Wand (weich, nur angedeutet)
  items.push({ z: Zw - 0.015, f: () => {
    let s = '';
    for (let i = 0; i < 2; i++) { const [x, y] = c.p(X0 + (i ? 1.9 : -2.1), 1.5 + i * 0.3, Zw); s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(c.sx(0.5, Zw))}" fill="#fff" opacity=".08"/>`; }
    return s;
  } });
  return { items, logo: false };
}

/** Festhalle: Bühne mit Banner, Mannschaft mit Pokal, Publikum von hinten, Wimpelketten, Konfetti, Bühnenlicht */
function festhalle(c, p, pl, r) {
  const R3 = c.room3, Zw = R3.Zw, X0 = pl.X, items = [], half = R3.half, [club] = clubs(r.fork('verein'));
  const col = club[2], col2 = club[3], wl = pl.wall, sh = 0.8, sz0 = Zw - 3.0;
  pl.cornerY = sh;   // Pflanzen in den Ecken stehen auf der Bühne
  // Banner auf der Leinwand: Vereinsfarben, Streifen, Vereinsname (erfunden)
  items.push({ z: Zw - 0.01, f: () => screen(c, wl.x0, wl.x1, wl.y0, wl.y1, Zw - 0.03, (x, y, w, h) => {
    let s = R(x, y, w, h, c.lgu([[0, lighten(col, 0.1)], [1, darken(col, 0.35)]], x, y, x, y + h));
    s += P(`M${n(x)} ${n(y + h * 0.7)}L${n(x + w)} ${n(y + h * 0.35)}V${n(y + h * 0.5)}L${n(x)} ${n(y + h * 0.85)}z`, col2, O(0.85));
    return s;
  }) + textAt(c, (wl.x0 + wl.x1) / 2, wl.y0 + (wl.y1 - wl.y0) * 0.5, Zw - 0.04, 0.5, club[1], col2 === '#f2f2ee' ? '#ffffff' : col2, { weight: 800, ls: 2 }) });
  items.push({ z: sz0 - 0.02, f: () => stage(c, -half + 0.4, half - 0.4, sz0, Zw, sh, '#3a3e48') });
  // Mannschaft auf der Bühne: Kapitänin in der Mitte stemmt den Pokal, die anderen jubeln, klatschen, umarmen
  const tr = r.fork('team'), k = 5, Zt = sz0 + 1.1;
  for (let i = 0; i < k; i++) {
    const rr = tr.fork(`t${i}`), off = (i - (k - 1) / 2) * 0.8, Xi = X0 + off, Z = Zt + (i % 2) * 0.35, cap = i === 2;
    const hands = cap ? [[-6, 117], [6, 117]] : rr.pick([[[-14, 114], [14, 114]], [[-11, 46], [13, 112]], [[-2, 76], [3, 77]], [[-12, 60], [12, 112]]]);
    items.push({ z: Z, f: () => {
      const hm = rr.range(1.68, 1.86);
      let s = standing(c, Xi, Z, rr, { Y: sh, hm, hands, coat: i % 3 === 1 ? col2 : col, pants: '#1e2024', kind: 'jacke', dir: off > 0 ? -1 : 1, t3: 0.25, shadow: false, name: 'Spielerin' });
      if (cap) { const [x, y] = c.p(Xi, sh, Z), u = c.sx(hm, Z) / 100; s += cup(c, x, y - u * 115, u * 34); }
      return s;
    } });
  }
  // Wimpelkette über der Bühne und Konfetti über allem
  const br = r.fork('wimpel');
  for (const [y, sag, z] of [[R3.Yc - 0.45, 0.6, sz0 + 0.2]]) items.push({ z: z - 0.05, f: () => bunting(c, [-half + 0.2, y, z], [half - 0.2, y, z], sag, br) });
  stageDressing(c, p, items, r.fork('buehne'), { sx0: -half + 0.4, sx1: half - 0.4, sz0, Zw, sh, wl, Yc: R3.Yc, half, X0, press: false, lx: null, lz: 0 });
  // Publikum von hinten: stehend, manche mit erhobenen Armen, die vordere Reihe unten angeschnitten
  const pr = r.fork('publikum');
  for (let row = 0; row < 1; row++) {
    const Z = sz0 - 1.3, w = Math.min(half - 0.4, (c.W * 0.55 * Z) / c.f), m = Math.max(4, Math.round((2 * w) / 0.95));
    for (let i = 0; i < m; i++) {
      const rr = pr.fork(`p${row}-${i}`), Xi = -w + (i + 0.5) * (2 * w) / m + rr.range(-0.12, 0.12), Zi = Z + rr.range(-0.15, 0.15);
      items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { back: true, maxLod: 1, dir: rr.sign(), pose: rr.weighted([['haengen', 5], ['jubel', 1], ['faust', 1], ['handy', 0.5]]), kind: rr.pick(['jacke', 'pulli', 'hemd']), coat: rr.chance(0.4) ? col : undefined }) });
    }
  }
  items.push({ z: 0.5, f: () => confetti(c, r.fork('konfetti'), ['#ffe08a', '#ffffff', col, col2 === '#f2f2ee' ? '#e8302a' : col2], 0, c.H * 0.6, 40) });
  return { items, logo: false };
}

export const EHRUNG_M = {
  'sport:medaillen': ROOM(7, 4, wallPre(4, 1.5, 3.5, 0), medaillen, 'buehne', { eye: { wide: 1.6, close: 1.55, low: 1.3, high: 2.4 } }),
  'sport:festhalle': ROOM(9, 4.5, wallPre(5.6, 1.9, 4.2, 0), festhalle, 'buehne'),
};
