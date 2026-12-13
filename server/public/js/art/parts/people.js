// Menschen als flache Silhouetten: stehen, gehen, Aktentasche, Schirm, Schild (leer), Arm hoch, Kind, Telefon,
// Megafon, Kamera. Menge (crowd) mit Größen- und Farbstreuung. Keine Gesichter, keine Abzeichen.
import { n, rect, rrect, circ, ell, poly, path, line, g, op } from '../svg.js';
const n1 = n;
import { mix, darken, lighten } from '../color.js';
import { head3, headStyle } from '../v3/kopf.js';

export const POSES = ['stand', 'walk', 'case', 'umbrella', 'placard', 'arm', 'child', 'phone', 'megaphone', 'camera'];

// erfundene Menschen in vielen Hauttönen, Haarfarben und Kleidungsstücken
const SKIN = ['#f1c9a5', '#e0ac85', '#c98e64', '#a86f48', '#7d4f33', '#f5d6bd', '#d29b73'];
const HAIR = ['#2b211c', '#4a3324', '#6b4a2e', '#a8774a', '#d9b778', '#1d1d24', '#8b8b8b', '#e2e0dc'];
const LEGS = ['#2b3447', '#3a3f4a', '#4a5568', '#5b4a3a', '#30496b', '#5d6470', '#7a6a55'];
const SHIRT = ['#f4f4f0', '#dfe9f5', '#f3eadb', '#e8e8ee'];

