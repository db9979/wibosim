// Vier Zusatzseiten des E-Ink-Infomonitors (eink/pages.js zeichnet Rahmen und Fußzeile, landpages.js das Querformat):
//   karte    Karte von Wiborien in Graustufen: die sechs Regionen (Grundkarte aus public/js/art/geopaths.js, Namen aus
//            geodata.js), Firmensitze der Werte im Depot (gefüllter Punkt) und auf der Merkliste (Ring), die eigene Firma als
//            Raute mit Kürzel, das Wetter des Tages je Region (geo.js geoView) und darunter je Region Wetter und Kürzel.
//            Lage der Sitze wie auf der Karte im Spiel (map.js placeFirms); bringt die Firma eigene Koordinaten mit (x, y),
//            gelten diese, ohne Region der Beschriftungspunkt der Hauptstadtregion.
//   saison   Saisonkurve: Depotwert seit Saisonstart gegen den WIBO-10 (auf das Startkapital umgerechnet) und gegen die
//            Spieler direkt über und unter dir in der Saisonwertung; Linien nur nach Strichart unterschieden (durchgezogen,
//            gestrichelt, gepunktet, Strich-Punkt), am Ende beschriftet. Dazu Platz, bester Wert und größter Rückgang.
//   freunde  Clan & Freunde: die neuesten Beiträge der Clan-Pinnwand und die letzten Direktnachrichten – nur die eigenen
//            Unterhaltungen des Gerätebesitzers, nur lesen (nichts gilt dadurch als gelesen), kurze Auszüge mit Absender und
//            Zeit. Blockierte, gesperrte und stummgeschaltete Spieler, archivierte und gelöschte Unterhaltungen fehlen.
//            Unterseiten: die Pinnwand ausführlicher, dann je Unterhaltung die letzten Nachrichten.
//   begriff  Begriff des Tages: jeden Tag ein Begriff aus dem Glossar (public/js/helptext.js TERMS) mit kurzer Erklärung und –
//            wenn möglich – einem Beispiel aus dem eigenen Depot („Dein KGV bei …“), sonst dem Beispiel des Glossars. Fest je
//            Tag und Spieler (reihum durch die Liste, kein Zufall). Unterseiten: ausführliche Erklärung, verwandte Begriffe.
//
// Grundsätze wie in pages.js: nur Spieldaten aus Wiborien, nur lesen. Das Modell enthält alles, was auf dem Bild steht
// (Hash = ETag), Werte gerundet. Jede Seite zeichnet in einen Kasten {x0, x1, top, bottom} – so dient dieselbe Zeichnung
// dem Hochformat (528 × 792) und dem Querformat (792 × 528, landpages.js).
// Wichtig: Dieses Modul wird aus pages.js geladen und importiert pages.js – Werte von dort nur in Funktionen benutzen.
import { tzParts } from '../calendar.js';
import { fit, wrap, textWidth } from './fontmetrics.js';
import { effSize, minFont } from './textstyle.js';
import { K, D, L, WH, PX, RX, num, pct, eur, wd, hm, T, R, Ln, lh } from './pages.js';
import { viewPrefs } from './livepages.js';
import { subsOn } from './subpages.js';
import { shadeDefs, areaFill } from './shade.js';
import { geoView } from '../geo.js';
import { REGIONS as GEO_REGIONS, REGION_IDS, hashStr } from '../../public/js/art/geodata.js';
import { REGION_POLY, REGION_D, OUTLINE_D, SEA_D, LAKE_D, RIVER_D, NEIGHBOR_D, ISLANDS_D, LABEL_AT } from '../../public/js/art/geopaths.js';
import { placeFirms } from '../../public/js/art/map.js';
import { TERMS } from '../../public/js/helptext.js';
import { epsTTM } from '../fundamentals.js';
import { INDEX_SYMBOLS } from '../world.js';

export const ZUSATZ_IDS = Object.freeze(['karte', 'saison', 'freunde', 'begriff']);
const safe = (f, d = null) => { try { return f() ?? d; } catch { return d; } };
const plain = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const DAY = 86_400_000;
/** Inhalt im Hochformat: ab y = 56 (pages.js placeBody), Unterkante je Seite */
const portrait = (B) => ({ x0: PX, x1: RX, top: 56, bottom: Math.min(B, 724) });
/** Abschnittskopf in Versalien (13 px angelegt, also Mindestschrift), optional rechts ein Zusatz */
function kicker(o, b, y, text, right = '') {
  const rw = right ? Math.min(textWidth(right, 13, { weight: 600 }), (b.x1 - b.x0) / 2) : 0;
  o.push(T(b.x0, y, fit(text.toUpperCase(), 13, b.x1 - b.x0 - rw - (right ? 14 : 0), { weight: 700, spacing: 0.6 }), { size: 13, w: 700, ls: 0.6 }));
  if (right) o.push(T(b.x1, y, fit(right, 13, rw, { weight: 600 }), { size: 13, w: 600, a: 'end' }));
}
/** „Mo 14.12.“ bzw. im Turbo „Tag 12“ */
function dayLabel(g, now) {
  if (g.clock?.turbo) return `Tag ${g.day ?? 0}`;
  const q = tzParts(now, g.cfg.timezone);
  return `${wd(now, g.cfg.timezone)} ${q.d}.${q.m}.`;
}
/** Kalendertag als Zahl (Zeitzone der Börse); im Turbo der Spieltag */
function dayNum(g, now) {
  if (g.clock?.turbo) return g.day ?? 0;
  const q = tzParts(now, g.cfg.timezone);
  return Math.floor(Date.UTC(q.y, q.m - 1, q.d) / DAY);
}
/** Zeit einer Nachricht: heute „14:05“, in der letzten Woche „Mo 14:05“, sonst „3.12.“ */
function msgWhen(ts, now, tz) {
  const a = tzParts(ts, tz), b = tzParts(now, tz);
  const da = Date.UTC(a.y, a.m - 1, a.d), db = Date.UTC(b.y, b.m - 1, b.d);
  if (da === db) return hm(ts, tz);
  if (db - da < 6 * DAY && db >= da) return `${wd(ts, tz)} ${hm(ts, tz)}`;
  return `${a.d}.${a.m}.`;
}

// ================================================================ Wettersymbole (schwarz-weiß, Mittelpunkt x,y, Größe s ≈ 1)
const WX_KIND = {
  sonnig: 'sonne', heiter: 'heiter', mild: 'heiter', wolkig: 'wolke', grau: 'grau', neblig: 'nebel', regnerisch: 'regen',
  stuermisch: 'wind', windig: 'wind', gewittrig: 'gewitter', schwuel: 'sonne', heiss: 'heiss', frostig: 'frost', verschneit: 'schnee',
};
const WX_WORD = { schwuel: 'schwül', heiss: 'heiß', stuermisch: 'stürmisch', gewittrig: 'gewittrig' };
const wxWord = (art) => WX_WORD[art] ?? String(art ?? '');
/** Temperatur „−2°“ (echtes Minuszeichen) */
const deg = (t) => (Number.isFinite(t) ? `${t < 0 ? '−' : ''}${Math.abs(t)}°` : '');
function sunSvg(x, y, s, filled = false) {
  const r = 6 * s;
  const rays = [0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
    const c = Math.cos((a * Math.PI) / 180), d = Math.sin((a * Math.PI) / 180);
    return `M${(x + c * (r + 3 * s)).toFixed(1)} ${(y + d * (r + 3 * s)).toFixed(1)}L${(x + c * (r + 7 * s)).toFixed(1)} ${(y + d * (r + 7 * s)).toFixed(1)}`;
  }).join('');
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${filled ? K : WH}" stroke="${K}" stroke-width="${2.4 * s}"/><path d="${rays}" stroke="${K}" stroke-width="${2.4 * s}" stroke-linecap="round"/>`;
}
function cloudSvg(x, y, s, fill = WH) {
  const p = (dx, dy) => `${(x + dx * s).toFixed(1)} ${(y + dy * s).toFixed(1)}`;
  return `<path d="M${p(-12, 6)}A5.5 5.5 0 0 1 ${p(-9, -4)}A7.5 7.5 0 0 1 ${p(5, -6)}A5.5 5.5 0 0 1 ${p(12, 6)}Z" fill="${fill}" stroke="${K}" stroke-width="${2.4 * s}" stroke-linejoin="round"/>`;
}
/** Wettersymbol einer Wetterart (offtext/kontext.js WETTER) */
export function wxGlyph(art, x, y, s = 1) {
  const k = WX_KIND[art] ?? 'wolke';
  const ln = (d) => `<path d="${d}" fill="none" stroke="${K}" stroke-width="${2.4 * s}" stroke-linecap="round"/>`;
  const at = (dx, dy) => `${(x + dx * s).toFixed(1)} ${(y + dy * s).toFixed(1)}`;
  if (k === 'sonne') return sunSvg(x, y, s);
  if (k === 'heiss') return sunSvg(x, y, s, true);
  if (k === 'heiter') return `${sunSvg(x - 4 * s, y - 4 * s, s * 0.8)}${cloudSvg(x + 3 * s, y + 4 * s, s * 0.8)}`;
  if (k === 'grau') return cloudSvg(x, y, s, D);
  if (k === 'regen') return `${cloudSvg(x, y - 3 * s, s)}${ln(`M${at(-6, 7)}L${at(-8, 12)}M${at(0, 7)}L${at(-2, 12)}M${at(6, 7)}L${at(4, 12)}`)}`;
  if (k === 'schnee') return `${cloudSvg(x, y - 3 * s, s)}${[-6, 0, 6].map((d, i) => `<circle cx="${(x + d * s).toFixed(1)}" cy="${(y + (9 + (i % 2) * 3) * s).toFixed(1)}" r="${1.9 * s}" fill="${K}"/>`).join('')}`;
  if (k === 'gewitter') return `${cloudSvg(x, y - 3 * s, s)}<path d="M${at(1, 4)}L${at(-4, 11)}L${at(0, 11)}L${at(-2, 16)}L${at(5, 8)}L${at(1, 8)}Z" fill="${K}"/>`;
  if (k === 'nebel') return ln(`M${at(-12, -6)}H${(x + 12 * s).toFixed(1)}M${at(-9, 0)}H${(x + 12 * s).toFixed(1)}M${at(-12, 6)}H${(x + 9 * s).toFixed(1)}`);
  if (k === 'wind') return ln(`M${at(-12, -3)}H${(x + 4 * s).toFixed(1)}A4 4 0 1 0 ${at(0, -7)}M${at(-12, 4)}H${(x + 7 * s).toFixed(1)}A4 4 0 1 1 ${at(3, 8)}`);
  if (k === 'frost') return ln([0, 60, 120].map((a) => { const c = Math.cos((a * Math.PI) / 180) * 9 * s, d = Math.sin((a * Math.PI) / 180) * 9 * s; return `M${(x - c).toFixed(1)} ${(y - d).toFixed(1)}L${(x + c).toFixed(1)} ${(y + d).toFixed(1)}`; }).join(''));
  return cloudSvg(x, y, s);
}

