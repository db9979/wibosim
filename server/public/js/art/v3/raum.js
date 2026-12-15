// Stufe 3, Innenräume mit Leben: Bausteine, die einen Raum füllen und beleben. Raumstil je Motiv (Handelssaal, Bühne,
// Rat, Labor, Tresor, Halle) mit eigener Wand-, Decken- und Bodengestaltung, Bildschirminhalte passend zur Meldung
// (fallende Kurven bei schlechten Nachrichten, Weltkarte mit Konfliktmarke bei Weltgeschehen, Wärmekarte, Kurstabelle,
// Eilmeldung), LED-Laufband mit Kursen erfundener Werte, Weltuhren mit erfundenen Städten, Pflanzen, Bilder, Türen,
// Feuerlöscher, Kabel, Papiere, Kaffeebecher, Lichtinseln und Alarmlicht bei Krisen. Was sich später bewegen darf
// (Laufband, flackernde Bildschirme, Uhrzeiger, LEDs, Dampf, Wolken vor dem Fenster), meldet einen Merkpunkt in
// c.hooks; daraus baut art/v3/leben.js die zuschaltbare Animationsebene. Das stehende Bild ist auch ohne sie vollständig.
// Keine echten Namen: Laufband, Uhren und Schilder zeigen nur erfundene Kürzel, Länder und Einrichtungen.
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, clamp, glow } from './core.js';
import { rq, rqd, textAt } from './bau3.js';
import { trend, dirCol, FONT } from '../cue.js';
import { candles, chartGrid } from '../parts/stage.js';

// ------------------------------------------------------------------------------------------- Stil und Stimmung
/** Raumstil eines Plans (gesetzt von den Möbel-Motiven über pl.style, sonst „halle“) */
export const STYLE = {
  handel: { walls: ['#3c4656', '#46505f', '#353f4e'], ceil: 'raster', floor: 'carpet', floorC: ['#4a5260', '#3e4654', '#565a66'], panel: 'slats', yc: [3.4, 3.7], facade: true, ceilC: '#d6dae0', tile: 1.2 },
  buehne: { walls: ['#2f3542', '#383d4a', '#40384a'], ceil: 'truss', floor: 'carpet', floorC: ['#5a3a3e', '#3a4256', '#4a4040'], panel: 'acoustic', yc: [5.4, 6.2] },
  rat: { walls: ['#e6dccd', '#e2d6c4', '#dcd2c2'], ceil: 'coffer', floor: 'runner', floorC: ['#8a6a4a', '#7a5a3e'], panel: 'none', yc: [5.0, 6.0] },
  labor: { walls: ['#e9edf0', '#e2e8ec', '#edf0ee'], ceil: 'raster', floor: 'vinyl', floorC: ['#b8c2c8', '#a8b4b0', '#c0c4c8'], panel: 'tiles', yc: [3.0, 3.3], ceilC: '#e2e6ea' },
  tresor: { walls: ['#9a968e', '#8e9298', '#a49e94'], ceil: 'raster', floor: 'stone', floorC: ['#6a6a6a', '#7a766e'], panel: 'concrete', yc: [2.8, 3.0], ceilC: '#cfd2d4', noWin: true },
  werk: { walls: ['#c4c6c4', '#bcc0c4', '#ccc8c0'], ceil: 'strips', floor: 'stone', floorC: ['#8a8e90', '#96948e', '#7e8488'], panel: 'concrete', yc: [6.4, 7.4] },
  halle: { walls: ['#e8e0d2', '#dfe4e6', '#e6dccd', '#d8d2c8'], ceil: 'panels', floor: 'parquet', floorC: ['#a8794f', '#8a6a4a', '#9a7a58'], panel: 'wainscot', yc: [4.8, 6.0] },
};
const CRISIS = new Set(['konflikt', 'unglueck', 'cyber', 'insolvenz', 'sturm', 'hochwasser', 'virus', 'ruestung', 'drohne']);
/** Stimmung eines Raums: alarm (Krise), gut, schlecht oder ruhig */
export function moodOf(p) {
  const m = p.mood ?? 0;
  if (m < -0.4 || (m < -0.12 && (CRISIS.has(p.topic) || p.cat === 'krise'))) return 'alarm';
  if (m > 0.2) return 'gut';
  if (m < -0.15) return 'schlecht';
  return 'ruhig';
}
/** Weltlage auf den Bildschirmen (Karte mit Marke) bei Konflikt, Frieden, Zoll, Hafen, Öl, Gas */
export const worldy = (p) => ['konflikt', 'frieden', 'zoll', 'hafen', 'oel', 'gas', 'logistik', 'ruestung', 'drohne'].includes(p.topic) || p.cat === 'krise';
const dirOf = (p) => p.cue?.arrow ?? (p.mood > 0.15 ? 'up' : p.mood < -0.15 ? 'down' : null);