/** eine Person, Füße bei (x, yb), Höhe h; ab etwa 15 Einheiten Höhe mit Hemdkragen, Händen, Schuhen und Kantenlicht */
export function person(c, x, yb, h, o = {}) {
  const P = c.P, pose = o.pose ?? c.r.pick(['stand', 'walk', 'case', 'phone', 'stand']);
  const col = o.col ?? c.r.pick(c.crowdCols), fine = h >= 15 && o.fine !== false;
  const skin = o.skin ?? mix(c.r.pick(SKIN), P.haze, c.T.night ? 0.25 : 0.08), hairC = mix(c.r.pick(HAIR), P.dk, c.T.night ? 0.3 : 0.05);
  const legC = mix(c.r.pick(LEGS), col, 0.15), dkC = darken(col, 0.22), skirt = c.r.chance(0.28), long = c.r.chance(0.35);
  if (pose === 'child') h *= 0.62;
  const hr = h * 0.08, sw = h * 0.28, top = yb - h, sy = top + h * 0.19, hy = yb - h * 0.46;
  let s = fine ? ell(x - (c.lx ?? 1) * h * 0.12, yb, h * 0.22, h * 0.035, P.shc, op(0.3)) : '';
  // Beine (oder Rock), Schuhe
  if (pose === 'walk') s += path(`M${n(x - sw * 0.3)} ${n(hy)}l${n(-sw * 0.32)} ${n(h * 0.44)}h${n(sw * 0.24)}l${n(sw * 0.3)} ${n(-h * 0.3)}l${n(sw * 0.18)} ${n(h * 0.3)}h${n(sw * 0.24)}l${n(-sw * 0.2)} ${n(-h * 0.44)}z`, legC);
  else if (skirt && pose !== 'child') s += path(`M${n(x - sw * 0.2)} ${n(yb)}v${n(-h * 0.24)}h${n(sw * 0.14)}v${n(h * 0.24)}zM${n(x + sw * 0.06)} ${n(yb)}v${n(-h * 0.24)}h${n(sw * 0.14)}v${n(h * 0.24)}z`, mix(skin, legC, 0.55))
    + path(`M${n(x - sw * 0.38)} ${n(hy)}h${n(sw * 0.76)}l${n(sw * 0.1)} ${n(h * 0.24)}h${n(-sw * 0.96)}z`, c.r.pick([legC, mix(col, P.a2, 0.4), darken(col, 0.3)]));
  else s += path(`M${n(x - sw * 0.36)} ${n(hy)}h${n(sw * 0.72)}l${n(-sw * 0.04)} ${n(h * 0.46)}h${n(-sw * 0.27)}l${n(-sw * 0.05)} ${n(-h * 0.36)}l${n(-sw * 0.05)} ${n(h * 0.36)}h${n(-sw * 0.27)}z`, legC);
  if (fine) s += path(`M${n(x - sw * 0.42)} ${n(yb)}a${n(sw * 0.18)} ${n(h * 0.03)} 0 0 1 ${n(sw * 0.36)} 0zM${n(x + sw * 0.06)} ${n(yb)}a${n(sw * 0.18)} ${n(h * 0.03)} 0 0 1 ${n(sw * 0.36)} 0z`, '#1d1f26');
  // Arme hinter dem Rumpf, Hände
  const ay = sy + h * 0.02, al = h * 0.3;
  s += path(`M${n(x - sw * 0.5)} ${n(ay)}l${n(-sw * 0.1)} ${n(al)}h${n(sw * 0.17)}l${n(sw * 0.08)} ${n(-al * 0.8)}zM${n(x + sw * 0.5)} ${n(ay)}l${n(sw * 0.1)} ${n(al)}h${n(-sw * 0.17)}l${n(-sw * 0.08)} ${n(-al * 0.8)}z`, dkC);
  if (fine) s += circ(x - sw * 0.52, ay + al + h * 0.015, h * 0.028, skin) + circ(x + sw * 0.52, ay + al + h * 0.015, h * 0.028, skin);
  // Rumpf: Jacke oder Mantel mit runden Schultern, leicht tailliert
  const bot = long ? hy + h * 0.14 : hy + h * 0.03;
  s += path(`M${n(x - sw * 0.42)} ${n(bot)}l${n(-sw * 0.06)} ${n(-(bot - sy) * 0.8)}q0 ${n(-h * 0.06)} ${n(sw * 0.2)} ${n(-h * 0.065)}h${n(sw * 0.56)}q${n(sw * 0.2)} 0 ${n(sw * 0.2)} ${n(h * 0.065)}l${n(-sw * 0.06)} ${n((bot - sy) * 0.8)}z`, col);
  if (fine) {
    // Hemd mit Kragen und (manchmal) Krawatte, Kantenlicht auf der Sonnenseite
    s += path(`M${n(x - sw * 0.14)} ${n(sy - h * 0.06)}h${n(sw * 0.28)}l${n(-sw * 0.14)} ${n(h * 0.16)}z`, c.r.pick(SHIRT));
    if (c.r.chance(0.4)) s += path(`M${n(x - sw * 0.04)} ${n(sy - h * 0.04)}h${n(sw * 0.08)}l${n(sw * 0.02)} ${n(h * 0.1)}l${n(-sw * 0.06)} ${n(h * 0.03)}l${n(-sw * 0.06)} ${n(-h * 0.03)}z`, c.r.pick([P.a1, P.a3, '#8c2f39', '#2f4f8c']));
    s += path(`M${n(x + (c.lx < 0 ? -1 : 1) * sw * 0.44)} ${n(sy - h * 0.02)}l${n((c.lx < 0 ? -1 : 1) * sw * 0.04)} ${n(bot - sy)}`, 'none', ` stroke="${P.hl}" stroke-width="${n(Math.max(0.4, h * 0.012))}"${op(c.T.night ? 0.2 : 0.4)}`);
  }
  // Hals, Kopf, Haar (kurz, lang oder Knoten)
  s += fine ? rect(x - hr * 0.35, top + hr * 1.6, hr * 0.7, h * 0.06, darken(skin, 0.12)) : '';
  if (fine && hr >= 2.6 && o.hair !== false) {
    // groß genug: Kopf mit Frisur (kopf.js), Gesicht erst ab hr 4.5 wegen des Bytebudgets; die Zufallsfolge bleibt gleich
    c.r.int(0, 3);
    const st = headStyle(`${n(x)}|${n(yb)}|${skin}|${hairC}`);
    s += head3(x, top + hr * 1.15, hr, { skin, hair: hairC, style: st.style, grey: st.grey, dir: o.flip ? -1 : 1, lit: c.lx ?? 1, face: hr >= 4.5 });
  } else s += circ(x, top + hr * 1.15, hr, skin);
  if (o.hair !== false && !(fine && hr >= 2.6)) {
    const hk = c.r.int(0, 3);
    if (hk === 0) s += path(`M${n(x - hr * 1.05)} ${n(top + hr * 1.2)}a${n(hr * 1.05)} ${n(hr * 1.1)} 0 0 1 ${n(hr * 2.1)} 0q${n(-hr * 0.9)} ${n(-hr * 0.6)} ${n(-hr * 2.1)} 0z`, hairC);
    else if (hk === 1) s += path(`M${n(x - hr * 1.1)} ${n(top + hr * 2.6)}v${n(-hr * 1.4)}a${n(hr * 1.1)} ${n(hr * 1.15)} 0 0 1 ${n(hr * 2.2)} 0v${n(hr * 1.4)}h${n(-hr * 0.4)}v${n(-hr * 1.2)}q${n(-hr * 0.7)} ${n(-hr * 0.5)} ${n(-hr * 1.4)} 0v${n(hr * 1.2)}z`, hairC);
    else if (hk === 2) s += path(`M${n(x - hr)} ${n(top + hr * 1.1)}a${n(hr)} ${n(hr)} 0 0 1 ${n(hr * 2)} 0q${n(-hr)} ${n(-hr * 0.35)} ${n(-hr * 2)} 0z`, hairC) + circ(x, top + hr * 0.05, hr * 0.42, hairC);
    else s += path(`M${n(x - hr)} ${n(top + hr)}a${n(hr)} ${n(hr * 0.9)} 0 0 1 ${n(hr * 2)} 0z`, hairC);
  }
  const ax = x + sw * 0.5;
  if (pose === 'case') s += rect(ax - sw * 0.12, yb - h * 0.44, sw * 0.62, h * 0.17, darken(P.a3, 0.45), ' rx="0.6"') + rect(ax + sw * 0.08, yb - h * 0.47, sw * 0.2, h * 0.03, darken(P.a3, 0.6));
  else if (pose === 'umbrella') s += line(ax, ay + h * 0.15, ax, top - h * 0.12, P.dk, 0.7) + path(`M${n(ax - h * 0.32)} ${n(top - h * 0.1)}a${n(h * 0.32)} ${n(h * 0.2)} 0 0 1 ${n(h * 0.64)} 0q${n(-h * 0.08)} ${n(-h * 0.04)} ${n(-h * 0.16)} 0q${n(-h * 0.08)} ${n(-h * 0.04)} ${n(-h * 0.16)} 0q${n(-h * 0.08)} ${n(-h * 0.04)} ${n(-h * 0.16)} 0q${n(-h * 0.08)} ${n(-h * 0.04)} ${n(-h * 0.16)} 0z`, o.ucol ?? c.r.pick([P.a1, P.a2, P.a3, P.dk]));
  else if (pose === 'placard') s += line(ax, ay, ax, top - h * 0.25, darken(P.a2, 0.4), 0.9) + rrect(ax - h * 0.2, top - h * 0.48, h * 0.4, h * 0.26, 0.8, o.pcol ?? c.r.pick([P.lt, lighten(P.a2, 0.4), lighten(P.a1, 0.5)]));
  else if (pose === 'arm') s += path(`M${n(ax - 0.5)} ${n(ay + h * 0.02)}l${n(sw * 0.35)} ${n(-h * 0.3)}`, 'none', ` stroke="${col}" stroke-width="${n(sw * 0.22)}" stroke-linecap="round"`) + (fine ? circ(ax + sw * 0.32, ay - h * 0.29, h * 0.03, skin) : '');
  else if (pose === 'phone') s += path(`M${n(ax - sw * 0.05)} ${n(ay)}q${n(sw * 0.05)} ${n(h * 0.16)} ${n(-sw * 0.38)} ${n(-h * 0.02)}`, 'none', ` stroke="${dkC}" stroke-width="${n(sw * 0.17)}" stroke-linecap="round"`) + rect(x + hr * 0.4, top + hr * 0.7, hr * 0.45, hr * 0.95, '#1d1f26');
  else if (pose === 'megaphone') s += poly([ax, ay - h * 0.05, ax + h * 0.2, ay - h * 0.14, ax + h * 0.2, ay + h * 0.06], P.a1);
  else if (pose === 'camera') s += rect(ax - h * 0.05, ay - h * 0.12, h * 0.18, h * 0.12, P.dk) + circ(ax + h * 0.13, ay - h * 0.06, h * 0.035, P.lt);
  return o.flip && (fine || pose !== 'stand') ? `<g transform="translate(${n(2 * x)} 0) scale(-1 1)">${s}</g>` : s;
}