// ================================================================ Karte von Wiborien
/** Umriss der Regionen in Kartenkoordinaten (geopaths.js, viewBox 1000 × 760) */
const MAP_BOX = (() => {
  let a = [Infinity, Infinity, -Infinity, -Infinity];
  for (const poly of Object.values(REGION_POLY)) for (const [x, y] of poly) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)];
  const pad = 8;
  return Number.isFinite(a[0]) ? { x: a[0] - pad, y: a[1] - pad, w: a[2] - a[0] + 2 * pad, h: a[3] - a[1] + 2 * pad } : { x: 0, y: 0, w: 1000, h: 760 };
})();
const KIND_RANK = { own: 0, depot: 1, watch: 2 };
/** Liegt der Punkt im Vieleck? (Strahlverfahren; ohne Vieleck: ja) */
function inPoly(poly, px, py) {
  if (!poly?.length) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export const MAP_LABELS = 7;
/** Versuche für die Lage eines Regionsschilds (Versatz in Bildpunkten, der erste passende mit wenig Verdeckung gewinnt) */
const LABEL_TRIES = [[0, 0], [0, -26], [0, 26], [-36, 0], [36, 0], [-36, -22], [36, -22], [-36, 22], [36, 22], [0, -48], [0, 48], [-64, 0], [64, 0], [-60, -40], [60, -40], [-60, 40], [60, 40]];

function karteModel(g, p, now, ctx) {
  const geo = safe(() => geoView(g), null);
  if (!geo) return { off: true };
  const held = new Map();
  for (const [sym, x] of Object.entries(p.positions ?? {})) if (x && x.qty) held.set(sym, Math.abs(x.qty * (g.stocks?.get(sym)?.last ?? 0)));
  const watch = new Set((p.watch ?? []).filter((s) => typeof s === 'string'));
  const ownSym = safe(() => g.firm?.firmOf?.(p.id)?.symbol, null);
  const kindOf = (sym) => (sym === ownSym ? 'own' : held.has(sym) ? 'depot' : watch.has(sym) ? 'watch' : null);
  // Lage wie auf der Karte im Spiel: alle Firmen auf die Plätze ihrer Region verteilen, dann die eigenen herausnehmen
  const placed = new Map(safe(() => placeFirms(geo.firms), []).map((f) => [f.sym, f]));
  const marks = [];
  for (const f of geo.firms) {
    const kind = kindOf(f.sym);
    if (!kind) continue;
    const region = Object.hasOwn(GEO_REGIONS, f.region) ? f.region : null;
    const pl = placed.get(f.sym);
    const at = Number.isFinite(f.x) && Number.isFinite(f.y) ? [f.x, f.y] : pl && region ? [pl.x, pl.y] : LABEL_AT[region ?? 'wiborg'] ?? LABEL_AT.wiborg ?? [500, 400];
    marks.push({ sym: f.sym, kind, region: region ?? 'wiborg', x: Math.round(at[0]), y: Math.round(at[1]), v: kind === 'depot' ? Math.round(held.get(f.sym) ?? 0) : 0 });
  }
  // Reihenfolge: eigene Firma, Depot nach Wert, Merkliste nach Kürzel (die ersten bekommen Beschriftungen)
  marks.sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind] || b.v - a.v || a.sym.localeCompare(b.sym));
  const regions = REGION_IDS.map((k) => {
    const w = geo.weather?.[k] ?? null;
    return {
      id: k, name: String(GEO_REGIONS[k]?.short ?? k).slice(0, 30),
      wx: w ? { art: String(w.art ?? ''), temp: Number.isFinite(w.temp) ? Math.round(w.temp) : null } : null,
      syms: marks.filter((m) => m.region === k).map((m) => ({ sym: m.sym, kind: m.kind })),
    };
  });
  const own = marks.find((m) => m.kind === 'own') ?? null;
  return {
    date: dayLabel(g, now), season: geo.season ?? null,
    marks: marks.map(({ v, ...m }) => m),
    regions, own: own ? { sym: own.sym, region: GEO_REGIONS[own.region]?.short ?? own.region } : null,
    nDepot: marks.filter((m) => m.kind === 'depot').length, nWatch: marks.filter((m) => m.kind === 'watch').length,
    shade: viewPrefs(p).fill ? (ctx.gray ? 'gray' : 'raster') : null,
  };
}

