// Wetterebene der Karte von Wiborien: ziehende Wolkenfelder, Regen- und Schneegebiete, Gewitterzellen mit Blitz, Nebel in
// Tälern und an der Küste, Hitzeflimmern und Wind als feine Strömungslinien. Grundlage ist das Spielwetter je Region
// (geo.js → weather[region].art, aus offtext/kontext.js), Lage und Zufall hängen nur von Datum und Region ab.
// Reine Textfunktion ohne DOM: mapWxHtml(data, o) liefert eine HTML-Ebene in Kartenkoordinaten (1000 × 760 px), die
// mapzoom.js über das SVG legt und beim Zoomen mitführt. Animiert werden nur transform und opacity (CSS mwx-* in
// style.css), ohne Filter: weiche Ränder entstehen aus radialen Verläufen und Masken.
import { VIEW, REGION_POLY, LABEL_AT, COAST_D, RIVER_D } from './geopaths.js';
import { REGION_IDS } from './geodata.js';
import { rng } from './rng.js';

/** Wetterart → Wolken (Anzahl, Deckkraft, Größe, Farbe), Niederschlag, Gewitter, Nebel, Hitze, Wind */
const WXC = {
  sonnig: { n: 0 }, heiter: { n: 1, a: 0.55, s: [60, 90] }, mild: { n: 1, a: 0.5, s: [60, 90] },
  heiss: { n: 0, heat: true }, schwuel: { n: 1, a: 0.5, s: [70, 100], heat: true },
  wolkig: { n: 3, a: 0.6, s: [80, 130] }, grau: { n: 4, a: 0.62, s: [110, 160], col: '#a7b1bb' },
  neblig: { n: 1, a: 0.35, s: [90, 130], fog: true },
  regnerisch: { n: 3, a: 0.66, s: [100, 150], col: '#8f9aa6', rain: 2 },
  gewittrig: { n: 2, a: 0.62, s: [90, 130], col: '#8f9aa6', rain: 1, storm: true },
  stuermisch: { n: 3, a: 0.68, s: [100, 150], col: '#6c7782', rain: 1, fast: true, wind: 6 },
  windig: { n: 2, a: 0.5, s: [60, 90], fast: true, wind: 4 },
  frostig: { n: 1, a: 0.4, s: [70, 100], col: '#e8f1fa' },
  verschneit: { n: 3, a: 0.66, s: [100, 150], col: '#b9c4cf', snow: 2 },
};
export const MAP_WX_ARTS = Object.keys(WXC);

const inPoly = ([x, y], poly) => {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
};
const bboxOf = (poly) => poly.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
/** zufälliger Punkt in einer Region */
function pointIn(k, r) {
  const poly = REGION_POLY[k], b = bboxOf(poly);
  for (let i = 0; i < 40; i++) { const p = [r.range(b[0], b[2]), r.range(b[1], b[3])]; if (inPoly(p, poly)) return p; }
  return LABEL_AT[k];
}
/** Stützpunkte eines Linienpfads (nur M/L wie in geopaths.js) */
const ptsOf = (d) => [...String(d).matchAll(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]);
let SHORE = null;
/** Küsten- und Flusspunkte je Region (für Nebel in Tälern und an der Küste), einmal berechnet */
function shoreOf(k) {
  if (!SHORE) {
    SHORE = {};
    const all = [...ptsOf(COAST_D).filter((_, i) => i % 6 === 0).map((p) => [...p, 'k']), ...ptsOf(RIVER_D).filter((_, i) => i % 3 === 0).map((p) => [...p, 'f'])];
    for (const id of REGION_IDS) SHORE[id] = all.filter((p) => inPoly(p, REGION_POLY[id]) || REGION_POLY[id].some(([x, y]) => Math.hypot(x - p[0], y - p[1]) < 6));
  }
  return SHORE[k] ?? [];
}
const px = (v) => `${Math.round(v * 10) / 10}px`;
const hexA = (col, a) => `${col}${Math.max(0, Math.min(255, Math.round(a * 255))).toString(16).padStart(2, '0')}`;
const blob = (col, a, at, size) => `radial-gradient(closest-side,${hexA(col, a)},${hexA(col, 0)}) ${at}/${size} no-repeat`;
const cloudBg = (col, a, r) => [blob(col, a, `${r.int(0, 15)}% ${r.int(40, 70)}%`, `${r.int(55, 70)}% ${r.int(70, 90)}%`),
  blob(col, a * 0.95, `${r.int(35, 60)}% ${r.int(0, 25)}%`, `${r.int(50, 65)}% ${r.int(80, 100)}%`),
  blob(col, a * 0.85, `${r.int(85, 100)}% ${r.int(45, 80)}%`, `${r.int(45, 60)}% ${r.int(60, 85)}%`)].join(',');

/** Windrichtung des Tages (Grad, 0 = nach Osten, 90 = nach Süden): meist Westwind, manchmal Nordwest */
export function windOf(data) {
  const r = rng(`wind|${data?.date ?? ''}`);
  return r.chance(0.22) ? r.range(35, 70) : r.range(-30, 25);
}

/**
 * Wetterebene als HTML (ohne Wetterdaten: ''). o: {id}. Alle Maße in Karteneinheiten (Pixel bei Vergrößerung 1).
 * Elemente mit Klasse x2 entfallen in der dezenten Stufe.
 */
