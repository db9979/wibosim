// Zwei weitere Seiten des E-Ink-Infomonitors (eink/pages.js zeichnet Rahmen, Band und Fußzeile):
//   boersennews  Börsennachrichten: nur börsenrelevante Meldungen der letzten 24 Stunden, eigene Werte zuerst
//   chef         Chefbüro: die eigene Spielerfirma für Gründer und Mitgründer – nur sichtbar, solange es eine gibt
//
// Grundsätze wie in pages.js und livepages.js: Spieldaten aus Wiborien; die Börsennachrichten zeigen zusätzlich echte Meldungen
// aus den Nachrichtenfeeds, sofern sie eine Kurswirkung haben (mit Region und abgeschwächt nach Übertragung auf Wiborien). Das Modell
// enthält alles, was auf dem Bild steht, und bleibt bei unveränderten Daten gleich (Hash = ETag). Keine laufenden Uhrzeiten
// oder Countdowns: Meldungen tragen ihre feste Uhrzeit, Fristen zählen in Handelstagen. Kursveränderungen stehen unter
// `ch` bzw. `change` (devices.js: erst ab 0,1 Prozentpunkten wesentlich). Fehlt ein Wert, fällt die Kachel weg.
import { textWidth, fit, wrap } from './fontmetrics.js';
import { dayChangePct } from '../offex.js';
import { newsCat } from '../../public/js/newscat.js';
import { TOPICS } from '../newsanalysis.js';
import { SECTORS } from '../world.js';
import { chefModel, chefBody } from './chefpage.js';
import { firstFit, badge, outlineBadge } from './livepages.js';
import { newsRef, sceneArtOn } from './sceneart.js';
import {
  K, D, L, WH, PX, RX, CW, num, sgn, pct, when, sameDay, heldSet, T, R, Ln, delta, marketStatus, lh,
} from './pages.js';

export const BIZ_PAGE_IDS = ['boersennews', 'chef'];

const p2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const HOUR = 3_600_000;

// ================================================================ Börsennachrichten
/** Zeitraum der Seite */
export const BN_HOURS = 24;
/** Schild je Rubrik (newscat.js) */
const BN_TAG = {
  unternehmen: 'Unternehmen', zentralbank: 'Zinsen', konjunktur: 'Makro', energie: 'Rohstoffe', rating: 'Rating', krypto: 'Krypto',
  boerse: 'Börse', politik: 'Politik', welt: 'Welt', spielwelt: 'Wiborien',
};
/** Rubriken, die immer börsenrelevant sind (Börse nur mit betroffenem Wert) */
const CORE = new Set(['unternehmen', 'zentralbank', 'konjunktur', 'energie', 'rating', 'krypto', 'boerse']);
const adhocOf = (n) => /Ad-hoc/i.test(String(n.source ?? '')) || /^corp-adhoc-/.test(String(n.id ?? ''));
const sentOf = (n) => (Number.isFinite(n.sentiment) ? n.sentiment : 0);
const topicsOf = (n) => Object.entries(n.analysis?.topics ?? {}).filter(([k, v]) => TOPICS[k] && Number.isFinite(v) && Math.abs(v) >= 0.1);

/** betroffene Werte einer Meldung (Kürzel, das Symbol zuerst), nur gelistete */
function symsOf(g, n) {
  const out = [];
  for (const sym of [n.symbol, ...(Array.isArray(n.affected) ? n.affected : [])]) {
    if (typeof sym !== 'string' || out.includes(sym)) continue;
    const s = g.stocks?.get(sym);
    if (s && !s.delisted) out.push(sym);
  }
  return out;
}
/** Region echter Meldungen (newsanalysis.js toHome) → Schild */
const REGION_TAG = { inland: 'Inland', europa: 'Nachbarn', usa: 'Übersee', asien: 'Fernost', welt: 'Weltmarkt' };
const realOf = (n) => n?.real === true;
/** Wirkung einer echten Meldung auf Wiborien: Stimmung mal Übertragungsfaktor (fehlt er, voll) */
const homeOf = (n) => (realOf(n) && Number.isFinite(n.analysis?.home) ? Math.max(0, Math.min(1, n.analysis.home)) : 1);
/** börsenrelevant: Kernrubriken, sonst nur mit Stimmung, Themen oder betroffenen Werten; Redaktion nie. Echte Feed-Meldungen
 * nur mit spürbarer Wirkung auf Wiborien (Stimmung nach Übertragung oder Themen) */