/** Merkpunkt für die Animationsebene (höchstens 160, zieht keinen Zufall) */
export function hook(c, o) { if (c.mirror == null && c.hooks && c.hooks.length < 150) c.hooks.push(o); }

// ------------------------------------------------------------------------------------------- erfundene Namen
/** erfundene Werte des Laufbands (keine echten Firmen oder Indizes) */
const TICK = ['WIBO 10', 'WIB-MITTEL', 'NORDKRONE', 'HAFENBK', 'STAHLWERK W', 'AGRAVIS W', 'VOLTARA', 'KRONENBRÄU', 'TELWIB', 'LUFTWIB', 'BAUSTEIN AG', 'MEDIWIB', 'ANLEIHE 10J', 'GOLD/WD', 'ÖL NORDSEE-W', 'VGU/WD'];
/** erfundene Städte der Weltuhren (Wiborien und die erfundenen Nachbarn) */
const CLOCKS = [['WIBORIEN', 0], ['NORDMARK', -1], ['VALDORIA', 1], ['OSTRAVIEN', 3], ['SÜDMEER', 7]];

/** Laufband-Text: Kürzel, Kurs und Veränderung; Farbe nach Richtung */
export function tickerItems(p, r, k = 9) {
  const d = dirOf(p), out = [];
  const bias = d === 'up' ? 0.7 : d === 'down' ? 0.25 : 0.5;
  for (let i = 0; i < k; i++) {
    const up = r() < bias, v = r.range(0.1, d ? 3.8 : 1.6);
    out.push({ s: TICK[(i * 5 + r.int(0, TICK.length - 1)) % TICK.length], v: `${(r.range(12, 980)).toFixed(2).replace('.', ',')}`, ch: `${up ? '+' : '−'}${v.toFixed(1).replace('.', ',')} %`, up });
  }
  return out;
}

