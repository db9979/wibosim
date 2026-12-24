// Querformat für Tabellenseiten (Anzeige-Einstellung land, livepages.js viewPrefs): Depot im Detail, Kurse, Termine und
// Merkliste werden für 792 × 528 gezeichnet – breitere Spalten, alles in einer Zeile, größere Schrift – und um 90° gedreht
// in das gewohnte Bild (528 × 792) gelegt. Das Gerät braucht dafür nichts Neues: Es zeigt das Bild wie immer, der Spieler
// legt es quer hin (land 'links' = Tasten links, also im Uhrzeigersinn gedreht; 'rechts' = gegen den Uhrzeigersinn).
// Auf Querformat-Bildern gibt es kein Zustandsfeld („Schläft“), keine Uhr-Felder und keine Tastenschilder: deren Lage und
// Schrift sind für das Hochformat festgelegt (pages.js fieldsOf meldet dafür „ns“). Kein QR-Code (Platz).
import { W, H } from './render.js';
import { textWidth, fit } from './fontmetrics.js';
import { minFont, effSize } from './textstyle.js';
import {
  K, D, L, WH, num, sgn, pct, flat, eur, T, R, Ln, delta, footSvg, headPair, withEdges, partHint,
} from './pages.js';
import { badge, outlineBadge, chartSvg, LIVE_RIGHT } from './livepages.js';
import { MORE_RIGHT } from './morepages.js';
import { shadeOf } from './shade.js';
import { ZUSATZ_PAGES } from './zusatzpages.js';
import { landBody as bilderBody, landRight as bilderRight } from './bildpages.js';

/** Seiten mit Querformat */
export const LAND_PAGES = Object.freeze(['depotdetail', 'kurse', 'termine', 'merkliste', 'karte', 'saison', 'freunde', 'begriff', 'bilder']);
/** Maße im Querformat */
export const LW = H, LH = W;
const LX = 26, LRX = LW - LX, LCW = LRX - LX;   // Rand wie im Hochformat (pages.js PX; hier fest, Kreisimport)
const BODY_TOP = 60, BODY_BOTTOM = 470, FOOT_BASE = 506;

/** Drehung des Querformats ins Hochformat-Bild: Tasten links = Gerät im Uhrzeigersinn gedreht */
export const landTransform = (land) => (land === 'rechts' ? `translate(${W} 0) rotate(90)` : `translate(0 ${H}) rotate(-90)`);

const RIGHT = {
  depotdetail: (d) => MORE_RIGHT.depotdetail(d),
  termine: (d) => MORE_RIGHT.termine(d),
  kurse: (d) => LIVE_RIGHT.kurse(d),
  merkliste: (d) => `${d.status}${d.part?.n > 1 ? ` · ${d.part.k}/${d.part.n}` : ''}`,
  // Zusatzseiten (zusatzpages.js): Kopf und Inhalt von dort, erst beim Aufruf nachschlagen (Kreisimport)
  ...Object.fromEntries(['karte', 'saison', 'freunde', 'begriff'].map((id) => [id, (d) => ZUSATZ_PAGES[id].right(d)])),
  bilder: (d) => bilderRight(d),
};

/** Meldungsband einzeilig (schwarz) oben im Inhalt; gibt die neue Oberkante zurück */
function bandLine(o, b, y) {
  if (!b) return y;
  o.push(R(LX, y, LCW, 34, { fill: K, r: 8 }));
  const head = `${b.when} · ${b.tag}`.toUpperCase();
  const hw = textWidth(head, 17, { weight: 700 }) + 16;
  o.push(T(LX + 12, y + 24, head, { size: 17, w: 700, c: WH }));
  o.push(T(LX + 12 + hw, y + 24, fit(b.title ?? '', 19, LCW - hw - 24, { weight: 700 }), { size: 19, w: 700, c: WH }));
  return y + 42;
}

function money(x, unit) { return Number.isFinite(x) ? `${num(x, 2)}${unit ? ` ${unit}` : ''}` : '–'; }