export function mapWxHtml(data, o = {}) {
  const W = data?.weather;
  if (!W || !REGION_IDS.some((k) => W[k]?.art)) return '';
  const ang = windOf(data);
  const out = [];
  const del = (r, d) => `animation-delay:${-(r() * d).toFixed(1)}s`;
  for (const k of REGION_IDS) {
    const w = W[k], cfg = WXC[w?.art];
    if (!cfg) continue;
    const r = rng(`mapwx|${data.date ?? ''}|${k}|${w.art}`);
    // Wolkenfelder ziehen mit dem Wind; Regen und Schnee hängen unter ihren Wolken
    for (let i = 0; i < cfg.n; i++) {
      const [x, y] = pointIn(k, r), sw = r.range(cfg.s[0], cfg.s[1]), sh = sw * r.range(0.55, 0.75);
      const dur = cfg.fast ? r.range(16, 26) : r.range(38, 64);
      const pre = i < (cfg.rain ?? cfg.snow ?? 0);
      let inner = '';
      if (pre && cfg.rain) inner += `<i class="mwx-pa"><i class="mwx-rs"${cfg.fast ? ' style="animation-duration:.5s"' : ''}></i></i>`;
      if (pre && cfg.snow) inner += `<i class="mwx-pa"><i class="mwx-ss" style="${del(r, 6)}"></i></i>`;
      inner += `<i class="mwx-cb" style="background:${cloudBg(cfg.col ?? '#ffffff', cfg.a, r)}"></i>`;
      // Rahmen in Windrichtung gedreht, darin zieht die Wolke um gut ihre Breite (feste Keyframes: auf der GPU)
      out.push(`<i class="mwx-c${i >= 2 ? ' x2' : ''}" style="left:${px(x - sw / 2)};top:${px(y - sh / 2)};width:${px(sw)};height:${px(sh)};transform:rotate(${ang.toFixed(0)}deg)"><i class="mwx-m" style="animation-duration:${dur.toFixed(1)}s;${del(r, dur)}">${inner}</i></i>`);
    }
    // Gewitterzelle: dunkler Kern, Regen, Blitz mit Lichtschein
    if (cfg.storm || w.art === 'stuermisch') {
      const [x, y] = pointIn(k, r), s = r.range(80, 110), dur = r.range(4.5, 7.5).toFixed(1), d = del(r, Number(dur));
      let bolt = `M${(s * 0.5).toFixed(1)} ${(s * 0.32).toFixed(1)}`, bx = s * 0.5;
      for (let i = 1; i <= 4; i++) { bx += r.range(-s * 0.08, s * 0.08); bolt += `L${bx.toFixed(1)} ${(s * (0.32 + i * 0.12)).toFixed(1)}`; }
      out.push(`<i class="mwx-cell" style="left:${px(x - s / 2)};top:${px(y - s / 2)};width:${px(s)};height:${px(s)}">`
        + '<i class="mwx-pa"><i class="mwx-rs" style="animation-duration:.45s"></i></i>'
        + `<i class="mwx-cb" style="background:${blob('#4f5966', 0.78, '50% 30%', '100% 75%')},${blob('#6c7782', 0.6, '0 60%', '60% 60%')},${blob('#6c7782', 0.6, '100% 55%', '60% 60%')}"></i>`
        + `<i class="mwx-fl" style="animation-duration:${dur}s;${d}"></i>`
        + `<i class="mwx-bo" style="animation-duration:${dur}s;${d}"><svg viewBox="0 0 ${s.toFixed(0)} ${s.toFixed(0)}"><path d="${bolt}" fill="none" stroke="#ffe88a" stroke-width="3.2" stroke-linejoin="bevel"/><path d="${bolt}" fill="none" stroke="#fffbe8" stroke-width="1.2"/></svg></i></i>`);
    }
    // Nebel in Tälern (Fluss) und an der Küste, sonst zwischen den Bergen
    if (cfg.fog) {
      const sh = shoreOf(k), n = 4;
      for (let i = 0; i < n; i++) {
        const p = sh.length ? sh[r.int(0, sh.length - 1)] : pointIn(k, r), fw = r.range(80, 120), fh = fw * r.range(0.26, 0.36), dur = r.range(9, 15);
        out.push(`<i class="mwx-fg${i >= 2 ? ' x2' : ''}" style="left:${px(p[0] - fw / 2)};top:${px(p[1] - fh / 2)};width:${px(fw)};height:${px(fh)};background:${blob('#f4f6f8', 0.85, '50% 50%', '100% 100%')};animation-duration:${dur.toFixed(1)}s;${del(r, dur)}"></i>`);
      }
    }
    // Hitze: warmer Schimmer über der Region
    if (cfg.heat) {
      const [x, y] = LABEL_AT[k], s = 150;
      out.push(`<i class="mwx-ht" style="left:${px(x - s / 2)};top:${px(y - s / 2 - 20)};width:${px(s)};height:${px(s * 0.7)};${del(r, 3)}"></i>`);
    }
    // Wind: feine Strömungslinien, dichter bei Wind und Sturm
    const nw = cfg.wind ?? 1;
    for (let i = 0; i < nw; i++) {
      const [x, y] = pointIn(k, r), len = r.range(46, 78), dur = (cfg.wind ? (w.art === 'stuermisch' ? r.range(1.8, 2.6) : r.range(2.6, 3.6)) : r.range(4.2, 6)).toFixed(1);
      out.push(`<i class="mwx-wd${i >= 2 ? ' x2' : ''}" style="left:${px(x - len / 2)};top:${px(y)};width:${px(len)};transform:rotate(${ang.toFixed(0)}deg)"><i class="mwx-ws${cfg.wind ? ' st' : ''}" style="animation-duration:${dur}s;${del(r, Number(dur))}"></i></i>`);
    }
  }
  if (!out.length) return '';
  return `<div class="map-wxl" aria-hidden="true" data-map-wx="${String(o.id ?? '').replace(/[^\w-]/g, '')}" style="width:${VIEW[0]}px;height:${VIEW[1]}px">${out.join('')}</div>`;
}