// ------------------------------------------------------------------------------------------- Bildschirminhalte
/** erfundene Weltkarte: Landmassen als runde Klumpen aus Zufall (keine echte Geografie), Konfliktmarke rot */
function worldMap(c, r, x, y, w, h, o = {}) {
  let s = R(x, y, w, h, '#0c2038');
  // Breitengrade
  let g = '';
  for (let i = 1; i < 5; i++) g += `M${n(x)} ${n(y + (h * i) / 5)}h${n(w)}`;
  for (let i = 1; i < 8; i++) g += `M${n(x + (w * i) / 8)} ${n(y)}v${n(h)}`;
  s += Ln(g, '#2a5a8a', Math.max(0.4, h * 0.006), O(0.5));
  const lands = [[0.2, 0.38, 0.14, 0.2], [0.27, 0.68, 0.08, 0.17], [0.52, 0.32, 0.13, 0.15], [0.56, 0.62, 0.09, 0.16], [0.76, 0.4, 0.15, 0.2], [0.84, 0.76, 0.07, 0.08]];
  let d = '';
  for (const [lx, ly, rx, ry] of lands) {
    const k = 9, cx = x + w * lx, cy = y + h * ly;
    for (let i = 0; i <= k; i++) {
      const a = (i / k) * Math.PI * 2, f = 0.75 + r() * 0.45;
      const px = cx + Math.cos(a) * w * rx * f, py = cy + Math.sin(a) * h * ry * f;
      d += `${i ? 'L' : 'M'}${n(px)} ${n(py)}`;
    }
    d += 'z';
  }
  s += P(d, '#2f6a5a', ' stroke="#5fb89a" stroke-width="' + n(Math.max(0.5, h * 0.008)) + '" stroke-linejoin="round"');
  // Handelsrouten (gestrichelt) und Marken
  const pts = lands.map(([lx, ly]) => [x + w * lx, y + h * ly]);
  let rt = '';
  for (let i = 1; i < pts.length; i++) rt += `M${n(pts[i - 1][0])} ${n(pts[i - 1][1])}Q${n((pts[i - 1][0] + pts[i][0]) / 2)} ${n(Math.min(pts[i - 1][1], pts[i][1]) - h * 0.12)} ${n(pts[i][0])} ${n(pts[i][1])}`;
  s += Ln(rt, '#f2c14e', Math.max(0.5, h * 0.008), ` stroke-dasharray="${n(h * 0.03)} ${n(h * 0.025)}" opacity="0.7"`);
  const hot = o.alarm ? 2 : 1;
  for (let i = 0; i < hot; i++) {
    const [mx, my] = pts[(2 + i * 2) % pts.length], rr = Math.max(2, h * 0.05);
    s += C(mx, my, rr * 2.2, '#ff3b30', O(0.25)) + C(mx, my, rr, '#ff3b30') + C(mx, my, rr * 0.4, '#ffe0dc');
    hook(c, { t: 'ping', x: mx, y: my, r: rr * 2.2, col: '#ff3b30' });
  }
  return s;
}
/** Wärmekarte: Kacheln grün bis rot nach Stimmung */
function heatMap(r, x, y, w, h, mood) {
  let s = R(x, y, w, h, '#0e1726');
  const cols = 6, rows = 4, gw = w / cols, gh = h / rows;
  const bias = mood === 'gut' ? 0.68 : mood === 'alarm' ? 0.18 : mood === 'schlecht' ? 0.3 : 0.5;
  let gr = '', rd = '', nt = '';
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const v = r();
    const q = `M${n(x + i * gw + 0.6)} ${n(y + j * gh + 0.6)}h${n(gw - 1.2)}v${n(gh - 1.2)}h${n(-(gw - 1.2))}z`;
    if (Math.abs(v - 0.5) < 0.06) nt += q; else if (v < bias) gr += q; else rd += q;
  }
  s += P(gr, '#1f9a5e') + P(rd, '#c8382f') + P(nt, '#5a6472');
  return s;
}
/** Kurstabelle: Zeilen mit Balken und Pfeilen */
function table(r, x, y, w, h, mood) {
  let s = R(x, y, w, h, '#0d1626');
  const k = 7, rh = h / (k + 1);
  s += R(x, y, w, rh, '#1d3354');
  let up = '', dn = '', txt = '';
  const bias = mood === 'gut' ? 0.7 : mood === 'alarm' || mood === 'schlecht' ? 0.25 : 0.5;
  for (let i = 0; i < k; i++) {
    const yy = y + rh * (i + 1.2), isUp = r() < bias;
    txt += `M${n(x + w * 0.05)} ${n(yy + rh * 0.3)}h${n(w * r.range(0.18, 0.3))}M${n(x + w * 0.45)} ${n(yy + rh * 0.3)}h${n(w * 0.16)}`;
    const q = `M${n(x + w * 0.72)} ${n(yy + rh * 0.08)}h${n(w * r.range(0.08, 0.22))}v${n(rh * 0.45)}h${n(-w * 0.08)}z`;
    if (isUp) up += q; else dn += q;
  }
  s += Ln(txt, '#b9cbe6', Math.max(0.6, rh * 0.22), O(0.55)) + P(up, '#3fd18a') + P(dn, '#ff5a52');
  return s;
}
/** Linienkurve mit Fläche darunter; meldet die Kurve für das Nachzeichnen */
function areaChart(c, q, x, y, w, h, dir, col, live = true) {
  const pts = trend(q, x + w * 0.04, y + h * 0.12, w * 0.92, h * 0.72, 14, dir);
  let d = 'M';
  for (let i = 0; i < pts.length; i += 2) d += `${i ? 'L' : ''}${n(pts[i])} ${n(pts[i + 1])}`;
  let s = chartGrid(q, x + w * 0.04, y + h * 0.08, w * 0.92, h * 0.8, 3);
  s += P(`${d}L${n(pts[pts.length - 2])} ${n(y + h * 0.88)}L${n(pts[0])} ${n(y + h * 0.88)}z`, col, O(0.18));
  s += Ln(d, col, Math.max(1, h * 0.022), ' stroke-linejoin="round"');
  s += C(pts[pts.length - 2], pts[pts.length - 1], Math.max(1.2, h * 0.03), lighten(col, 0.4));
  if (live && w > 40) hook(c, { t: 'chart', x, y, w, h, pts: pts.map((v, i) => (i % 2 ? (v - y) / h : (v - x) / w)), col });
  return s;
}
/** Eilmeldung: roter Balken mit Schrift und Bildfläche (Karte oder Kurve) */
function breaking(c, q, p, x, y, w, h, mood) {
  let s = (worldy(p) ? worldMap(c, q.r, x, y, w, h * 0.78, { alarm: true }) : areaChart(c, q, x, y, w, h * 0.78, 'down', '#ff5a52'));
  s += R(x, y + h * 0.78, w, h * 0.22, mood === 'alarm' ? '#c0262d' : '#1d3354');
  s += R(x, y + h * 0.78, w * 0.22, h * 0.22, '#ffffff');
  if (h > 26) s += `<text x="${n(x + w * 0.11)}" y="${n(y + h * 0.94)}" text-anchor="middle" font-size="${n(h * 0.14)}" font-weight="800" ${FONT} fill="#c0262d">EIL</text>`;
  s += Ln(`M${n(x + w * 0.27)} ${n(y + h * 0.87)}h${n(w * 0.5)}M${n(x + w * 0.27)} ${n(y + h * 0.93)}h${n(w * 0.34)}`, '#ffffff', Math.max(0.6, h * 0.03), O(0.85));
  return s;
}
/**
 * Inhalt einer Bildschirmkachel: chart | candles | map | heat | table | breaking | bars | index (große Zahl)
 * q: Zeichenkontext der alten Bausteine (trend, candles), p: Plan (Richtung, Thema), live: Kurve meldet sich zum Nachzeichnen
 */