// ---------------------------------------------------------------- Depot im Detail
function depotBody(d, y0) {
  const o = [];
  const big = minFont() >= 20;
  let y = y0;
  if (!d.part || d.part.k === 1) {
    o.push(T(LX, y + 34, 'Depotwert', { size: 20, w: 700 }));
    const vx = LX + textWidth('Depotwert', 20, { weight: 700 }) + 14;
    o.push(T(vx, y + 36, eur(d.equity), { size: 34, w: 700, fam: 'Inter Display' }));
    o.push(T(LRX, y + 34, fit(`Bar ${eur(d.cash)} · Saison ${pct(d.ret, 1)}`, 20, LRX - vx - textWidth(eur(d.equity), 34, { family: 'Inter Display', weight: 700 }) - 24, { weight: 600 }), { size: 20, w: 600, a: 'end' }));
    y += 50;
  }
  if (!d.rows.length) { o.push(T(LX, y + 40, 'Keine Positionen – das Depot besteht nur aus Bargeld.', { size: 22, w: 600 })); return o.join(''); }
  // Spalten (rechtsbündig); Groß/Sehr groß ohne Einstand und Anteil
  const cols = big
    ? [['STÜCK', 280], ['KURS', 460], ['G/V €', 620], ['G/V %', LRX]]
    : [['STÜCK', 215], ['EINSTAND', 325], ['KURS', 445], ['ANTEIL', 524], ['G/V €', 634], ['G/V %', LRX]];
  y += 24;
  o.push(T(LX, y, 'WERT', { size: 17, w: 700, ls: 0.4 }));
  for (const [h, x] of cols) o.push(T(x, y, h, { size: 17, w: 700, ls: 0.4, a: 'end' }));
  y += 8;
  const fs = big ? (minFont() >= 24 ? 28 : 24) : 22;
  const rowH = fs + 26;
  for (const [i, it] of d.rows.entries()) {
    if (y + rowH > BODY_BOTTOM) break;
    o.push(Ln(LX, y, LRX, y, i ? L : D, i ? 1.5 : 2));
    const b = y + rowH / 2 + fs * 0.36;
    o.push(T(LX, b, it.sym, { size: fs + 2, w: 700 }));
    if (it.short) o.push(badge(LX + textWidth(it.sym, fs + 2, { weight: 700 }) + 8, b - effSize(12) - 1, 'Short').svg);
    const v = big
      ? [num(Math.abs(it.qty), 0), money(it.px, it.unit), `${sgn(it.eur, 0)} €`]
      : [num(Math.abs(it.qty), 0), num(it.cost, 2), money(it.px, it.unit), `${num(it.w * 100, 0)} %`, `${sgn(it.eur, 0)} €`];
    v.forEach((t, k) => o.push(T(cols[k][1], b, t, { size: fs, w: k === v.length - 1 ? 700 : 600, a: 'end' })));
    o.push(it.ch === null ? T(LRX, b, '–', { size: fs, a: 'end' }) : delta(LRX, b, it.ch, pct(it.ch, 1), fs, { a: 'end', w: 700 }).svg);
    y += rowH;
  }
  o.push(Ln(LX, y, LRX, y, D, 2));
  const hint = partHint(d.part, d.tail?.n ?? 0, 'weitere Positionen');
  if (hint && y + 30 <= BODY_BOTTOM) o.push(T(LX, y + 28, hint, { size: 19, w: 600 }));
  return o.join('');
}