/** Kartenbild in den Kasten x, y, w (Höhe nach Seitenverhältnis); liefert {svg, h} */
function mapSvg(d, x, y, w) {
  const s = w / MAP_BOX.w, h = Math.round(MAP_BOX.h * s);
  const tr = `translate(${(x - MAP_BOX.x * s).toFixed(2)} ${(y - MAP_BOX.y * s).toFixed(2)}) scale(${s.toFixed(5)})`;
  const sw = (px) => (px / s).toFixed(2);
  const P = (mx, my) => [x + (mx - MAP_BOX.x) * s, y + (my - MAP_BOX.y) * s];
  const o = [];
  const fill = areaFill(d.shade);
  o.push(`<defs><clipPath id="ek-map"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath><clipPath id="ek-sea"><path transform="${tr}" d="${SEA_D}"/></clipPath><clipPath id="ek-lake"><path transform="${tr}" d="${LAKE_D}"/></clipPath></defs>`);
  o.push(shadeDefs(d.shade));
  o.push(`<g clip-path="url(#ek-map)">`);
  // Meer und See: Raster bzw. Hellgrau auf dem festen Seitenraster (shade.js), über die Kartenform beschnitten
  if (fill) o.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" clip-path="url(#ek-sea)"/>`);
  o.push(`<g transform="${tr}" fill="none" stroke-linejoin="round" stroke-linecap="round">`);
  for (const nd of NEIGHBOR_D) o.push(`<path d="${nd}" stroke="${K}" stroke-width="${sw(1.6)}" stroke-dasharray="${sw(6)} ${sw(5)}"/>`);
  o.push(`<path d="${OUTLINE_D}" fill="${WH}"/>`);
  for (const k of REGION_IDS) if (REGION_D[k]) o.push(`<path d="${REGION_D[k]}" stroke="${D}" stroke-width="${sw(1.6)}"/>`);
  for (const isl of ISLANDS_D) o.push(`<path d="${isl}" fill="${WH}" stroke="${K}" stroke-width="${sw(1.6)}"/>`);
  if (RIVER_D) o.push(`<path d="${RIVER_D}" stroke="${K}" stroke-width="${sw(1.8)}"/>`);
  o.push(`<path d="${OUTLINE_D}" stroke="${K}" stroke-width="${sw(2.6)}"/>`);
  o.push('</g>');
  // See wie das Meer hinterlegt, mit Uferlinie
  if (LAKE_D) {
    if (fill) o.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" clip-path="url(#ek-lake)"/>`);
    o.push(`<path transform="${tr}" d="${LAKE_D}" fill="none" stroke="${K}" stroke-width="${sw(1.6)}"/>`);
  }
  const boxes = [];
  const pts = d.marks.map((m) => ({ ...m, at: P(m.x, m.y) }));
  // Regionsnamen am Beschriftungspunkt (weißes Schild, damit Grenzen und Sitze die Schrift nicht kreuzen). Das Wetter steht
  // je Region in der Liste unter bzw. neben der Karte – nicht zweimal auf dem Bild
  const fs = 15, big = minFont() >= 20;
  for (const r0 of d.regions) {
    const r = { ...r0, wx: null };
    const la = LABEL_AT[r.id];
    if (!la) continue;
    const [lx, ly] = P(la[0], la[1]).map((v) => Math.round(v));
    const name = r.name;
    const tw = textWidth(name, fs, { weight: 700 });
    const temp = r.wx ? deg(r.wx.temp) : '';
    const ttw = temp ? textWidth(temp, 17, { weight: 700 }) : 0;
    const gw = r.wx ? 30 + ttw : 0;
    const bw = Math.max(tw, gw) + 10, bh = (big ? effSize(fs) + 6 : 20) + (r.wx ? 26 : 0);
    // Lage des Schilds: nahe am Beschriftungspunkt, möglichst ohne Firmensitze und andere Schilder zu verdecken
    let bx = 0, by = 0, bestScore = Infinity;
    for (const [dx, dy] of LABEL_TRIES) {
      const cx = Math.round(Math.max(x + 2, Math.min(x + w - bw - 2, lx - bw / 2 + dx))), cy = Math.round(Math.max(y + 2, Math.min(y + h - bh - 2, ly - bh / 2 + dy)));
      const hits = pts.filter((q) => q.at[0] > cx - 10 && q.at[0] < cx + bw + 10 && q.at[1] > cy - 10 && q.at[1] < cy + bh + 10).length;
      const over = boxes.some((q) => cx < q.x1 + 4 && cx + bw > q.x0 - 4 && cy < q.y1 + 4 && cy + bh > q.y0 - 4);
      const inside = inPoly(REGION_POLY[r.id], MAP_BOX.x + (cx + bw / 2 - x) / s, MAP_BOX.y + (cy + bh / 2 - y) / s);
      const score = hits * 10 + (over ? 100 : 0) + (inside ? 0 : 25) + Math.hypot(dx, dy) / 20;
      if (score < bestScore) { bestScore = score; bx = cx; by = cy; }
    }
    o.push(R(bx, by, bw, bh, { fill: WH, stroke: K, sw: 1.2, r: 4 }));
    o.push(T(bx + bw / 2, by + (big ? effSize(fs) + 1 : 16), name, { size: fs, w: 700, a: 'middle' }));
    if (r.wx) {
      const gy = by + bh - 13, gx = bx + (bw - gw) / 2 + 12;
      o.push(wxGlyph(r.wx.art, gx, gy - 1, 0.75));
      if (temp) o.push(T(gx + 16, gy + 6, temp, { size: 17, w: 700 }));
    }
    boxes.push({ x0: bx, y0: by, x1: bx + bw, y1: by + bh });
  }
  // Firmensitze über den Schildern: Merkliste Ring, Depot Punkt, eigene Firma Raute (die wichtigsten zuletzt, also oben)
  for (const m of [...pts].reverse()) {
    const [cx, cy] = m.at.map((v) => Math.round(v));
    if (m.kind === 'watch') o.push(`<circle cx="${cx}" cy="${cy}" r="5.5" fill="${WH}" stroke="${K}" stroke-width="2.6"/>`);
    else if (m.kind === 'depot') o.push(`<circle cx="${cx}" cy="${cy}" r="6.5" fill="${K}" stroke="${WH}" stroke-width="1.5"/>`);
    else o.push(`<path d="M${cx} ${cy - 11}L${cx + 11} ${cy}L${cx} ${cy + 11}L${cx - 11} ${cy}Z" fill="${K}" stroke="${WH}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="3" fill="${WH}"/>`);
    boxes.push({ x0: cx - 8, y0: cy - 8, x1: cx + 8, y1: cy + 8 });
  }
  // Kürzel neben den wichtigsten Sitzen, wenn Platz ist (eigene Firma schwarz hinterlegt)
  const free = (b) => b.x0 >= x && b.x1 <= x + w && b.y0 >= y && b.y1 <= y + h && !boxes.some((q) => b.x0 < q.x1 && b.x1 > q.x0 && b.y0 < q.y1 && b.y1 > q.y0);
  let shown = 0;
  for (const m of pts) {
    if (shown >= MAP_LABELS) break;
    const [cx, cy] = m.at.map((v) => Math.round(v));
    const tw = textWidth(m.sym, 17, { weight: 700 }) + 8, th = effSize(17) + 4;
    const tries = [[cx + 10, cy - th / 2], [cx - 10 - tw, cy - th / 2], [cx - tw / 2, cy - 12 - th], [cx - tw / 2, cy + 12]];
    for (const [bx0, by0] of tries) {
      const b = { x0: Math.round(bx0), y0: Math.round(by0), x1: Math.round(bx0 + tw), y1: Math.round(by0 + th) };
      if (!free(b)) continue;
      const own = m.kind === 'own';
      o.push(R(b.x0, b.y0, tw, th, own ? { fill: K, r: 3 } : { fill: WH, r: 3 }));
      o.push(T(b.x0 + 4, b.y1 - 5, m.sym, { size: 17, w: 700, c: own ? WH : K }));
      boxes.push(b);
      shown++;
      break;
    }
  }
  o.push('</g>');
  o.push(R(x, y, w, h, { stroke: K, sw: 1.5 }));
  return { svg: o.join(''), h };
}
/** Zeichenerklärung in einer Zeile (bzw. untereinander, wenn cols = 1); liefert die neue Oberkante */
function mapLegend(o, b, y, d, cols = 3) {
  const items = [['depot', `Depot ${d.nDepot}`], ['watch', `Merkliste ${d.nWatch}`], ['own', d.own ? `Firma ${d.own.sym}` : 'eigene Firma']];
  const rowH = Math.max(26, effSize(17) + 8);
  const colW = (b.x1 - b.x0) / cols;
  items.forEach(([k, label], i) => {
    const cx = Math.round(b.x0 + (i % cols) * colW + 9), cy = Math.round(y + Math.floor(i / cols) * rowH + rowH / 2);
    if (k === 'watch') o.push(`<circle cx="${cx}" cy="${cy}" r="5.5" fill="${WH}" stroke="${K}" stroke-width="2.6"/>`);
    else if (k === 'depot') o.push(`<circle cx="${cx}" cy="${cy}" r="6.5" fill="${K}"/>`);
    else o.push(`<path d="M${cx} ${cy - 9}L${cx + 9} ${cy}L${cx} ${cy + 9}L${cx - 9} ${cy}Z" fill="${K}"/><circle cx="${cx}" cy="${cy}" r="2.5" fill="${WH}"/>`);
    o.push(T(cx + 16, cy + 6, fit(label, 17, colW - 30, { weight: 600 }), { size: 17, w: 600 }));
  });
  return y + Math.ceil(items.length / cols) * rowH;
}
/** Kürzel einer Region: Depot und eigene Firma fett, Merkliste normal, passend gekürzt */
function symLine(syms, size, max) {
  if (!syms.length) return { text: '–', w: 400 };
  const all = syms.map((s) => s.sym);
  let n = all.length;
  const txt = (k) => `${all.slice(0, k).join(', ')}${k < all.length ? ` +${all.length - k}` : ''}`;
  while (n > 1 && textWidth(txt(n), size, { weight: 600 }) > max) n--;
  return { text: fit(txt(n), size, max, { weight: 600 }), w: syms.some((s) => s.kind !== 'watch') ? 700 : 600 };
}
function drawKarte(d, b, land = false) {
  const o = [];
  if (d.off) { o.push(T(b.x0, b.top + 50, 'Die Karte ist gerade nicht verfügbar.', { size: 20, w: 600 })); return o.join(''); }
  const big = minFont() >= 20;
  if (land) {
    // links die Karte, rechts Zeichenerklärung und Regionen
    const mw = Math.min(Math.round((b.bottom - b.top - 8) * (MAP_BOX.w / MAP_BOX.h)), Math.round((b.x1 - b.x0) * 0.68));
    const m = mapSvg(d, b.x0, b.top + 4, mw);
    o.push(m.svg);
    const c = { x0: b.x0 + mw + 18, x1: b.x1, top: b.top, bottom: b.bottom };
    let y = mapLegend(o, c, c.top + 2, d, 1) + 6;
    o.push(Ln(c.x0, y, c.x1, y, K, 2));
    const rowH = Math.max(46, effSize(17) * 2 + 10);
    for (const r of d.regions) {
      if (y + rowH > c.bottom) break;
      if (r.wx) o.push(wxGlyph(r.wx.art, c.x0 + 12, y + 18, 0.8));
      const head = `${r.name}${r.wx && r.wx.temp !== null ? ` ${deg(r.wx.temp)}` : ''}`;
      o.push(T(c.x0 + 30, y + 23, fit(head, 18, c.x1 - c.x0 - 30, { weight: 700 }), { size: 18, w: 700 }));
      const sl = symLine(r.syms, 17, c.x1 - c.x0 - 30);
      o.push(T(c.x0 + 30, y + 23 + effSize(17) + 4, sl.text, { size: 17, w: sl.w }));
      y += rowH;
      o.push(Ln(c.x0, y - 2, c.x1, y - 2, L, 1));
    }
    return o.join('');
  }
  const m = mapSvg(d, b.x0, b.top + 6, b.x1 - b.x0);
  o.push(m.svg);
  let y = mapLegend(o, b, b.top + 6 + m.h + 4, d, big ? 2 : 3) + 22;
  kicker(o, b, y, big ? 'Regionen' : 'Wetter und eigene Werte je Region');
  y += 6;
  const rowH = Math.max(effSize(18) + 10, Math.min(38, Math.floor((b.bottom - y - 2) / d.regions.length)));
  // Spalten nach Inhalt: Name, Wetter, Kürzel (rechtsbündig, Rest der Breite)
  const NX = b.x0 + 36;
  const nameW = Math.min(200, Math.max(...d.regions.map((r) => textWidth(r.name, 18, { weight: 700 }))));
  const wxTxt = (r) => (r.wx ? (big ? deg(r.wx.temp) : `${wxWord(r.wx.art)}${r.wx.temp !== null ? ` ${deg(r.wx.temp)}` : ''}`) : '');
  const WX = NX + nameW + 12;
  const SX = Math.min(b.x1 - 90, WX + Math.max(0, ...d.regions.map((r) => textWidth(wxTxt(r), 17))) + 14);
  for (const r of d.regions) {
    if (y + rowH > b.bottom) break;
    o.push(Ln(b.x0, y, b.x1, y, L, 1));
    const base = y + rowH / 2 + 6;
    if (r.wx) o.push(wxGlyph(r.wx.art, b.x0 + 14, y + rowH / 2, 0.8));
    o.push(T(NX, base, fit(r.name, 18, WX - NX - 8, { weight: 700 }), { size: 18, w: 700 }));
    const wt = wxTxt(r);
    if (wt) o.push(T(WX, base, fit(wt, 17, SX - WX - 8), { size: 17 }));
    const sl = symLine(r.syms, 17, b.x1 - SX);
    o.push(T(b.x1, base, sl.text, { size: 17, w: sl.w, a: 'end' }));
    y += rowH;
  }
  o.push(Ln(b.x0, y, b.x1, y, D, 1.5));
  return o.join('');
}

// ================================================================ Saisonkurve
const SERIES_MAX = 60;
/** Zeitreihe gleichmäßig auf höchstens n Punkte ausdünnen (erster und letzter bleiben) */
function thin(arr, n = SERIES_MAX) {
  if (arr.length <= n) return arr;
  const out = [];
  for (let i = 0; i < n; i++) out.push(arr[Math.round((i * (arr.length - 1)) / (n - 1))]);
  return out;
}
/** größter Rückgang vom bisherigen Höchststand in Prozent (negativ oder 0) */
export function maxDrop(vals) {
  let peak = -Infinity, worst = 0;
  for (const v of vals) { if (!(v > 0)) continue; peak = Math.max(peak, v); worst = Math.min(worst, (v / peak - 1) * 100); }
  return worst;
}
/** Verlauf eines Spielers als {d, e}: Saisonverlauf (seasonreview.js seasonTrack), sonst die Schlüsse (eqHist) rechtsbündig auf die Handelstage */
function trackOf(g, pl, days) {
  const n = g.season?.n;
  if (pl?.seasonTrack?.n === n && pl.seasonTrack.pts?.length) return pl.seasonTrack.pts.filter((x) => Number.isFinite(x.e)).map((x) => ({ d: x.d, e: x.e }));
  const h = (pl?.eqHist ?? []).filter(Number.isFinite);
  const k = Math.min(h.length, days.length);
  return h.slice(-k).map((e, i) => ({ d: days[days.length - k + i], e }));
}
function saisonModel(g, p, now) {
  const start = Number(g.cfg.startCash) || 100_000;
  const live = g.market?.phase !== 'closed';
  const rv = g.review?.state ?? null;
  const idxPts = (rv?.n === g.season?.n ? rv.pts ?? [] : []).filter((x) => Number.isFinite(x.v));
  const days = idxPts.map((x) => x.d);
  const idxNow = safe(() => g.index().value, null);
  const eqNow = safe(() => g.equity(p), null);
  safe(() => g.prog.leaderboard());
  const rows = safe(() => g.prog.rows, []) ?? [];
  const rk = safe(() => g.prog.rankOf(p.id), null);
  const ranked = rows.filter((r) => safe(() => g.prog.rankOf(r.id), null)).sort((a, b) => g.prog.rankOf(a.id).rank - g.prog.rankOf(b.id).rank);
  // Linie: Startpunkt (Startkapital am Tag vor dem ersten Punkt), Schlüsse, bei Bedarf der jetzige Stand
  const line = (track, nowVal) => {
    const pts = track.map((x) => ({ d: x.d, v: Math.round(x.e) }));
    const d0 = (pts[0]?.d ?? g.day ?? 0) - 1;
    pts.unshift({ d: Math.min(d0, (rv?.d0 ?? d0)), v: Math.round(start) });
    if (Number.isFinite(nowVal) && (pts.at(-1).d !== g.day || live)) {
      if (pts.at(-1).d === g.day) pts.at(-1).v = Math.round(nowVal); else pts.push({ d: g.day ?? 0, v: Math.round(nowVal) });
    }
    return pts;
  };
  const me = line(trackOf(g, p, days), eqNow);
  // WIBO-10 auf das Startkapital umgerechnet (Stand zum Saisonstart = Startkapital)
  const i0 = rv?.i0 > 0 ? rv.i0 : idxPts[0]?.v ?? idxNow;
  let index = [];
  if (i0 > 0) {
    index = [{ d: rv?.d0 ?? (days[0] ?? g.day) - 1, v: Math.round(start) }, ...idxPts.map((x) => ({ d: x.d, v: Math.round((start * x.v) / i0) }))];
    if (Number.isFinite(idxNow) && (index.at(-1).d !== g.day || live)) {
      const v = Math.round((start * idxNow) / i0);
      if (index.at(-1).d === g.day) index.at(-1).v = v; else index.push({ d: g.day ?? 0, v });
    }
  }
  const nb = (row, label) => {
    if (!row) return null;
    const pl = g.players.get(row.id);
    return { label, name: String(row.name ?? '').slice(0, 24), pts: line(trackOf(g, pl, days), row.equity) };
  };
  const above = rk && rk.rank > 1 ? nb(ranked[rk.rank - 2], `Platz ${rk.rank - 1}`) : null;
  const below = rk && rk.rank < ranked.length ? nb(ranked[rk.rank], `Platz ${rk.rank + 1}`) : null;
  const vals = me.map((x) => x.v);
  const best = Math.max(...vals);
  const bestAt = me.find((x) => x.v === best)?.d ?? null;
  const idxRet = index.length ? (index.at(-1).v / start - 1) * 100 : null;
  const ret = (me.at(-1).v / start - 1) * 100;
  const r1 = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null);
  // gemeinsame Zeitachse, ausgedünnt (Bildbreite), Werte ganze Euro
  const d0 = Math.min(...[me, index, above?.pts, below?.pts].filter((s) => s?.length).map((s) => s[0].d));
  const dN = Math.max(...[me, index, above?.pts, below?.pts].filter((s) => s?.length).map((s) => s.at(-1).d));
  const pack = (pts) => thin(pts).map((x) => [x.d - d0, x.v]);
  return {
    season: g.season?.n ?? null, span: Math.max(1, dN - d0), days: Math.max(0, me.length - 1), live,
    equity: me.at(-1).v, ret: r1(ret), idxRet: r1(idxRet), vsIdx: idxRet === null ? null : r1(ret - idxRet),
    rank: rk?.rank ?? null, of: rk?.of ?? ranked.length, need: rk ? 0 : Math.max(1, (Number(g.cfg.minTradesRanked) || 0) - (p.trades ?? 0)),
    best, bestDay: bestAt === null ? null : Math.max(0, bestAt - d0), drop: r1(maxDrop(vals)), start: Math.round(start),
    lines: [
      { key: 'me', label: 'Du', pts: pack(me) },
      ...(index.length >= 2 ? [{ key: 'idx', label: 'WIBO-10', pts: pack(index) }] : []),
      ...(above ? [{ key: 'above', label: above.label, name: above.name, pts: pack(above.pts) }] : []),
      ...(below ? [{ key: 'below', label: below.label, name: below.name, pts: pack(below.pts) }] : []),
    ],
  };
}
/** Strichart je Linie (nur Schwarz: übersteht das Schwarzweißbild) */
const STYLE = {
  me: { w: 4.2, dash: '' },
  idx: { w: 2.6, dash: '11 7' },
  above: { w: 3, dash: '0.5 7' },
  below: { w: 2.6, dash: '14 5 2.5 5' },
};
const pathOf = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
function lineSvg(key, pts) {
  const st = STYLE[key] ?? STYLE.idx;
  return `<path d="${pathOf(pts)}" fill="none" stroke="${K}" stroke-width="${st.w}" stroke-linejoin="round" stroke-linecap="round"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''}/>`;
}
/** Linienprobe für die Erklärung */
const sample = (key, x, y, w = 34) => lineSvg(key, [[x, y], [x + w, y]]);
/** runde Achsenschritte */
function ticks(lo, hi, n = 4) {
  const span = hi - lo || 1, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw) ?? raw;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return { out, step };
}
const tsd = (v, step) => `${num(v / 1000, step % 1000 === 0 ? 0 : step % 100 === 0 ? 1 : 2)} Tsd.`;
/** Kurvenbild: Linien mit Achsen, Endbeschriftung rechts (überlappungsfrei verschoben) */
function chartSvg(d, x, y, w, h) {
  const o = [];
  const all = d.lines.flatMap((l) => l.pts.map((p) => p[1]));
  let lo = Math.min(...all, d.start), hi = Math.max(...all, d.start);
  if (hi - lo < d.start * 0.01) { lo -= d.start * 0.005; hi += d.start * 0.005; }
  const pad = (hi - lo) * 0.06;
  lo -= pad; hi += pad;
  const tk = ticks(lo, hi, h > 220 ? 4 : 3);
  const axisW = Math.max(...tk.out.map((v) => textWidth(tsd(v, tk.step), 17, { weight: 600 }))) + 8;
  const labW = Math.max(...d.lines.map((l) => textWidth(l.label, 17, { weight: 700 }))) + 12;
  const cx0 = x + axisW, cx1 = x + w - labW;
  const X = (t) => cx0 + (t / d.span) * (cx1 - cx0);
  const Y = (v) => y + h - ((v - lo) / (hi - lo)) * h;
  for (const v of tk.out) {
    const yy = Math.round(Y(v)) + 0.5;
    o.push(Ln(cx0, yy, cx1, yy, v === d.start ? D : L, v === d.start ? 1.5 : 1, v === d.start ? '' : '2 4'));
    o.push(T(cx0 - 6, Math.round(yy + 6), tsd(v, tk.step), { size: 17, w: 600, a: 'end' }));
  }
  // Startkapital als Bezugslinie, wenn kein Achsenschritt darauf fällt
  if (!tk.out.some((v) => Math.abs(v - d.start) < 1)) o.push(Ln(cx0, Math.round(Y(d.start)) + 0.5, cx1, Math.round(Y(d.start)) + 0.5, D, 1.5));
  o.push(Ln(cx0, y + h, cx1, y + h, K, 2));
  // Linien: die eigene zuletzt (oben)
  const order = ['below', 'above', 'idx', 'me'];
  const ends = [];
  for (const key of order) {
    const l = d.lines.find((q) => q.key === key);
    if (!l || l.pts.length < 1) continue;
    const pts = l.pts.map(([t, v]) => [X(t), Y(v)]);
    if (pts.length === 1) pts.push([pts[0][0] + 1, pts[0][1]]);
    if (key === 'me') o.push(`<path d="${pathOf(pts)}" fill="none" stroke="${WH}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/>`);
    o.push(lineSvg(key, pts));
    ends.push({ key, label: l.label, y: pts.at(-1)[1], x: pts.at(-1)[0] });
  }
  // Endbeschriftungen: nach Lage sortiert, Mindestabstand, im Bild gehalten
  const gap = effSize(17) + 3;
  ends.sort((a, b) => a.y - b.y);
  for (let i = 0; i < ends.length; i++) ends[i].ly = Math.max(ends[i].y, i ? ends[i - 1].ly + gap : y + gap / 2);
  for (let i = ends.length - 1; i >= 0; i--) ends[i].ly = Math.min(ends[i].ly, i < ends.length - 1 ? ends[i + 1].ly - gap : y + h - 2);
  for (const e of ends) o.push(T(cx1 + 8, Math.round(e.ly + 6), e.label, { size: 17, w: 700 }));
  // x-Achse: Saisonstart und heute
  let xl = ['Saisonstart', d.live ? 'jetzt' : 'letzter Schluss'];
  const fits = (l) => textWidth(l[0], 17, { weight: 600 }) + textWidth(l[1], 17, { weight: 600 }) + 16 <= cx1 - cx0;
  if (!fits(xl)) xl = ['Start', d.live ? 'jetzt' : 'Schluss'];
  o.push(T(cx0, y + h + 22, xl[0], { size: 17, w: 600 }));
  o.push(T(cx1, y + h + 22, xl[1], { size: 17, w: 600, a: 'end' }));
  return o.join('');
}
/** Erklärung der Stricharten (zwei Spalten) */
function saisonLegend(o, b, y, d, cols = 2) {
  const rowH = Math.max(26, effSize(17) + 8), colW = (b.x1 - b.x0) / cols;
  d.lines.forEach((l, i) => {
    const x = b.x0 + (i % cols) * colW, yy = Math.round(y + Math.floor(i / cols) * rowH + rowH / 2);
    o.push(sample(l.key, x + 2, yy));
    const label = l.key === 'me' ? 'Dein Depot' : l.key === 'idx' ? 'WIBO-10' : `${l.label}: ${l.name}`;
    o.push(T(x + 46, yy + 6, fit(label, 17, colW - 52, { weight: 600 }), { size: 17, w: 600 }));
  });
  return y + Math.ceil(d.lines.length / cols) * rowH;
}
function statTiles(o, b, y, d, cols = 3) {
  const tiles = [
    [['Bester Wert'], eur(d.best)],
    [['Größter Rückgang', 'Rückgang'], d.drop < 0 ? `${num(d.drop, 1)} %` : 'keiner'],
    [['Gegen WIBO-10', 'Zum WIBO-10'], d.vsIdx === null ? '–' : `${d.vsIdx > 0 ? '+' : d.vsIdx < 0 ? '−' : '±'}${num(Math.abs(d.vsIdx), 1)} Pkt.`],
  ];
  if (minFont() >= 20) {
    // große Schrift: Zeilen statt Kacheln (Bezeichnung links, Wert rechts)
    const rh = effSize(20) + 12;
    tiles.forEach(([heads, val], i) => {
      const yy = y + i * rh;
      o.push(Ln(b.x0, yy, b.x1, yy, L, 1));
      const vw = textWidth(val, 20, { weight: 700 });
      o.push(T(b.x0, yy + rh - 9, fit(heads[0], 20, b.x1 - b.x0 - vw - 12, { weight: 600 }), { size: 20, w: 600 }));
      o.push(T(b.x1, yy + rh - 9, val, { size: 20, w: 700, a: 'end' }));
    });
    return y + tiles.length * rh;
  }
  const gap = 10, tw = (b.x1 - b.x0 - gap * (cols - 1)) / cols, th = effSize(13) + effSize(22) + 26;
  tiles.forEach(([heads, val], i) => {
    const head = heads.find((h) => textWidth(h.toUpperCase(), 13, { weight: 700, spacing: 0.4 }) <= tw - 20) ?? heads.at(-1);
    const x = b.x0 + (i % cols) * (tw + gap), yy = y + Math.floor(i / cols) * (th + gap);
    o.push(R(x, yy, tw, th, { fill: WH, stroke: K, sw: 2, r: 8 }));
    o.push(T(x + 10, yy + effSize(13) + 6, fit(head.toUpperCase(), 13, tw - 20, { weight: 700 }), { size: 13, w: 700, ls: 0.4 }));
    o.push(T(x + 10, yy + th - 10, fit(val, 22, tw - 20, { weight: 700 }), { size: 22, w: 700 }));
  });
  return y + Math.ceil(tiles.length / cols) * (th + gap) - gap;
}
function saisonHead(o, b, y, d) {
  const val = eur(d.equity);
  o.push(T(b.x0, y + 36, val, { size: 36, w: 700, fam: 'Inter Display' }));
  const vw = textWidth(val, 36, { family: 'Inter Display', weight: 700 });
  // der Abstand zum WIBO-10 steht in den Kacheln darunter
  const sub0 = `Saison ${pct(d.ret, 1)}`;
  const rank = d.rank ? `Platz ${d.rank} von ${d.of}` : `noch ${d.need} ${d.need === 1 ? 'Trade' : 'Trades'} bis zur Wertung`;
  const room = b.x1 - b.x0 - vw - 16;
  const sub = textWidth(sub0, 17, { weight: 600 }) <= room ? sub0 : `Saison ${pct(d.ret, 1)}`;
  if (room > 150) {
    o.push(T(b.x1, y + 18, fit(rank, 18, room, { weight: 700 }), { size: 18, w: 700, a: 'end' }));
    o.push(T(b.x1, y + 18 + lh(17, 22), fit(sub, 17, room, { weight: 600 }), { size: 17, w: 600, a: 'end' }));
    return y + 50;
  }
  o.push(T(b.x0, y + 36 + lh(18, 26), fit(`${rank} · ${sub}`, 18, b.x1 - b.x0, { weight: 600 }), { size: 18, w: 600 }));
  return y + 36 + lh(18, 26) + 10;
}
function drawSaison(d, b, land = false) {
  const o = [];
  if (land) {
    const cw = Math.round((b.x1 - b.x0) * 0.64);
    const c = { x0: b.x0, x1: b.x0 + cw, top: b.top, bottom: b.bottom };
    const s = { x0: b.x0 + cw + 22, x1: b.x1, top: b.top, bottom: b.bottom };
    o.push(chartSvg(d, c.x0, c.top + 14, cw, c.bottom - c.top - 44));
    let y = s.top + 4;
    const val = eur(d.equity);
    o.push(T(s.x0, y + 32, fit(val, 32, s.x1 - s.x0, { family: 'Inter Display', weight: 700 }), { size: 32, w: 700, fam: 'Inter Display' }));
    y += 32 + lh(18, 26);
    o.push(T(s.x0, y, fit(d.rank ? `Platz ${d.rank} von ${d.of}` : `noch ${d.need} Trades bis zur Wertung`, 18, s.x1 - s.x0, { weight: 700 }), { size: 18, w: 700 }));
    y += lh(17, 24);
    o.push(T(s.x0, y, fit(`Saison ${pct(d.ret, 1)}`, 17, s.x1 - s.x0, { weight: 600 }), { size: 17, w: 600 }));
    y += 14;
    y = statTiles(o, s, y, d, 1) + 14;
    if (y + 26 * d.lines.length <= s.bottom) saisonLegend(o, s, y, d, 1);
    return o.join('');
  }
  let y = saisonHead(o, b, b.top + 6, d);
  // keine Zeichenerklärung: die Linien sind am Ende beschriftet (Du, WIBO-10, Nachbarn)
  const tilesH = minFont() >= 20 ? 3 * (effSize(20) + 12) : effSize(13) + effSize(22) + 26;
  const chartH = Math.max(140, b.bottom - y - 30 - tilesH - 18);
  o.push(chartSvg(d, b.x0, y + 10, b.x1 - b.x0, chartH));
  y += 10 + chartH + 30;
  if (y + tilesH <= b.bottom) statTiles(o, b, y, d, 3);
  return o.join('');
}