/**
 * ferne Menschen als vereinfachte Silhouetten: je Kleiderfarbe ein Pfad, Köpfe in einem Pfad, Schilder und Stangen
 * in je einem Pfad. Dunst (haze 0…1) und kleinere Größe lassen die hinteren Reihen zurücktreten.
 */
export function figures(c, x1, x2, yb, h, k, haze, o = {}) {
  const n = h < 16 ? (v) => Math.round(v * 2) / 2 : n1;
  const P = c.P, cols = c.crowdCols.slice(0, 5).map((x) => mix(x, P.haze, haze)), body = cols.map(() => '');
  const skin = mix(mix('#c99a78', P.dk, c.T.night ? 0.35 : 0.1), P.haze, haze);
  const sc = [P.lt, lighten(P.a2, 0.35), lighten(P.a1, 0.45), lighten(P.a3, 0.4)].map((x) => mix(x, P.haze, haze * 0.8)), sign = sc.map(() => '');
  let head = '', stick = '';
  for (let i = 0; i < k; i++) {
    const x = x1 + ((i + 0.5 + c.r.range(-0.35, 0.35)) / k) * (x2 - x1), hh = h * c.r.range(0.86, 1.1), sw = hh * 0.3, y = yb + c.r.range(-0.04, 0.04) * h, hr = hh * 0.085;
    if (x < -sw || x > c.W + sw) continue; // außerhalb des Bildes
    body[c.r.int(0, cols.length - 1)] += `M${n(x - sw * 0.4)} ${n(y)}l${n(sw * 0.05)} ${n(-hh * 0.64)}q${n(sw * 0.02)} ${n(-hh * 0.14)} ${n(sw * 0.35)} ${n(-hh * 0.14)}q${n(sw * 0.33)} 0 ${n(sw * 0.35)} ${n(hh * 0.14)}l${n(sw * 0.05)} ${n(hh * 0.64)}z`;
    head += `M${n(x)} ${n(y - hh + hr * 1.2)}h0`; // Kopf als runde Linienkappe: ein Punkt statt zweier Bögen
    const pose = typeof o.pose === 'function' ? o.pose(i, 1) : o.pose;
    if ((pose === 'placard' && c.r.chance(0.6)) || (pose === 'arm' && c.r.chance(0.25))) {
      const sx = x + sw * 0.45, st = y - hh * 1.25;
      stick += `M${n(sx)} ${n(y - hh * 0.55)}V${n(st)}`;
      sign[i % sc.length] += `M${n(sx - hh * 0.18)} ${n(st - hh * 0.2)}h${n(hh * 0.36)}v${n(hh * 0.22)}h${n(-hh * 0.36)}z`;
    } else if (pose === 'arm') stick += `M${n(x + sw * 0.4)} ${n(y - hh * 0.72)}l${n(sw * 0.3)} ${n(-hh * 0.32)}`;
  }
  let s = body.map((d, j) => (d ? path(d, cols[j]) : '')).join('') + path(head, 'none', ` stroke="${skin}" stroke-width="${n(h * 0.17)}" stroke-linecap="round"`);
  if (stick) s += path(stick, 'none', ` stroke="${mix(P.dk, P.haze, haze)}" stroke-width="${n(Math.max(0.5, h * 0.03))}" stroke-linecap="round"`);
  s += sign.map((d, j) => (d ? path(d, sc[j]) : '')).join('');
  return s;
}