export function content(c, p, q, kind, live = true) {
  const mood = moodOf(p), dir = dirOf(p), col = dirCol(q, dir);
  return (x, y, w, h) => {
    if (kind === 'chart') return areaChart(c, q, x, y, w, h, dir, col, live);
    if (kind === 'candles') return chartGrid(q, x + w * 0.05, y + h * 0.1, w * 0.88, h * 0.8) + candles(q, x + w * 0.06, y + h * 0.12, w * 0.84, h * 0.76, q.r.int(14, 22), dir === 'up' ? -0.05 : dir === 'down' ? 0.05 : 0);
    if (kind === 'map') return worldMap(c, q.r, x, y, w, h, { alarm: mood === 'alarm' });
    if (kind === 'heat') return heatMap(q.r, x, y, w, h, mood);
    if (kind === 'table') return table(q.r, x, y, w, h, mood);
    if (kind === 'breaking') return breaking(c, q, p, x, y, w, h, mood);
    if (kind === 'bars') {
      let s = chartGrid(q, x + w * 0.06, y + h * 0.1, w * 0.88, h * 0.78, 3), d = '';
      for (let i = 0; i < 8; i++) { const t = dir === 'down' ? 1 - i / 8 : dir === 'up' ? i / 8 : 0.5; const bh = h * 0.7 * (0.25 + 0.7 * t) * q.r.range(0.75, 1); d += `M${n(x + w * (0.08 + i * 0.105))} ${n(y + h * 0.88)}v${n(-bh)}h${n(w * 0.07)}v${n(bh)}z`; }
      return s + P(d, col, O(0.9));
    }
    if (kind === 'index') {
      let s = R(x, y, w, h, '#0d1626') + areaChart(c, q, x, y + h * 0.42, w, h * 0.58, dir, col, false);
      if (h > 22) s += `<text x="${n(x + w * 0.06)}" y="${n(y + h * 0.2)}" font-size="${n(h * 0.13)}" font-weight="700" ${FONT} fill="#b9cbe6">WIBO 10</text>`
        + `<text x="${n(x + w * 0.06)}" y="${n(y + h * 0.4)}" font-size="${n(h * 0.2)}" font-weight="800" ${FONT} fill="${col}">${dir === 'down' ? '−' : '+'}${(q.r.range(0.4, 3.2)).toFixed(1).replace('.', ',')} %</text>`;
      return s;
    }
    return '';
  };
}

/** Bildschirm mit Rahmen und Inhalt (Rechteck x0…x1, y0…y1 bei Tiefe Z); meldet sich zum Flackern */
export function panel(c, x0, x1, y0, y1, Z, fill, o = {}) {
  const a = c.p(x0, y1, Z), b = c.p(x1, y0, Z), w = b[0] - a[0], h = b[1] - a[1], fr = Math.max(1.2, c.sx(o.frame ?? 0.06, Z));
  let s = R(a[0] - fr, a[1] - fr, w + 2 * fr, h + 2 * fr, o.bezel ?? '#15181e') + R(a[0], a[1], w, h, '#0b1322');
  s += fill(a[0], a[1], w, h);
  // Glanz
  s += P(`M${n(a[0])} ${n(a[1])}h${n(w * 0.3)}l${n(-w * 0.12)} ${n(h)}h${n(-w * 0.18)}z`, '#ffffff', O(0.045));
  if (o.live !== false && w > 8) hook(c, { t: 'scr', x: a[0], y: a[1], w, h });
  return s;
}