// ================================================================ Clan & Freunde
export const WALL_ROWS = 3, DM_ROWS = 4;
/** Darf der Beitrag bzw. die Nachricht von id gezeigt werden? (blockiert, gesperrt, stummgeschaltet: nein) */
function visibleFrom(g, p, id, now) {
  if (p.blocks?.includes(id)) return false;
  const o = g.players.get(id);
  if (o?.banned) return false;
  if (o?.mutedUntil && o.mutedUntil > now) return false;
  return true;
}
function wallOf(g, p, now, n) {
  const c = safe(() => g.clubs?.clubOf?.(p.id), null);
  if (!c) return null;
  const tz = g.cfg.timezone;
  const rows = safe(() => g.store.comments(`clan:${c.id}`, 40), []) ?? [];
  const posts = rows.filter((r) => visibleFrom(g, p, r.player, now)).slice(0, n).map((r) => ({
    who: String(r.player === p.id ? 'Du' : g.players.get(r.player)?.name ?? r.name ?? '').slice(0, 24), when: msgWhen(r.ts, now, tz), text: plain(r.text).slice(0, 300),
  }));
  return { name: String(c.name ?? '').slice(0, 40), tag: String(c.tag ?? '').slice(0, 8), posts };
}
/** eigene Unterhaltungen (neueste zuerst), ohne gelöschte, archivierte und blockierte */
function convsOf(g, p, now) {
  const tz = g.cfg.timezone;
  const out = [];
  for (const r of safe(() => g.store.dmConvs(p.id, 40), []) ?? []) {
    const other = r.sender === p.id ? r.recipient : r.sender;
    const st = p.dm?.[other] ?? {};
    if (st.cut && r.id <= st.cut) continue;
    if (st.arch || !visibleFrom(g, p, other, now)) continue;
    const o = g.players.get(other);
    if (!o) continue;
    const unread = (safe(() => g.store.dmIncoming(p.id, r.conv, Math.max(st.read ?? 0, st.cut ?? 0)), 0) ?? 0) + (st.unread ? 1 : 0);
    out.push({ with: String(o.name).slice(0, 24), id: other, conv: r.conv, cut: st.cut ?? 0, when: msgWhen(r.ts, now, tz), mine: r.sender === p.id, text: plain(r.text).slice(0, 300), unread: unread > 0 });
  }
  return out;
}
function freundeModel(g, p, now) {
  const wall = wallOf(g, p, now, WALL_ROWS);
  const convs = convsOf(g, p, now);
  const on = !!subsOn(p).freunde;
  const subs = [];
  if (on && wall?.posts.length) subs.push({ t: 'wall' });
  if (on) for (const c of convs.slice(0, 5 - subs.length)) subs.push({ t: 'dm', with: c.with });
  return {
    wall, dms: convs.slice(0, DM_ROWS).map(({ id, conv, cut, ...c }) => c), more: Math.max(0, convs.length - DM_ROWS),
    unread: convs.filter((c) => c.unread).length, subs,
  };
}
/** Unterseite k: 1 = Pinnwand (wenn es Beiträge gibt), danach je Unterhaltung die letzten Nachrichten */
function freundeSub(g, p, k, now) {
  const wall = wallOf(g, p, now, 8);
  const convs = convsOf(g, p, now);
  const list = [...(wall?.posts.length ? [{ t: 'wall' }] : []), ...convs.map((c) => ({ t: 'dm', c }))].slice(0, 5);
  const it = list[k - 1];
  if (!it) return null;
  if (it.t === 'wall') return { kind: 'wall', title: `Clan-Pinnwand${wall.tag ? ` [${wall.tag}]` : ''}`, name: wall.name, items: wall.posts };
  const tz = g.cfg.timezone;
  const msgs = (safe(() => g.store.dmThread(it.c.conv, it.c.cut, 6), []) ?? []).map((m) => ({ who: m.sender === p.id ? 'Du' : it.c.with, when: msgWhen(m.ts, now, tz), text: plain(m.text).slice(0, 400) }));
  return { kind: 'dm', title: `Nachrichten mit ${it.c.with}`, name: it.c.with, items: msgs.reverse() };
}
/** Eintrag mit Absender, Zeit und Auszug; liefert die neue Oberkante oder null, wenn er nicht mehr passt */
function entry(o, b, y, it, { lines = 2, size = 18, badge = '' } = {}) {
  const l1 = Math.max(24, effSize(18) + 6), l2 = lh(size, 24);
  const tl = lines === 1 ? [fit(it.text, size, b.x1 - b.x0)] : wrap(it.text, size, b.x1 - b.x0, lines);
  const h = l1 + tl.length * l2 + 10;
  if (y + h > b.bottom) return null;
  const ww = textWidth(it.when, 17, { weight: 600 });
  let nx = b.x0;
  if (badge) {
    const bw = textWidth(badge, 13, { weight: 700 }) + 12, bh = effSize(13) + 6;
    o.push(R(nx, y + l1 - bh - 1, bw, bh, { fill: K, r: 4 }));
    o.push(T(nx + 6, y + l1 - 6, badge, { size: 13, w: 700, c: WH }));
    nx += bw + 8;
  }
  o.push(T(nx, y + l1 - 4, fit(it.who, 18, b.x1 - nx - ww - 14, { weight: 700 }), { size: 18, w: 700 }));
  o.push(T(b.x1, y + l1 - 4, it.when, { size: 17, w: 600, a: 'end' }));
  tl.forEach((t, i) => o.push(T(b.x0, y + l1 + 2 + (i + 1) * l2 - 6, t, { size })));
  o.push(Ln(b.x0, y + h - 2, b.x1, y + h - 2, L, 1));
  return y + h;
}
function drawFreunde(d, b, land = false) {
  const o = [];
  const big = minFont() >= 20;
  // Querformat: Pinnwand links, Nachrichten rechts
  const cols = land ? [{ ...b, x1: b.x0 + (b.x1 - b.x0 - 24) / 2 }, { ...b, x0: b.x0 + (b.x1 - b.x0 + 24) / 2 }] : [b, b];
  let y = b.top + 24;
  const wb = cols[0];
  kicker(o, wb, y, 'Clan-Pinnwand', d.wall ? `${d.wall.tag ? `[${d.wall.tag}] ` : ''}${d.wall.name}` : '');
  y += 10;
  if (!d.wall) { o.push(T(wb.x0, y + 26, fit(land ? 'Noch in keinem Clan.' : 'Kein Clan – im Spiel unter Clans beitreten.', 18, wb.x1 - wb.x0, { weight: 600 }), { size: 18, w: 600 })); y += 40; }
  else if (!d.wall.posts.length) { o.push(T(wb.x0, y + 26, fit(land ? 'Noch keine Beiträge.' : 'Noch keine Beiträge auf der Pinnwand.', 18, wb.x1 - wb.x0, { weight: 600 }), { size: 18, w: 600 })); y += 40; }
  else {
    for (const it of d.wall.posts.slice(0, big ? 2 : WALL_ROWS)) {
      const ny = entry(o, { ...wb, bottom: land ? b.bottom : Math.min(b.bottom - 120, b.bottom) }, y, it, { lines: 2 });
      if (ny === null) break;
      y = ny;
    }
  }
  const db = cols[1];
  if (land) y = b.top + 24; else { y += 22; o.push(Ln(db.x0, y - 16, db.x1, y - 16, K, 2)); y += 4; }
  kicker(o, db, y, 'Nachrichten');
  y += 10;
  if (!d.dms.length) { o.push(T(db.x0, y + 26, 'Keine Nachrichten.', { size: 18, w: 600 })); y += 40; }
  let shown = 0;
  for (const it of d.dms) {
    const ny = entry(o, { ...db, bottom: b.bottom - 26 }, y, { who: it.with, when: it.when, text: `${it.mine ? 'Du: ' : ''}${it.text}` }, { lines: big ? 1 : 2, badge: it.unread ? 'NEU' : '' });
    if (ny === null) break;
    y = ny; shown++;
  }
  const rest = d.dms.length - shown + d.more;
  const hint = d.subs.length ? (big ? 'Weiter-Taste: mehr lesen' : `Weiter-Taste: ${d.subs[0].t === 'wall' ? 'Pinnwand und ' : ''}Unterhaltungen`) : rest > 0 ? `+${rest} weitere im Spiel (Nachrichten)` : '';
  if (hint && y + 26 <= b.bottom) o.push(T(db.x0, y + 24, fit(hint, 17, db.x1 - db.x0, { weight: 600 }), { size: 17, w: 600 }));
  return o.join('');
}
function drawFreundeSub(d, b) {
  const o = [];
  let y = b.top + 24;
  kicker(o, b, y, d.title, d.kind === 'wall' ? d.name : '');
  y += 10;
  if (!d.items.length) { o.push(T(b.x0, y + 26, 'Keine Nachrichten.', { size: 18, w: 600 })); return o.join(''); }
  for (const it of d.items) {
    const ny = entry(o, b, y, it, { lines: 4, size: 19 });
    if (ny === null) break;
    y = ny;
  }
  return o.join('');
}