/** Menschenmenge zwischen x1 und x2: hinten kleiner, blasser und vereinfacht (Tiefenstaffelung) */
export function crowd(c, x1, x2, yb, h, num, o = {}) {
  let s = '';
  const rows = o.rows ?? (num > 10 ? 3 : num > 4 ? 2 : 1);
  for (let row = rows - 1; row >= 0; row--) {
    const k = Math.ceil(num / rows), hh = h * (1 - row * 0.16), y = yb - row * h * 0.18;
    if (row > 0) { s += figures(c, x1 - row * h * 0.1, x2 + row * h * 0.1, y, hh, k + row, 0.12 + row * 0.16, o); continue; }
    for (let i = 0; i < k; i++) {
      const x = x1 + ((i + 0.5 + c.r.range(-0.3, 0.3)) / k) * (x2 - x1);
      const col = c.r.pick(c.crowdCols);
      if (x < -hh * 0.4 || x > c.W + hh * 0.4) continue;
      s += person(c, x, y, hh * c.r.range(0.88, 1.08), { fine: o.fine ?? (num <= 6 || h > 30), pose: o.pose ? (typeof o.pose === 'function' ? o.pose(i, row) : o.pose) : undefined, col, flip: c.r.chance(0.5) });
    }
  }
  return s;
}

/** große Menge in der Tiefe: Reihen von hinten (klein, im Dunst) nach vorn, ganz hinten eine dichte Kopfreihe */
export function throng(c, x1, x2, yb, h, o = {}) {
  const P = c.P, rows = o.rows ?? 4;
  let s = '';
  // dichte, ferne Masse als gewellte Fläche aus Köpfen und Schultern
  const my = yb - h * 0.95, mh = h * 0.28, mc = mix(mix(P.dk, P.mid, 0.4), P.haze, 0.5);
  const xa = Math.max(x1 - h, -mh), xb = Math.min(x2 + h, c.W + mh);
  let d = `M${n(xa)} ${n(my + mh)}`;
  // Kopf an Kopf: relative Bögen (q) statt absoluter Kreisbögen, damit der Umriss klein bleibt
  let py = my + mh;
  for (let x = xa; x < xb; x += mh * 0.6) { const y = my - c.r.range(0, mh * 0.35); d += `l${n(mh * 0.2)} ${n(y - py)}q${n(mh * 0.2)} ${n(-mh * 0.3)} ${n(mh * 0.4)} 0`; py = y; }
  s += path(`${d}L${n(xb)} ${n(my + mh)}z`, mc);
  for (let row = rows - 1; row >= 1; row--) {
    const t = row / rows, hh = h * (1 - t * 0.55), y = yb - h * t * 0.75;
    s += figures(c, x1 - h * t * 0.4, x2 + h * t * 0.4, y, hh, Math.round((o.per ?? 9) * (1 + t * 0.6)), 0.08 + t * 0.5, o);
  }
  return s + (o.front === 0 ? '' : crowd(c, x1, x2, yb, h, o.front ?? 6, { ...o, rows: 1, fine: h > 30 }));
}