// ------------------------------------------------------------------------------------------- LED-Laufband
/** LED-Laufband (x0…x1, y0…y1 bei Tiefe Z) mit Kursen; meldet sich zum Laufen */
export function tickerBand(c, p, x0, x1, y0, y1, Z, r) {
  const a = c.p(x0, y1, Z), b = c.p(x1, y0, Z), w = b[0] - a[0], h = b[1] - a[1];
  if (h < 3) return '';
  const items = tickerItems(p, r.fork('laufband'), 10), alarm = moodOf(p) === 'alarm';
  let s = R(a[0], a[1] - h * 0.12, w, h * 1.24, '#0a0c10') + R(a[0], a[1], w, h, '#05070a');
  // Text in einer Zeile; was über den Rand ragt, schneidet die Maske ab
  const fs = h * 0.62;
  let x = a[0] + h * 0.4, t = '';
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  if (alarm) { t += `<tspan x="${n(x)}" fill="#ff5a52">+++ EILMELDUNG +++</tspan>`; x += fs * (18 * 0.6 + 1.5); }
  for (const it of items) {
    if (x > b[0]) break;
    t += `<tspan x="${n(x)}" fill="#f2c14e">${esc(it.s)}</tspan><tspan dx="${n(fs * 0.5)}" fill="#e8eef8">${it.v}</tspan><tspan dx="${n(fs * 0.4)}" fill="${it.up ? '#3fd18a' : '#ff5a52'}">${it.up ? '▲' : '▼'} ${it.ch}</tspan>`;
    x += fs * (it.s.length * 0.66 + it.v.length * 0.6 + it.ch.length * 0.6 + 3.4);
  }
  s += `<text y="${n(a[1] + h * 0.76)}" font-size="${n(fs)}" font-weight="700" ${FONT} clip-path="${c.clip(`M${n(a[0])} ${n(a[1])}h${n(w)}v${n(h)}h${n(-w)}z`)}">${t}</text>`;
  // LED-Raster
  if (!c.lite && h > 7) {
    const id = c.def(`led${Math.round(h)}`, (id) => `<pattern id="${id}" width="${n(h / 6)}" height="${n(h / 6)}" patternUnits="userSpaceOnUse"><rect width="${n(h / 6)}" height="${n(h / 6)}" fill="none" stroke="#000" stroke-width="${n(h / 24)}" stroke-opacity=".55"/></pattern>`);
    s += R(a[0], a[1], w, h, `url(#${id})`);
  }
  s += R(a[0], a[1] + h, w, h * 0.5, c.lgu([[0, '#ffd27a', 0.18], [1, '#ffd27a', 0]], 0, a[1] + h, 0, a[1] + h * 1.5));
  hook(c, { t: 'tick', x: a[0], y: a[1], w, h, items: items.map((i) => [i.s, i.v, i.ch, i.up ? 1 : 0]), alarm });
  return s;
}

// ------------------------------------------------------------------------------------------- Weltuhren
/** Reihe runder Wanduhren mit erfundenen Städten (Mitte X der Reihe, Höhe Y, Tiefe Z, Abstand dx m) */
export function clocks(c, X, Y, Z, k, dx, r, o = {}) {
  let s = '';
  const base = r.range(0, 12), min = r.range(0, 60);
  const rad = o.rad ?? 0.26;
  for (let i = 0; i < k; i++) {
    const [name, off] = CLOCKS[i % CLOCKS.length];
    const XX = X + (i - (k - 1) / 2) * dx, [x, y] = c.p(XX, Y, Z), rr = c.sx(rad, Z);
    if (rr < 2) continue;
    s += C(x, y + rr * 0.08, rr * 1.08, '#000', O(0.18)) + C(x, y, rr * 1.06, o.rim ?? '#2a2e36') + C(x, y, rr, '#f4f2ec');
    if (rr > 5) {
      let tk = '';
      for (let j = 0; j < 12; j++) { const a = (j / 12) * Math.PI * 2; tk += `M${n(x + Math.sin(a) * rr * 0.8)} ${n(y - Math.cos(a) * rr * 0.8)}L${n(x + Math.sin(a) * rr * 0.92)} ${n(y - Math.cos(a) * rr * 0.92)}`; }
      s += Ln(tk, '#2a2e36', Math.max(0.5, rr * 0.05));
    }
    const hr = ((base + off) % 12 + min / 60) / 12 * Math.PI * 2, mn = (min / 60) * Math.PI * 2;
    s += Ln(`M${n(x)} ${n(y)}L${n(x + Math.sin(hr) * rr * 0.5)} ${n(y - Math.cos(hr) * rr * 0.5)}M${n(x)} ${n(y)}L${n(x + Math.sin(mn) * rr * 0.78)} ${n(y - Math.cos(mn) * rr * 0.78)}`, '#1a1d22', Math.max(0.7, rr * 0.08), ' stroke-linecap="round"');
    s += C(x, y, Math.max(0.6, rr * 0.07), '#c0262d');
    if (o.labels !== false) s += textAt(c, XX, Y - rad - 0.17, Z, 0.11, name, o.label ?? '#e8eef8', { weight: 700 });
    hook(c, { t: 'clock', x, y, r: rr * 0.82, a: r.range(0, 360) });
  }
  return s;
}