// ================================================================ Begriff des Tages
/** Begriffe für den Infomonitor: Handel, Kennzahlen, Firmen, Wirtschaft (nur, was es im Glossar gibt) */
const TERM_POOL = [
  'KGV', 'Dividende', 'Ex-Tag', 'Spread', 'Limit', 'Market', 'Stop-Loss', 'Trailing-Stop', 'Orderbuch', 'Kaufkraft', 'Leerverkauf', 'Margin',
  'Klumpenrisiko', 'Meldeschwelle', 'Streubesitz', 'Aktienindex', 'Rendite', 'Wertungsrendite', 'Leitzins', 'Inflation', 'Rating', 'Quartalszahlen',
  'Auktion', 'Volatilitätsunterbrechung', 'Indikation', 'Eröffnungslücke', 'Market Maker', 'Hauptversammlung', 'Sonderdividende', 'Aktienrückkauf',
  'Kapitalerhöhung', 'Ad-hoc-Meldung', 'Aktiensplit', 'Buchwert', 'KBV', 'Verschuldungsgrad', 'Zinsdeckung', 'ETF', 'TER', 'Abgeltungsteuer',
  'Sparerpauschbetrag', 'Innerer Wert', 'Konsumklima', 'Energieindex', 'Hebel', 'Knock-out', 'Basispreis', 'Marktanteil',
];
export const TERM_LIST = TERM_POOL.filter((t) => Object.hasOwn(TERMS, t));
const firstSentences = (s, max = 260) => {
  const t = plain(s).replace(/<[^>]+>/g, '');
  if (t.length <= max) return t;
  const parts = t.split(/(?<=[.!?])\s+/);
  let out = '';
  for (const x of parts) { if ((out ? `${out} ${x}` : x).length > max) break; out = out ? `${out} ${x}` : x; }
  return out || `${t.slice(0, max - 1)}…`;
};
/** Kurztext ohne vorangestelltes „Begriff:“ */
function shortOf(term) {
  const t = TERMS[term] ?? {};
  const s = plain(t.short ?? '').replace(/<[^>]+>/g, '');
  const cut = s.replace(new RegExp(`^${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s*\\([^)]*\\))?:\\s*`, 'i'), '');
  if (cut) return cut.charAt(0).toUpperCase() + cut.slice(1);
  const long = plain(t.long ?? '').replace(/<[^>]+>/g, '');
  return long.split(/(?<=[.!?])\s+/)[0] ?? long;
}
const de = (x, d = 2) => num(x, d);
/** Beispiel aus dem eigenen Depot (gerundet, damit es nicht mit jedem Kurs springt); null = keins */
function ownExample(g, p, term) {
  const pos = Object.entries(p.positions ?? {}).filter(([s, x]) => x && x.qty && g.stocks?.get(s) && !g.stocks.get(s).delisted)
    .map(([s, x]) => ({ s: g.stocks.get(s), qty: x.qty, val: x.qty * (g.stocks.get(s).last ?? 0) }));
  const longs = pos.filter((x) => x.qty > 0).sort((a, b) => b.val - a.val);
  const stocks = longs.filter((x) => x.s.kind === 'stock');
  const eq = safe(() => g.equity(p), null);
  const name = (s) => `${s.name} (${s.symbol})`;
  switch (term) {
    case 'KGV': {
      const x = stocks.find((y) => y.s.fund?.quarters?.length >= 4 && epsTTM(y.s.fund) > 0);
      if (!x) return null;
      const eps = epsTTM(x.s.fund), kgv = x.s.last / eps;
      return `KGV deines Werts ${name(x.s)}: Kurs rund ${de(x.s.last, 0)} € geteilt durch ${de(eps)} € Gewinn je Aktie ergibt ein KGV von etwa ${de(kgv, 0)}.`;
    }
    case 'Dividende': case 'Ex-Tag': {
      const x = stocks.find((y) => y.s.fund?.lastDividend > 0);
      if (!x) return null;
      const div = x.s.fund.lastDividend;
      return term === 'Dividende'
        ? `Für deine ${num(x.qty, 0)} Aktien von ${name(x.s)} gab es zuletzt ${de(div)} € je Aktie – zusammen rund ${num(Math.round(div * x.qty), 0)} €.`
        : `Hältst du ${name(x.s)} noch vor dem nächsten Ex-Tag, bekommst du die Dividende (zuletzt ${de(div)} € je Aktie). Am Ex-Tag selbst sinkt der Kurs um etwa diesen Betrag.`;
    }
    case 'Klumpenrisiko': {
      const x = longs[0];
      if (!x || !(eq > 0)) return null;
      const share = (x.val / eq) * 100;
      return `${name(x.s)} macht gerade etwa ${num(share, 0)} % deines Depotwerts aus${share >= 25 ? ' – ein Kursrutsch dort träfe dein ganzes Depot spürbar' : ' – noch kein großer Klumpen'}.`;
    }
    case 'Meldeschwelle': case 'Streubesitz': {
      const x = stocks.find((y) => y.s.shares > 0);
      if (!x) return null;
      const share = (x.qty / x.s.shares) * 100;
      return term === 'Meldeschwelle'
        ? `Du hältst ${share < 0.01 ? 'weniger als 0,01' : num(share, 2)} % von ${name(x.s)}. Melden müsstest du ab 3 % – das wären rund ${num(Math.ceil((x.s.shares * 0.03) / 1000) * 1000, 0)} Aktien.`
        : `Deine ${num(x.qty, 0)} Aktien von ${name(x.s)} gehören zum Streubesitz: Unter 3 % zählt jeder Anteil dazu.`;
    }
    case 'Aktienindex': {
      const inIdx = stocks.filter((y) => INDEX_SYMBOLS.has(y.s.symbol)).map((y) => y.s.symbol);
      if (!stocks.length) return null;
      return inIdx.length ? `Im WIBO-10 stecken aus deinem Depot ${inIdx.slice(0, 3).join(', ')}${inIdx.length > 3 ? ` und ${inIdx.length - 3} weitere` : ''}.` : 'Keiner deiner Werte steckt im WIBO-10 – dein Depot läuft also eigene Wege.';
    }
    case 'Kaufkraft': {
      const m = safe(() => g.margin(p), null);
      if (!m || !Number.isFinite(m.buyingPower)) return null;
      return `Deine Kaufkraft liegt gerade bei rund ${num(Math.round(m.buyingPower / 100) * 100, 0)} € – so viel kannst du für neue Käufe einsetzen.`;
    }
    case 'Leerverkauf': case 'Margin': {
      const sh = pos.filter((x) => x.qty < 0);
      const m = safe(() => g.margin(p), null);
      if (!sh.length || !m) return null;
      return term === 'Margin'
        ? `Deine Leerverkäufe binden Sicherheiten; die Auslastung liegt bei etwa ${num((m.usage ?? 0) * 100, 0)} %. Ab 100 % droht ein Margin Call.`
        : `Du bist bei ${name(sh[0].s)} mit ${num(-sh[0].qty, 0)} Aktien leerverkauft: Fällt der Kurs, verdienst du daran.`;
    }
    case 'Rendite': {
      // im Glossar ist die Rendite die Verzinsung einer Anleihe – eigene Anleihe zuerst, sonst irgendeine gelistete
      const held = longs.find((x) => x.s.kind === 'bond')?.s, b = held ?? g.listed().find((s) => s.kind === 'bond');
      const y = b ? safe(() => g.assets.info(b).yield, null) : null;
      return Number.isFinite(y) ? `${held ? 'Deine Anleihe' : 'Beispiel:'} ${name(b)} bringt beim Kurs von ${de(b.last)} gerade etwa ${de(y, 1)} % im Jahr, wenn man sie bis zur Fälligkeit hält.` : null;
    }
    case 'Wertungsrendite': {
      if (!(eq > 0)) return null;
      const ret = (eq / (Number(g.cfg.startCash) || 100_000) - 1) * 100;
      return `Deine Rendite seit Saisonstart: ${pct(ret, 1)}. Die Wertung zieht davon einen Abzug für starke Schwankungen ab.`;
    }
    case 'Rating': {
      const x = stocks.map((y) => ({ y, r: safe(() => g.credit?.ratingOf?.(y.s.symbol), null) })).find((z) => z.r);
      return x ? `${name(x.y.s)} aus deinem Depot hat gerade die Bonitätsnote ${typeof x.r === 'string' ? x.r : x.r.rating ?? x.r.grade ?? ''}.`.replace(' .', '.') : null;
    }
    case 'Quartalszahlen': {
      const x = stocks.filter((y) => Number.isFinite(y.s.fund?.nextEarningsDay)).sort((a, b) => a.s.fund.nextEarningsDay - b.s.fund.nextEarningsDay)[0];
      if (!x) return null;
      const left = Math.max(0, x.s.fund.nextEarningsDay - (g.day ?? 0));
      return `${name(x.s)} aus deinem Depot legt ${left === 0 ? 'heute' : left === 1 ? 'am nächsten Handelstag' : `in ${left} Handelstagen`} die nächsten Quartalszahlen vor.`;
    }
    case 'Leitzins': case 'Inflation': {
      const mac = safe(() => g.econ?.publicMacro?.(), null);
      if (!mac) return null;
      return term === 'Leitzins' ? `Der Leitzins der Zentralbank von Wiborien liegt gerade bei ${de(mac.rate)} %.` : `Die Inflation in Wiborien liegt gerade bei ${de(mac.inflation, 1)} %.`;
    }
    default: return null;
  }
}
function begriffModel(g, p, now) {
  if (!TERM_LIST.length) return { off: true };
  const dn = dayNum(g, now);
  const i = (hashStr(`begriff|${p.id}`) + dn) % TERM_LIST.length;
  const term = TERM_LIST[i];
  const t = TERMS[term];
  const own = safe(() => ownExample(g, p, term), null);
  const fixed = t.example && t.example !== '–' ? plain(t.example) : null;
  const see = (t.see ?? []).filter((x) => Object.hasOwn(TERMS, x)).slice(0, 3);
  const on = !!subsOn(p).begriff;
  const long = plain(t.long ?? '').replace(/<[^>]+>/g, '');
  const short = shortOf(term);
  // ohne eigenen Kurztext ist der erste Satz des langen Texts die Kurzfassung: dann geht es mit dem zweiten weiter
  const rest = long.startsWith(short) ? long.slice(short.length).trim() : long;
  const text = rest ? firstSentences(rest, LONG_SHOWN) : '';
  return {
    term, date: dayLabel(g, now), short: short.slice(0, 300), text: text.slice(0, 400),
    example: own ? { own: true, text: own.slice(0, 400) } : fixed ? { own: false, text: fixed.slice(0, 400) } : null,
    effect: t.effect ? firstSentences(t.effect, 200) : null, see,
    subs: on ? subList(rest.length > text.length, see).map(({ t: k, term: x }) => ({ t: k, ...(x ? { term: x } : {}) })) : [],
  };
}
/** Erklärung auf der Übersicht: so viele Zeichen aus dem langen Glossartext, der Rest steht auf der Unterseite */
const LONG_SHOWN = 240;
/** Unterseiten: ausführlich (wenn der lange Text mehr hergibt), dann bis zu zwei verwandte Begriffe */
const subList = (more, see) => [...(more ? [{ t: 'long' }] : []), ...see.slice(0, 2).map((x) => ({ t: 'see', term: x }))];
function begriffSub(g, p, k, now) {
  const m = begriffModel(g, p, now);
  if (m.off) return null;
  const long = plain(TERMS[m.term].long ?? '').replace(/<[^>]+>/g, '');
  const rest = long.startsWith(m.short) ? long.slice(m.short.length).trim() : long;
  const it = subList(rest.length > m.text.length, m.see)[k - 1];
  if (!it) return null;
  if (it.t === 'long') {
    const t = TERMS[m.term];
    return { kind: 'long', term: m.term, text: firstSentences(long, 900), effect: t.effect ? firstSentences(t.effect, 300) : null };
  }
  const t = TERMS[it.term];
  return { kind: 'see', term: it.term, from: m.term, text: shortOf(it.term).slice(0, 400), example: t.example && t.example !== '–' ? plain(t.example).slice(0, 300) : null };
}
/** Absatz mit Umbruch; liefert die neue Oberkante */
function para(o, b, y, text, size, max, { w = 400, gap = 26 } = {}) {
  const l = lh(size, gap);
  const lines = wrap(text, size, b.x1 - b.x0, Math.max(1, max), { weight: w });
  lines.forEach((t, i) => o.push(T(b.x0, y + (i + 1) * l - 6, t, { size, w })));
  return y + lines.length * l;
}
const linesLeft = (b, y, size, gap) => Math.floor((b.bottom - y) / lh(size, gap));
function drawBegriff(d, b) {
  const o = [];
  if (d.off) { o.push(T(b.x0, b.top + 50, 'Das Glossar ist gerade nicht verfügbar.', { size: 20, w: 600 })); return o.join(''); }
  let y = b.top + 4;
  const tl = wrap(d.term, 40, b.x1 - b.x0, 2, { family: 'Inter Display', weight: 700 });
  tl.forEach((t, i) => o.push(T(b.x0, y + 42 + i * 46, t, { size: 40, w: 700, fam: 'Inter Display' })));
  y += 42 + (tl.length - 1) * 46 + 16;
  o.push(Ln(b.x0, y, b.x1, y, K, 2));
  y += 6;
  // Kurzfassung fett, darunter der Anfang der ausführlichen Erklärung (Platz für das Beispiel bleibt frei)
  const reserve = d.example ? 3 * lh(19, 25) + 50 : 0;
  y = para(o, b, y, d.short, 21, Math.min(3, linesLeft({ ...b, bottom: b.bottom - reserve }, y, 21, 28)), { w: 700, gap: 28 }) + 6;
  if (d.text) {
    const n = Math.min(5, linesLeft({ ...b, bottom: b.bottom - reserve - 30 }, y, 19, 25));
    if (n >= 1) y = para(o, b, y, d.text, 19, n, { gap: 25 }) + 6;
  }
  y += 8;
  if (d.example && y + 60 < b.bottom) {
    const head = d.example.own ? 'An deinem Depot' : 'Beispiel';
    const n = Math.max(1, Math.min(5, linesLeft({ ...b, bottom: b.bottom - (d.effect ? 40 : 10) }, y + 34, 19, 25)));
    const lines = wrap(d.example.text, 19, b.x1 - b.x0 - 28, n);
    const bh = 34 + lines.length * lh(19, 25) + 8;
    o.push(R(b.x0, y, b.x1 - b.x0, bh, d.example.own ? { fill: WH, stroke: K, sw: 3, r: 10 } : { fill: WH, stroke: D, sw: 2, r: 10 }));
    o.push(T(b.x0 + 14, y + 24, head.toUpperCase(), { size: 13, w: 700, ls: 0.6 }));
    lines.forEach((t, i) => o.push(T(b.x0 + 14, y + 34 + (i + 1) * lh(19, 25) - 6, t, { size: 19, w: d.example.own ? 600 : 400 })));
    y += bh + 14;
  }
  if (d.effect && linesLeft(b, y, 18, 24) >= 2) {
    o.push(T(b.x0, y + 16, 'IM SPIEL', { size: 13, w: 700, ls: 0.6 }));
    y = para(o, b, y + 20, d.effect, 18, Math.min(3, linesLeft(b, y + 20, 18, 24) - (d.see.length ? 1 : 0)), { gap: 24 }) + 6;
  }
  if (d.see.length && y + 30 <= b.bottom) {
    o.push(T(b.x0, y + 24, fit(`Siehe auch: ${d.see.join(', ')}`, 17, b.x1 - b.x0, { weight: 600 }), { size: 17, w: 600 }));
    y += lh(17, 24);
  }
  if (d.subs.length && y + 30 <= b.bottom) {
    const hint = d.subs[0].t === 'long' ? `Weiter-Taste: ausführlich${d.subs.length > 1 ? ' und verwandte Begriffe' : ''}` : 'Weiter-Taste: verwandte Begriffe';
    o.push(T(b.x0, y + 24, fit(hint, 17, b.x1 - b.x0, { weight: 600 }), { size: 17, w: 600 }));
  }
  return o.join('');
}
function drawBegriffSub(d, b) {
  const o = [];
  let y = b.top + 26;
  kicker(o, b, y, d.kind === 'long' ? 'Ausführlich' : `Verwandt mit ${d.from}`);
  y += 8;
  const tl = wrap(d.term, 32, b.x1 - b.x0, 2, { family: 'Inter Display', weight: 700 });
  tl.forEach((t, i) => o.push(T(b.x0, y + 34 + i * 38, t, { size: 32, w: 700, fam: 'Inter Display' })));
  y += 34 + (tl.length - 1) * 38 + 14;
  o.push(Ln(b.x0, y, b.x1, y, K, 2));
  y += 4;
  const tail = d.effect || d.example ? 3 * lh(19, 25) + 30 : 0;
  y = para(o, b, y, d.text, 20, Math.max(2, linesLeft({ ...b, bottom: b.bottom - tail }, y, 20, 27)), { gap: 27 }) + 12;
  const extra = d.kind === 'long' ? d.effect : d.example;
  if (extra && linesLeft(b, y + 22, 19, 25) >= 1) {
    o.push(T(b.x0, y + 16, d.kind === 'long' ? 'IM SPIEL' : 'BEISPIEL', { size: 13, w: 700, ls: 0.6 }));
    para(o, b, y + 20, extra, 19, Math.min(5, linesLeft(b, y + 20, 19, 25)), { gap: 25 });
  }
  return o.join('');
}