export function marketRelevant(g, n) {
  if (!n || !n.title || !Number.isFinite(n.ts)) return false;
  if (realOf(n)) {
    if (n.analysis?.relevant === false) return false;
    return Math.abs(sentOf(n)) * homeOf(n) >= 0.08 || topicsOf(n).length > 0 || symsOf(g, n).length > 0;
  }
  const cat = newsCat(n);
  if (cat === 'redaktion') return false;
  const syms = symsOf(g, n);
  if (adhocOf(n)) return true;
  if (CORE.has(cat)) return cat !== 'boerse' || syms.length > 0;
  return Math.abs(sentOf(n)) >= 0.05 || topicsOf(n).length > 0 || syms.length > 0;
}
/** Themen der Auswertung mit Richtung (+ = „mehr davon“, newsanalysis.js) */
const TOPIC_DIR = {
  oil: ['Ölpreis steigt', 'Ölpreis fällt'], gas: ['Gaspreis steigt', 'Gaspreis fällt'], rates: ['Zinsen steigen', 'Zinsen sinken'],
  inflation: ['Inflation steigt', 'Inflation sinkt'], usd: ['Dollar stärker', 'Dollar schwächer'], gold: ['Goldpreis steigt', 'Goldpreis fällt'],
  risk: ['Krisenrisiko steigt', 'Krisenrisiko sinkt'], tariffs: ['mehr Zölle', 'weniger Zölle'], labor: ['Arbeitsmarkt besser', 'Arbeitsmarkt schwächer'],
  growth: ['Konjunktur besser', 'Konjunktur schwächer'], crypto: ['Krypto steigt', 'Krypto fällt'], supply: ['Lieferketten gestört', 'Lieferketten entspannt'],
};
/** Einzeiler zur Wirkung: Stimmung, Themen mit Richtung, Branchen */
function effectOf(n) {
  const s = sentOf(n) * homeOf(n);
  const real = realOf(n), abroad = real && (n.analysis?.region ?? 'inland') !== 'inland';
  const parts = [];
  if (Math.abs(s) >= 0.05) parts.push(`Stimmung ${s > 0 ? 'positiv' : 'negativ'}${Math.abs(s) >= 0.6 ? ' (stark)' : ''}`);
  for (const [k, v] of topicsOf(n).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2)) {
    const t = TOPIC_DIR[k]?.[v > 0 ? 0 : 1] ?? TOPICS[k];
    parts.push(abroad && k === 'growth' ? `Welt${t.charAt(0).toLowerCase()}${t.slice(1)}` : t);
  }
  if (real && homeOf(n) < 0.95) parts.push(`Wirkung auf Wiborien ${Math.round(homeOf(n) * 100)} %`);
  if (real && n.source) parts.push(String(n.source).slice(0, 30));
  const secs = (n.sectors ?? []).map((x) => SECTORS[x]?.name).filter(Boolean);
  if (secs.length) parts.push(secs.length > 2 ? `${secs.slice(0, 2).join(', ')} u. a.` : secs.join(', '));
  else if (!n.symbol && Math.abs(s) >= 0.05) parts.push('Gesamtmarkt');
  return parts.join(' · ');
}