// ------------------------------------------------------------------------------------------- Pflanzen und Kleinkram
/** Topfpflanze auf dem Boden (Fuß X, Z), Höhe hm; Blätter als Büschel */
export function plant(c, X, Z, r, hm = 1.4, Y = 0, onTable = false) {
  if (!onTable) c.foot('Pflanze', X, Y, Z);
  const [x, y] = c.p(X, Y, Z), pw = c.sx(0.42, Z), ph = c.sx(0.45, Z), h = c.sx(hm, Z);
  let s = E(x, y, pw * 0.75, pw * 0.16, '#000', O(0.25));
  s += P(`M${n(x - pw / 2)} ${n(y - ph)}h${n(pw)}l${n(-pw * 0.12)} ${n(ph)}h${n(-pw * 0.76)}z`, r.pick(['#d8d2c8', '#4a4e56', '#b06a48', '#e8e4dc']));
  s += R(x - pw / 2, y - ph, pw, ph * 0.12, '#000', O(0.15));
  const leaf = r.pick(['#3f7a46', '#2f6a4a', '#4a8a4e']);
  let dk = '', lt = '';
  const k = c.lite ? 9 : 16, top = y - ph;
  for (let i = 0; i < k; i++) {
    // schmale, gebogene Blätter (Zimmerpalme bzw. Drachenbaum) aus dem Topf
    const a = -Math.PI / 2 + r.range(-1.15, 1.15), L = h * r.range(0.5, 1), bx = x + Math.cos(a) * L * 0.6, by = top - Math.max(0.25, -Math.sin(a)) * L;
    const lw = Math.max(1, c.sx(0.045, Z)) * r.range(0.8, 1.3), mx = (x + bx) / 2 + Math.cos(a) * L * 0.08, my = (top + by) / 2 - L * 0.12;
    const q = `M${n(x - lw * 0.3)} ${n(top)}Q${n(mx - lw)} ${n(my)} ${n(bx)} ${n(by)}Q${n(mx + lw)} ${n(my + lw * 0.8)} ${n(x + lw * 0.3)} ${n(top)}z`;
    if (i % 2) dk += q; else lt += q;
  }
  s += P(dk, darken(leaf, 0.25)) + P(lt, c.side > 0 ? lighten(leaf, 0.12) : leaf);
  return s;
}
/** Kaffeebecher auf einer Fläche (Fuß X, Y, Z) mit Dampf-Merkpunkt */
export function cup(c, X, Y, Z, r, steam = true) {
  const [x, y] = c.p(X, Y, Z), w = c.sx(0.08, Z), h = c.sx(0.1, Z);
  if (w < 1) return '';
  const col = r.pick(['#f4f2ec', '#c0262d', '#2f5d8a', '#e8b04a', '#3a3e46']);
  let s = P(`M${n(x - w / 2)} ${n(y - h)}h${n(w)}l${n(-w * 0.1)} ${n(h)}h${n(-w * 0.8)}z`, col) + E(x, y - h, w / 2, Math.max(0.4, w * 0.14), '#3a2418');
  if (w > 3) s += Ln(`M${n(x + w / 2)} ${n(y - h * 0.75)}q${n(w * 0.35)} ${n(h * 0.25)} 0 ${n(h * 0.45)}`, col, Math.max(0.5, w * 0.12));
  if (steam && w > 2) hook(c, { t: 'steam', x, y: y - h, s: w });
  return s;
}
/** Papierstapel bzw. lose Blätter auf einer Tischplatte (Y) */
export function papers(c, X, Y, Z, r) {
  let s = '';
  for (let i = 0; i < r.int(1, 3); i++) {
    const dx = r.range(-0.12, 0.12), dz = r.range(-0.08, 0.08), w = 0.21, d = 0.28, sk = r.range(-0.06, 0.06);
    const q = dq([c.p(X + dx - w / 2 + sk, Y + 0.002 * i, Z + dz + d / 2), c.p(X + dx + w / 2 + sk, Y + 0.002 * i, Z + dz + d / 2), c.p(X + dx + w / 2 - sk, Y + 0.002 * i, Z + dz - d / 2), c.p(X + dx - w / 2 - sk, Y + 0.002 * i, Z + dz - d / 2)]);
    s += P(q, i % 2 ? '#f4f2ec' : '#e8e6de');
  }
  return s;
}
/** Tastatur auf der Tischplatte */
export function keyboard(c, X, Y, Z) {
  const q = dq([c.p(X - 0.22, Y + 0.01, Z + 0.08), c.p(X + 0.22, Y + 0.01, Z + 0.08), c.p(X + 0.22, Y + 0.01, Z - 0.08), c.p(X - 0.22, Y + 0.01, Z - 0.08)]);
  return P(q, '#2a2d34') + Ln(q, '#4a4e58', 0.4);
}
/** Schreibtischlampe (Fuß auf der Platte Y) mit warmem Lichtkegel */
export function deskLamp(c, X, Y, Z, dir = 1) {
  const b = c.p(X, Y, Z), m = c.p(X + dir * 0.08, Y + 0.32, Z), t = c.p(X + dir * 0.26, Y + 0.4, Z), w = Math.max(0.6, c.sx(0.018, Z));
  let s = E(b[0], b[1], c.sx(0.08, Z), c.sx(0.02, Z), '#2a2d34') + Ln(`M${n(b[0])} ${n(b[1])}L${n(m[0])} ${n(m[1])}L${n(t[0])} ${n(t[1])}`, '#2a2d34', w);
  const sh = c.sx(0.09, Z);
  s += P(`M${n(t[0] - sh * 0.4)} ${n(t[1] - sh * 0.3)}l${n(sh)} ${n(sh * 0.2)}l${n(-sh * 0.2)} ${n(sh * 0.8)}z`, '#2a2d34');
  const g = c.p(X + dir * 0.32, Y, Z);
  s += E(g[0], g[1], c.sx(0.32, Z), c.sx(0.07, Z), '#ffd890', O(0.22));
  return s;
}