// ---------------------------------------------------------------- Merkliste
function watchBody(d, y0) {
  const o = [];
  const big = minFont() >= 20;
  let y = y0;
  if (!d.items.length) { o.push(T(LX, y + 50, 'Merkliste ist leer – im Spiel unter Handel den Stern antippen.', { size: 22, w: 600 })); return o.join(''); }
  headPair(o, y + 22, d.note, d.part?.n > 1 ? `${d.from}–${d.from + d.items.length - 1} von ${d.total}` : `${d.total} Werte`, { x0: LX, x1: LRX });
  y += 32;
  const fs = big ? (minFont() >= 24 ? 28 : 24) : 22;
  const rowH = fs + 30;
  const SX = big ? 210 : 400, SW = big ? 130 : 110;   // Tagesverlauf
  const shade = shadeOf(d, null);
  for (const [i, it] of d.items.entries()) {
    if (y + rowH > BODY_BOTTOM) break;
    o.push(Ln(LX, y, LRX, y, i ? L : D, i ? 1.5 : 2));
    const b = y + rowH / 2 + fs * 0.36;
    o.push(T(LX, b, it.sym, { size: fs + 2, w: 700 }));
    if (!big) o.push(T(LX + 110, b, fit(it.name, 19, SX - LX - 124 - (it.held ? outlineBadge(0, 0, it.held).w + 8 : 0)), { size: 19 }));
    if (it.line?.length >= 2) {
      const vals = it.ref !== null ? [...it.line, it.ref] : it.line;
      let lo = Math.min(...vals), hi = Math.max(...vals);
      if (hi - lo < hi * 0.002) { lo -= hi * 0.001 || 0.01; hi += hi * 0.001 || 0.01; }
      const ly = (v) => y + 8 + (1 - (v - lo) / (hi - lo)) * (rowH - 16);
      const pts = it.line.map((v, k) => `${(SX + (k / (it.line.length - 1)) * SW).toFixed(1)},${ly(v).toFixed(1)}`);
      if (shade && it.ref !== null) o.push(Ln(SX, ly(it.ref).toFixed(1), SX + SW, ly(it.ref).toFixed(1), D, 1.2, '3 4'));
      o.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${K}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`);
    }
    const dl = it.ch === null ? { svg: T(LRX, b, '–', { size: fs, a: 'end' }), w: textWidth('–', fs) } : it.tag && flat(it.ch) ? { svg: '', w: 0 } : delta(LRX, b, it.ch, pct(it.ch), fs, { a: 'end' });
    o.push(dl.svg);
    const px = money(it.px, it.unit);
    o.push(T(LRX - Math.max(dl.w, textWidth('+00,00 %', fs, { weight: 700 })) - 28, b, px, { size: fs + 2, w: 700, a: 'end' }));
    if (it.held && !big) o.push(outlineBadge(SX - 12, y + (rowH - effSize(12) - 4) / 2, it.held).svg);
    y += rowH;
  }
  o.push(Ln(LX, y, LRX, y, D, 2));
  const hint = partHint(d.part, d.more, 'weitere auf der Merkliste');
  if (hint && y + 30 <= BODY_BOTTOM) o.push(T(LX, y + 28, hint, { size: 19, w: 600 }));
  return o.join('');
}

// ---------------------------------------------------------------- Kurse (2 × 2 Kursbilder)
function kurseBody(d, y0) {
  const o = [];
  if (!d.items.length) { o.push(T(LX, y0 + 50, 'Noch keine Werte im Depot oder auf der Merkliste.', { size: 22, w: 600 })); return o.join(''); }
  o.push(T(LX, y0 + 20, fit(d.span, 17, LCW, { weight: 600 }), { size: 17, w: 600 }));
  const top = y0 + 30, gap = 24;
  const cw = (LCW - gap) / 2, chH = (BODY_BOTTOM - top - 8) / 2;
  d.items.slice(0, 4).forEach((it, i) => {
    const x = LX + (i % 2) * (cw + gap), y = top + Math.floor(i / 2) * (chH + 8);
    o.push(Ln(x, y, x + cw, y, K, 1.5));
    o.push(T(x, y + 28, it.sym, { size: 24, w: 700 }));
    const dl = it.ch === null || (it.tag && flat(it.ch)) ? { svg: '', w: 0 } : delta(x + cw, y + 28, it.ch, pct(it.ch), 20, { a: 'end' });
    o.push(dl.svg);
    o.push(T(x + cw - dl.w - 14, y + 28, money(it.px, it.unit), { size: 22, w: 700, a: 'end' }));
    o.push(chartSvg(it.chart, x, y + 38, cw, chH - 42, { fill: shadeOf(d), unit: it.unit, gap: it.gap, size: 17 }));
  });
  return o.join('');
}

// ---------------------------------------------------------------- Termine
function termineBody(d, y0) {
  const o = [];
  let y = y0;
  if (!d.groups.length) { o.push(T(LX, y + 50, 'In den nächsten sieben Tagen stehen keine Termine an.', { size: 22, w: 600 })); return o.join(''); }
  const fs = Math.max(20, minFont());
  const rowH = fs + 16;
  let shown = 0;
  const total = d.groups.reduce((a, g) => a + g.total, 0);
  for (const gr of d.groups) {
    if (y + 30 + rowH > BODY_BOTTOM) break;
    y += 22;
    headPair(o, y, gr.label, `${gr.total} ${gr.total === 1 ? 'Termin' : 'Termine'}`, { x0: LX, x1: LRX });
    y += 8;
    const tw = Math.max(...gr.items.map((x) => textWidth(x.when, fs, { weight: 700 })), 0) + 16;
    for (const [n, it] of gr.items.entries()) {
      if (y + rowH + 26 > BODY_BOTTOM) break;
      o.push(Ln(LX, y, LRX, y, n ? L : D, 1.5));
      const b = y + rowH / 2 + fs * 0.36;
      if (it.when) o.push(T(LX, b, it.when, { size: fs, w: 700 }));
      let rw = 0;
      if (it.mark) { const ob = outlineBadge(LRX, y + (rowH - effSize(12) - 4) / 2, it.mark); o.push(ob.svg); rw = ob.w + 12; }
      else if (it.tag) { rw = textWidth(it.tag, 18, { weight: 600 }) + 12; o.push(T(LRX, b, it.tag, { size: 18, w: 600, a: 'end' })); }
      o.push(T(LX + tw, b, fit(it.title, fs, LCW - tw - rw, { weight: it.mark ? 700 : 400 }), { size: fs, w: it.mark ? 700 : 400 }));
      y += rowH;
      shown++;
    }
    o.push(Ln(LX, y, LRX, y, D, 1.5));
  }
  if (total > shown && y + 28 <= BODY_BOTTOM) o.push(T(LX, y + 26, `+${total - shown} weitere Termine im Spiel`, { size: 19, w: 600 }));
  return o.join('');
}

const BODY = {
  depotdetail: depotBody, merkliste: watchBody, kurse: kurseBody, termine: termineBody,
  ...Object.fromEntries(['karte', 'saison', 'freunde', 'begriff'].map((id) => [id, (d, y0) => ZUSATZ_PAGES[id].land(d, { x0: LX, x1: LRX, top: y0, bottom: BODY_BOTTOM })])),
  bilder: (d, y) => bilderBody(d, y),
};

/** Querformat-Bild einer Tabellenseite (m.land gesetzt, pages.js pageSvg) */
export function landSvg(m, stand) {
  return withEdges(LX - 4, LRX + 4, () => {
    const right = fit(RIGHT[m.id](m.data), 20, 330, { weight: 600 });
    const rw = textWidth(right, 20, { weight: 600 });
    const head = minFont() >= 20 ? m.head : `WiBoSim · ${m.head}`;
    const o = [];
    let y = bandLine(o, m.band, BODY_TOP);
    o.push(BODY[m.id](m.data, y));
    const f = m.foot ?? {};
    const inner = `${R(0, 0, LW, LH, { fill: WH })}${T(LX, 40, fit(head, 20, LCW - rw - 20, { weight: 700 }), { size: 20, w: 700 })}${T(LRX, 40, right, { size: 20, w: 600, a: 'end' })}${Ln(LX, 52, LRX, 52, K, 2)}`
      + `<defs><clipPath id="ek-land"><rect x="0" y="${BODY_TOP}" width="${LW}" height="${BODY_BOTTOM + 8 - BODY_TOP}"/></clipPath></defs><g clip-path="url(#ek-land)">${o.join('')}</g>`
      + `${Ln(LX, BODY_BOTTOM + 10, LRX, BODY_BOTTOM + 10, D, 1)}${footSvg(f, stand, LX, LRX, FOOT_BASE)}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${R(0, 0, W, H, { fill: WH })}<g transform="${landTransform(m.land)}">${inner}</g></svg>`;
  });
}