/** Börsennachrichten: Marktlage (Index, Phase, Stimmung der Meldungen heute) und die wichtigsten Meldungen */
function newsBoardModel(g, p, now) {
  const tz = g.cfg.timezone;
  const held = heldSet(g, p);
  const watch = new Set((p.watch ?? []).filter((x) => typeof x === 'string'));
  const all = (g.news ?? []).filter((n) => n && Number.isFinite(n.ts) && n.ts <= now + 60_000 && now - n.ts < BN_HOURS * HOUR).slice(0, 100)
    .filter((n) => marketRelevant(g, n));
  const today = all.filter((n) => sameDay(n.ts, now, tz));
  const pos = today.filter((n) => sentOf(n) * homeOf(n) >= 0.05).length, neg = today.filter((n) => sentOf(n) * homeOf(n) <= -0.05).length;
  const rows = all.map((n, i) => {
    const syms = symsOf(g, n);
    const mineD = syms.some((x) => held.has(x)), mineW = !mineD && syms.some((x) => watch.has(x));
    const strength = Math.max(Math.abs(sentOf(n)) * homeOf(n), adhocOf(n) ? 0.5 : 0, Math.min(1, n.analysis?.strength ?? 0) * 0.5 * homeOf(n));
    return { n, i, syms, mine: mineD ? 2 : mineW ? 1 : 0, strength: Math.round(strength * 10) / 10 };
  }).sort((a, b) => b.mine - a.mine || b.strength - a.strength || b.n.ts - a.n.ts || a.i - b.i);
  const items = rows.slice(0, 8).map(({ n, syms, mine }) => {
    const order = [...syms.filter((x) => held.has(x)), ...syms.filter((x) => !held.has(x) && watch.has(x)), ...syms.filter((x) => !held.has(x) && !watch.has(x))];
    return {
      when: when(n.ts, now, tz), tag: realOf(n) ? REGION_TAG[n.analysis?.region] ?? 'Welt' : adhocOf(n) ? 'Ad-hoc' : BN_TAG[newsCat(n)] ?? 'Wiborien', title: String(n.title).slice(0, 160),
      syms: order.slice(0, 3).map((sym) => ({ sym, ch: p2(dayChangePct(g.stocks.get(sym))) })),
      effect: effectOf(n).slice(0, 120), mark: mine === 2 ? 'Depot' : mine === 1 ? 'Merkliste' : '',
      // Szenenbild der Meldung für die Unterseite (sceneart.js; nur die Kennung des Plans, das Bild kommt erst dort)
      ...(sceneArtOn() ? { scene: newsRef(g, n) } : {}),
    };
  });
  let idx = null;
  try {
    const i = g.indices?.view?.().find((x) => x.id === 'WIBO10');
    const value = i?.value ?? g.index().value, change = i?.change ?? g.index().change;
    if (Number.isFinite(value)) idx = { value: Math.round(value), change: p2(change) };
  } catch { idx = null; }
  return { status: marketStatus(g, now), idx, pos, neg, total: all.length, items };
}