// ================================================================ Schnittstelle für pages.js, subpages.js und landpages.js
export const ZUSATZ_PAGES = {
  karte: {
    title: 'Karte von Wiborien', head: 'Karte von Wiborien',
    model: (g, p, now, ctx = {}) => karteModel(g, p, now, ctx),
    right: (d) => (d.off ? 'Wiborien' : d.date),
    body: (d, B) => drawKarte(d, portrait(B)),
    land: (d, b) => drawKarte(d, b, true),
  },
  saison: {
    title: 'Saisonkurve', head: 'Saisonkurve',
    model: (g, p, now) => saisonModel(g, p, now),
    right: (d) => (d.season ? `Saison ${d.season}` : 'Saison'),
    body: (d, B) => drawSaison(d, portrait(B)),
    land: (d, b) => drawSaison(d, b, true),
  },
  freunde: {
    title: 'Clan & Freunde', head: 'Clan & Freunde',
    model: (g, p, now) => freundeModel(g, p, now),
    right: (d) => (d.unread ? `${d.unread} ungelesen` : d.wall?.tag ? `[${d.wall.tag}]` : 'nur lesen'),
    body: (d, B) => drawFreunde(d, portrait(B)),
    land: (d, b) => drawFreunde(d, b, true),
  },
  begriff: {
    title: 'Begriff des Tages', head: 'Begriff des Tages',
    model: (g, p, now) => begriffModel(g, p, now),
    right: (d) => d.date ?? '',
    body: (d, B) => drawBegriff(d, portrait(B)),
    land: (d, b) => drawBegriff(d, b),
  },
};

/** Unterseite (subpages.js, Art „own“): Daten der Seite k oder null */
export function zusatzSub(g, p, id, k, now) {
  if (id === 'freunde') return freundeSub(g, p, k, now);
  if (id === 'begriff') return begriffSub(g, p, k, now);
  return null;
}
/** Kopfzeile rechts und Inhalt einer Unterseite (Hochformat) */
export function zusatzSubRight(m) {
  return `${m.sub.k} von ${m.sub.n}`;
}
export function zusatzSubBody(d, B = 724) {
  const b = portrait(B);
  return d.own === 'freunde' ? drawFreundeSub(d, b) : drawBegriffSub(d, b);
}