// ------------------------------------------------------------------------------------------- Wandschmuck (Seitenwand)
/** Viereck auf der Seitenwand X zwischen z0…z1, y0…y1 */
export const sideQ = (c, X, z0, z1, y0, y1) => dq([c.p(X, y0, z0), c.p(X, y0, z1), c.p(X, y1, z1), c.p(X, y1, z0)]);
/** abstraktes Bild an der Seitenwand */
export function sidePicture(c, X, z0, z1, y0, y1, r) {
  const fr = sideQ(c, X, z0 - 0.06, z1 + 0.06, y0 - 0.06, y1 + 0.06);
  let s = P(fr, r.pick(['#2a2420', '#c8a868', '#e8e4dc', '#1a1a1a']));
  const cols = r.pick([['#d8573a', '#f2c14e', '#2f5d8a', '#efe8da'], ['#3a6a8a', '#9ac0d0', '#e8dcc0', '#2a3a4a'], ['#5a7a4a', '#c8b070', '#e8e0d0', '#8a4a3a']]);
  s += P(sideQ(c, X, z0, z1, y0, y1), cols[3]);
  // drei Farbfelder
  const zm = z0 + (z1 - z0) * r.range(0.3, 0.6), ym = y0 + (y1 - y0) * r.range(0.35, 0.65);
  s += P(sideQ(c, X, z0, zm, y0, ym), cols[0]) + P(sideQ(c, X, zm, z1, ym, y1), cols[1]) + P(sideQ(c, X, z0 + (z1 - z0) * 0.15, zm, ym, y1 - (y1 - y0) * 0.15), cols[2], O(0.85));
  return s;
}
/** Tür in der Seitenwand mit grünem Notausgangsschild darüber */
export function sideDoor(c, X, z0, z1, r) {
  let s = P(sideQ(c, X, z0 - 0.08, z1 + 0.08, 0, 2.18), '#5a5e66') + P(sideQ(c, X, z0, z1, 0, 2.1), r.pick(['#8a6a4a', '#6a7480', '#a8a49c']));
  const hz = z0 + (z1 - z0) * 0.85, h = c.p(X, 1.05, hz);
  s += C(h[0], h[1], Math.max(0.8, c.sx(0.04, hz)), '#d8d4cc');
  // Notausgang: grünes Feld mit Pfeil (Piktogramm ohne Schrift)
  const q = sideQ(c, X, z0 + 0.1, z1 - 0.1, 2.3, 2.55);
  s += P(q, '#1f9a5e');
  const a = c.p(X, 2.425, (z0 + z1) / 2), wz = c.sx(0.07, (z0 + z1) / 2);
  s += Ln(`M${n(a[0] - wz)} ${n(a[1])}h${n(wz * 2)}m${n(-wz * 0.7)} ${n(-wz * 0.6)}l${n(wz * 0.7)} ${n(wz * 0.6)}l${n(-wz * 0.7)} ${n(wz * 0.6)}`, '#ffffff', Math.max(0.5, wz * 0.35));
  return s;
}
/** Wandregal an der Seitenwand mit Flaschen bzw. Ordnern (z0…z1, zwei Böden) */
export function sideShelf(c, X, z0, z1, r, kind = 'flaschen') {
  let s = '';
  const sd = Math.sign(X), Xi = X - sd * 0.3;
  for (const y of [1.5, 2.05]) {
    s += P(dq([c.p(X, y, z0), c.p(X, y, z1), c.p(Xi, y, z1), c.p(Xi, y, z0)]), '#c8ccd0') + P(dq([c.p(Xi, y - 0.03, z0), c.p(Xi, y - 0.03, z1), c.p(Xi, y, z1), c.p(Xi, y, z0)]), '#8a9098');
    for (let z = z0 + 0.08; z < z1 - 0.08; z += r.range(0.09, 0.16)) {
      const Xb = X - sd * r.range(0.08, 0.2), h = kind === 'flaschen' ? r.range(0.12, 0.26) : 0.3, b = c.p(Xb, y, z), t = c.p(Xb, y + h, z), w = Math.max(1, c.sx(kind === 'flaschen' ? 0.05 : 0.06, z));
      s += R(b[0] - w / 2, t[1], w, b[1] - t[1], kind === 'flaschen' ? r.pick(['#a87a3a', '#7fd4ff', '#e8ecf0', '#3a7a4a', '#c8a050']) : r.pick(['#2f5d8a', '#8c2f2f', '#4a6a3a', '#c8a050', '#3a3e46']), kind === 'flaschen' ? O(0.85) : '');
    }
  }
  return s;
}
/** Feuerlöscher an der Seitenwand */
export function extinguisher(c, X, Z) {
  const a = c.p(X, 1.05, Z), b = c.p(X, 0.45, Z), w = c.sx(0.16, Z);
  return R(a[0] - w / 2, a[1], w, b[1] - a[1], '#c0262d') + R(a[0] - w / 2, a[1], w, (b[1] - a[1]) * 0.12, '#2a2d34') + R(a[0] - w * 0.15, a[1] - w * 0.4, w * 0.3, w * 0.4, '#2a2d34');
}