function svgNewsBoard(d, B) {
  const o = [];
  // Marktlage: Index mit Veränderung, Phase, Stimmung der Meldungen heute
  let y = 64;
  o.push(R(PX, y, CW, 64, { fill: L, r: 10 }));
  const iw = d.idx ? textWidth(`WIBO-10 ${num(d.idx.value, 0)}`, 21, { weight: 700 }) : 0;
  if (d.idx) {
    o.push(T(PX + 14, y + 28, `WIBO-10 ${num(d.idx.value, 0)}`, { size: 21, w: 700 }));
    o.push(delta(PX + 14 + iw + 12, y + 28, d.idx.change, pct(d.idx.change), 19, { w: 700 }).svg);
  } else o.push(T(PX + 14, y + 28, 'Marktlage', { size: 21, w: 700 }));
  o.push(T(PX + 14, y + 52, fit(d.status, 16, CW - 28 - textWidth('Meldungen heute', 15) - 14, { weight: 600 }), { size: 16, w: 600, c: D }));
  // rechts: heute positiv / negativ
  const cx = RX - 14;
  const negTxt = String(d.neg), posTxt = String(d.pos);
  const nw = textWidth(negTxt, 21, { weight: 700 }), pw = textWidth(posTxt, 21, { weight: 700 });
  let x = cx - nw;
  o.push(T(x, y + 28, negTxt, { size: 21, w: 700 }));
  x -= 19; o.push(`<path d="M${x} ${y + 13} L${x + 15} ${y + 13} L${x + 7.5} ${y + 25} Z" fill="${K}"/>`);
  x -= 14 + pw;
  o.push(T(x, y + 28, posTxt, { size: 21, w: 700 }));
  x -= 19; o.push(`<path d="M${x} ${y + 25} L${x + 15} ${y + 25} L${x + 7.5} ${y + 13} Z" fill="${K}"/>`);
  o.push(T(cx, y + 52, 'Meldungen heute', { size: 15, c: D, a: 'end' }));
  y += 64 + 14;
  if (!d.items.length) {
    const ls = wrap(`In den letzten ${BN_HOURS} Stunden gab es keine börsenrelevanten Meldungen. Hier erscheinen Unternehmensmeldungen, Ad-hoc, Konjunktur, Zinsen, Rohstoffe und Ereignisse mit Wirkung auf die Kurse – deine Werte zuerst.`, 18, CW - 40, 6);
    const h = Math.min(B - y, 76 + ls.length * lh(18, 24));
    o.push(R(PX + 1, y + 1, CW - 2, h, { stroke: D, sw: 2, r: 14 }));
    o.push(T(PX + 20, y + 46, 'Ruhige Lage', { size: 26, w: 700, fam: 'Inter Display' }));
    ls.forEach((l, i) => { if (y + 80 + i * 24 < y + h - 6) o.push(T(PX + 20, y + 80 + i * lh(18, 24), l, { size: 18, c: D })); });
    return o.join('');
  }
  // Meldungen: so viele, wie ruhig hineinpassen; darunter „+N weitere“
  const MORE_H = 30;
  let shown = 0;
  for (const it of d.items) {
    const lines = wrap(it.title, 20, CW, 2, { weight: 700 });
    const h = 12 + 22 + 8 + lines.length * lh(20, 25) + (it.syms.length ? 26 : 0) + (it.effect ? 21 : 0) + 8;
    const rest = d.total - shown - 1;
    if (y + h + (rest > 0 ? MORE_H : 0) > B) break;
    o.push(Ln(PX, y, RX, y, shown ? D : K, shown ? 1 : 2));
    let yy = y + 12;
    // Kopf: Uhrzeit, Schild, rechts Depot/Merkliste
    const tw = textWidth(it.when, 16, { weight: 700 });
    o.push(T(PX, yy + 17, it.when, { size: 16, w: 700 }));
    o.push(badge(PX + tw + 10, yy, it.tag, 12).svg);
    if (it.mark) {
      o.push(outlineBadge(RX, yy - 1, it.mark).svg);
    }
    yy += 22 + 8;
    lines.forEach((l, i) => o.push(T(PX, yy + 18 + i * lh(20, 25), l, { size: 20, w: 700 })));
    yy += lines.length * lh(20, 25);
    if (it.syms.length) {
      let sx = PX;
      for (const s of it.syms) {
        const sw = textWidth(s.sym, 17, { weight: 700 });
        const dt = s.ch === null ? null : delta(0, 0, s.ch, pct(s.ch, 1), 17, { w: 600 });
        const need = sw + 8 + (dt ? dt.w : 0);
        if (sx + need > RX) break;
        o.push(T(sx, yy + 20, s.sym, { size: 17, w: 700 }));
        if (dt) o.push(delta(sx + sw + 8, yy + 20, s.ch, pct(s.ch, 1), 17, { w: 600 }).svg);
        sx += need + 22;
      }
      yy += 26;
    }
    if (it.effect) { o.push(T(PX, yy + 17, fit(it.effect, 15, CW), { size: 15, c: D })); yy += 21; }
    y += h;
    shown++;
  }
  o.push(Ln(PX, y, RX, y, D, 1));
  // Restplatz: weitere Meldungen knapp als eine Zeile (Uhrzeit, Überschrift)
  let compact = 0;
  for (const it of d.items.slice(shown)) {
    if (y + 26 + (d.total - shown - compact - 1 > 0 ? MORE_H : 0) > B) break;
    const tw = textWidth(it.when, 15, { weight: 700 }) + 10;
    o.push(T(PX, y + 21, it.when, { size: 15, w: 700, c: D }));
    o.push(T(PX + tw, y + 21, fit(it.title, 16, CW - tw, { weight: 600 }), { size: 16, w: 600 }));
    y += 26;
    compact++;
  }
  if (compact) { y += 4; o.push(Ln(PX, y, RX, y, D, 1)); }
  shown += compact;
  const more = d.total - shown;
  if (more > 0 && y + 24 <= B) o.push(T(PX, y + 22, `+${more} weitere ${more === 1 ? 'Meldung' : 'Meldungen'} (letzte ${BN_HOURS} Stunden)`, { size: 15, c: D }));
  return o.join('');
}

// ================================================================ Schnittstelle für pages.js
/** Chefbüro nur, solange der Spieler an einer aktiven Firma beteiligt ist */
export function chefVisible(g, p) {
  try { return !!g.firm?.firmOf?.(p.id); } catch { return false; }
}
export function bizModel(g, p, id, now, ctx = {}) {
  return id === 'boersennews' ? newsBoardModel(g, p, now) : chefModel(g, p, ctx);
}
export const BIZ_RIGHT = {
  boersennews: (d) => (d.total ? `${d.total} Meldung${d.total === 1 ? '' : 'en'} · 24 Std.` : 'letzte 24 Std.'),
  chef: (d) => (d.firm ? d.firm.role : `Handelstag ${d.day}`),   // Gründungstag bzw. Börsengang stehen unter dem Namen
};
/** Inhalt je Seite; B = untere Kante des freien Bereichs, höchstens CONTENT_BOTTOM (Platz für den Update-Hinweis der Fußzeile) */
export const CONTENT_BOTTOM = 724;
export const BIZ_BODY = {
  boersennews: (d, B) => svgNewsBoard(d, Math.min(B, CONTENT_BOTTOM)),
  chef: (d, B) => chefBody(d, Math.min(B, CONTENT_BOTTOM)),
};