// ------------------------------------------------------------------------------------------- Licht und Alarm
/** Lichtinsel auf dem Boden unter einer Leuchte (X, Z) */
export function lightPool(c, X, Z, rad, col, a, Y = 0) {
  const [x, y] = c.p(X, Y, Z), rx = c.sx(rad, Z), ry = Math.max(2, (c.p(X, Y, Z - rad)[1] - c.p(X, Y, Z + rad)[1]) / 2);
  return E(x, y, rx, ry, c.rgu([[0, col, a], [0.6, col, a * 0.35], [1, col, 0]], x, y, rx, ry / rx));
}
/** rote Rundumleuchte an der Wand (Alarm) mit Merkpunkt zum Blinken */
export function beacon(c, X, Y, Z) {
  const [x, y] = c.p(X, Y, Z), rr = Math.max(2, c.sx(0.12, Z));
  hook(c, { t: 'beacon', x, y, r: rr * 7 });
  return R(x - rr, y, rr * 2, rr * 0.5, '#2a2d34') + P(`M${n(x - rr * 0.8)} ${n(y)}a${n(rr * 0.8)} ${n(rr)} 0 0 1 ${n(rr * 1.6)} 0z`, '#ff4a3a') + C(x, y - rr * 0.4, rr * 4, c.rg([[0, '#ff3b30', 0.45], [1, '#ff3b30', 0]]));
}
/** Status-LEDs in einer Reihe (Geräte, Kameras) mit Merkpunkten */
export function leds(c, x, y, k, gap, rad, cols) {
  let s = '';
  for (let i = 0; i < k; i++) { const col = cols[i % cols.length]; s += C(x + i * gap, y, rad, col); if (i < 3) hook(c, { t: 'led', x: x + i * gap, y, r: rad * 2.5, col }); }
  return s;
}
export { R, C, E, P, Ln, G, O, n, dq, mix, lighten, darken, clamp, glow, rq, rqd, textAt };
