// Zwei weitere Seiten des E-Ink-Infomonitors (eink/pages.js zeichnet Rahmen, Band und Fußzeile):
//   boersennews  Börsennachrichten: nur börsenrelevante Meldungen der letzten 24 Stunden, eigene Werte zuerst
//   chef         Chefbüro: die eigene Spielerfirma für Gründer und Mitgründer – nur sichtbar, solange es eine gibt
//
// Grundsätze wie in pages.js und livepages.js: Spieldaten aus Wiborien; die Börsennachrichten zeigen zusätzlich echte Meldungen
// aus den Nachrichtenfeeds, sofern sie eine Kurswirkung haben (mit Region und abgeschwächt nach Übertragung auf Wiborien). Das Modell
// enthält alles, was auf dem Bild steht, und bleibt bei unveränderten Daten gleich (Hash = ETag). Keine laufenden Uhrzeiten
// oder Countdowns: Meldungen tragen ihre feste Uhrzeit, Fristen zählen in Handelstagen. Kursveränderungen stehen unter
// `ch` bzw. `change` (devices.js: erst ab 0,1 Prozentpunkten wesentlich). Fehlt ein Wert, fällt die Kachel weg.
import { stakeTotal } from '../firmvalue.js';
import { textWidth, fit, wrap } from './fontmetrics.js';
import { dayChangePct } from '../offex.js';
import { newsCat } from '../../public/js/newscat.js';
import { TOPICS } from '../newsanalysis.js';
import { SECTORS } from '../world.js';
import { RATINGS, N_CCC } from '../ratings.js';
import { KEY_ROLES, STAGES } from '../firmrules.js';
import { firstFit, badge, outlineBadge } from './livepages.js';
import { newsRef, sceneArtOn } from './sceneart.js';
import { effSize } from './textstyle.js';
import {
  K, D, L, WH, PX, RX, CW, num, sgn, pct, when, sameDay, heldSet, T, R, Ln, delta, bar, marketStatus, lh,
} from './pages.js';

export const BIZ_PAGE_IDS = ['boersennews', 'chef'];

const p2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const HOUR = 3_600_000;
const mio = (x) => (!Number.isFinite(x) ? '–' : Math.abs(x) >= 1e9 ? `${num(x / 1e9, 1)} Mrd. €` : Math.abs(x) >= 1e6 ? `${num(x / 1e6, 1)} Mio. €` : Math.abs(x) >= 1e4 ? `${num(x / 1e3, 0)} Tsd. €` : `${num(x, 0)} €`);
/** Betrag knapp ohne €: „53 Mio.“, „1,2 Mio.“, „840 Tsd.“ */
const short = (x) => (Math.abs(x) >= 1e9 ? `${num(x / 1e9, 1)} Mrd.` : Math.abs(x) >= 1e7 ? `${num(x / 1e6, 0)} Mio.` : Math.abs(x) >= 1e6 ? `${num(x / 1e6, 1)} Mio.` : Math.abs(x) >= 1e3 ? `${num(x / 1e3, 0)} Tsd.` : num(x, 0));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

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

// ================================================================ Chefbüro (Meine Firma)
const STATUS_TXT = { startup: 'Start-up', ipo: 'im Börsengang', listed: 'börsennotiert' };
const ROLE_TXT = { founder: 'Gründer', cofounder: 'Mitgründer' };
const dayTxt = (n) => (n <= 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} Tagen`);

/** Ohne Firma: was das Spiel für die Gründung verlangt (firm.canFound, gleiche Texte wie im Spiel) */
function noFirm(g, p) {
  let why = [];
  try { why = g.firm?.canFound?.(p) ?? ['Firmen sind auf diesem Server nicht verfügbar']; } catch { why = []; }
  let level = null;
  try { level = g.unl?.lockOf?.(p, 'firm')?.req?.level ?? null; } catch { level = null; }
  let invites = [];
  try { invites = (g.firm?.active?.() ?? []).filter((x) => (x.invites ?? []).some((i) => i.pid === p.id)).map((x) => String(x.name).slice(0, 40)).slice(0, 2); } catch { invites = []; }
  // die Stufe steht schon in der Überschrift; das Mindestkapital gilt immer (firm.canFound)
  const cap = Number(g.firm?.cfg?.firmMinCapital ?? g.cfg?.firmMinCapital ?? 25_000);
  const capPct = Number(g.firm?.cfg?.firmMaxCapitalPct ?? g.cfg?.firmMaxCapitalPct ?? 50);
  return {
    why: why.filter((x) => !(level && /Stufe/.test(x))).map((x) => String(x).slice(0, 140)).slice(0, 4), level, invites,
    cap: Number.isFinite(cap) && !why.some((x) => /Mindestkapital/.test(x)) ? `Startkapital mindestens ${num(cap, 0)} € (frei verfügbar, höchstens ${num(capPct, 0)} % deines Depotwerts)` : '',
  };
}

/** Chefbüro: Status, Kurs, Kennzahlen, Projekte, Termine und Entscheidungen, Besetzung, Warnung */
function chefModel(g, p) {
  const out = { day: g.day, firm: null, none: null };
  let pf = null;
  try { pf = g.firm?.firmOf?.(p.id) ?? null; } catch { pf = null; }
  if (!pf) { out.none = noFirm(g, p); return out; }
  const F = g.firm;
  const s = F.stockOf(pf);
  const f = s?.fund;
  const listed = pf.status === 'listed' && s && !s.delisted;
  const me = pf.holders?.[p.id];
  const isFounder = pf.owner === p.id;
  // Kurs (nur notiert)
  let quote = null;
  if (listed) {
    quote = { px: p2(s.last), ch: p2(dayChangePct(s)), mcap: Math.round(s.last * s.shares), own: me && s.shares ? Math.round((me.shares / s.shares) * 1000) / 10 : null, value: me ? Math.round(F.stakeValue(pf, p.id)) : null };
  } else {
    // vor dem Börsengang: der Wert, der auch im Depot zählt (firmvalue.js), nicht der geschätzte Börsenwert
    let val = null;
    try { val = stakeTotal(F, pf, s); } catch { val = null; }
    quote = { px: null, ch: null, mcap: null, val: Number.isFinite(val) ? Math.round(val) : null, own: me && s?.shares ? Math.round((me.shares / s.shares) * 1000) / 10 : null, value: me ? Math.round(F.stakeValue(pf, p.id)) : null };
  }
  // Kennzahlen (Kacheln): nur, was das Spiel hat
  const tiles = [];
  const qs = f?.quarters ?? [];
  const q1 = qs.at(-1), q0 = qs.at(-2);
  // Umsatz steht in den Quartalszahlen in Mio. € (wie im Spiel), Ergebnis und Kasse in €
  if (Number.isFinite(q1?.revenue)) {
    const rev = q1.revenue * 1e6;
    const rc = Number.isFinite(q0?.revenue) && q0.revenue > 0 ? Math.round((q1.revenue / q0.revenue - 1) * 100) : null;
    tiles.push({ k: `Umsatz ${q1.label ?? 'Quartal'}`.slice(0, 22), v: mio(rev), s: rc === null ? 'erstes Quartal' : `${sgn(rc, 0)} % zum Vorq.`, d: rc ?? 0 });
    let op = null;
    try { op = F.quarterOp(pf, s, q1); } catch { op = null; }
    if (Number.isFinite(op)) tiles.push({ k: 'Ergebnis', v: mio(op), s: rev > 0 ? `Marge ${num((op / rev) * 100, 1)} %` : '', d: 0 });
  }
  // offene Punkte, Termine, Kasse und Warnungen wie unter „Meine Firma“ (firm.chefInfo → firminfo.js)
  let info = null;
  try { info = s?.fund ? F.chefInfo(pf, p) : null; } catch { info = null; }
  const cash = info?.cash ?? null;
  if (cash && Number.isFinite(cash.now)) {
    const dc = Number.isFinite(cash.since) ? cash.now - cash.since : null;
    tiles.push({ k: 'Kasse', v: mio(cash.now), s: dc === null ? '' : `${dc >= 0 ? '+' : '−'}${short(Math.abs(dc))} im Q.`, d: 0 });
  }
  const rn = f?.cr && Number.isFinite(f.cr.n) ? f.cr.n : null;
  if (rn !== null) tiles.push({ k: 'Bonität', v: RATINGS[rn] ?? '–', s: f.cr.outlook ? `${String(f.cr.outlook).charAt(0).toUpperCase()}${String(f.cr.outlook).slice(1)}` : '', d: 0 });
  else if (Number.isFinite(f?.bs?.debt) && f.bs.debt > 0) tiles.push({ k: 'Schulden', v: mio(f.bs.debt), s: '', d: 0 });
  if (Number.isFinite(s?.employees)) {
    const mood = pf.staff?.mood;
    tiles.push({ k: 'Mitarbeiter', v: num(s.employees, 0), s: Number.isFinite(mood) ? `Stimmung ${Math.round(mood)}` : `${plural((pf.sites ?? []).length || 1, 'Standort', 'Standorte')}`, d: 0 });
  }
  if (Number.isFinite(pf.trust) && tiles.length < 6) tiles.push({ k: 'Vertrauen', v: `${Math.round(pf.trust * 100)}/100`, s: pf.misses ? `${pf.misses}× verfehlt` : 'nie verfehlt', d: 0 });
  // Projekte: Stufe, Fortschritt (Stufen und Zeit in der laufenden Stufe), Handelstage bis zur Entscheidung
  const projects = (pf.projects ?? []).slice(0, 3).map((x) => {
    const st = STAGES[x.kind] ?? [];
    const n = Math.max(1, st.length);
    const a = Number.isFinite(x.stageStart) ? x.stageStart : g.day, e = Number.isFinite(x.stageEnd) ? x.stageEnd : null;
    const inStage = e !== null && e > a ? Math.max(0, Math.min(1, (g.day - a) / (e - a))) : 0;
    return {
      name: String(x.name ?? 'Projekt').slice(0, 40), stage: st[x.stage]?.label ?? '–', step: Math.min(n, (x.stage ?? 0) + 1), of: n,
      frac: Math.round((((x.stage ?? 0) + inStage) / n) * 100) / 100, left: e !== null ? Math.max(0, e - g.day) : null,
    };
  });
  // Entscheidungen (offene Punkte aus „Meine Firma“) und Termine
  const todos = (info?.todo ?? []).filter((t) => isFounder || t.founder === false);
  const cal = info?.cal ?? [];
  const warns = (info?.coach ?? []).filter((c) => c.level === 'warn');
  const decide = todos.filter((t) => t.level !== 'idea').slice(0, 3).map((t) => ({ title: String(t.title).slice(0, 90), in: Number.isFinite(t.due) ? Math.max(0, t.due - g.day) : null, warn: t.level === 'warn' }));
  // Termine ohne Doppelungen: die Krise steht schon bei den Entscheidungen, Projektstufen im Abschnitt Projekte
  const skip = new Set(['project', ...(decide.length && pf.crisis ? ['crisis'] : [])]);
  const decided = new Set(decide.map((t) => t.title));
  const dates = cal.filter((c) => Number.isFinite(c.in) && c.in >= 0 && !skip.has(c.kind) && !decided.has(c.title)).slice(0, Math.max(2, 5 - decide.length)).map((c) => ({ in: c.in, title: String(c.title).slice(0, 90), warn: c.level === 'warn' }));
  // Warnkasten: Krise mit Frist heute, Übernahmeangebot, Insolvenzgefahr, Kasse knapp, sonst dringende Frist heute
  const alerts = [];
  if (pf.crisis) { const left = pf.crisis.due - g.day; alerts.push({ title: left <= 0 ? 'Krisenfrist heute' : `Krise offen · ${dayTxt(left)}`, text: String(todos.find((t) => /^crisis-/.test(t.id))?.text ?? 'Ohne Entscheidung gilt die schlechteste Reaktion.').slice(0, 120) }); }
  const offer = todos.find((t) => /^offer-|^buyin$/.test(t.id));
  if (offer) alerts.push({ title: /Fusion/.test(offer.title) ? 'Fusionsangebot' : 'Übernahmeangebot', text: offer.title.slice(0, 90) });
  if (rn !== null && rn >= N_CCC) alerts.push({ title: 'Insolvenzgefahr', text: `Bonität ${RATINGS[rn]} – Ausfall droht. Schulden senken, Kapital nachschießen.` });
  else if (cash && cash.now < 0) alerts.push({ title: 'Kasse im Minus', text: 'Die Firmenkasse ist leer – Schulden steigen, die Bonität leidet.' });
  const cw = warns.find((c) => c.id === 'cash');
  if (cw) alerts.push({ title: 'Liquidität knapp', text: String(cw.title).slice(0, 90) });
  for (const t of todos) if (t.level === 'warn' && Number.isFinite(t.due) && t.due <= g.day && !alerts.some((a) => a.text === t.title)) alerts.push({ title: 'Frist heute', text: String(t.title).slice(0, 90) });
  // Besetzung: Gründergruppe und Vorstand (Schlüsselpersonen)
  const holders = Object.values(pf.holders ?? {}).map((h) => ({ name: String(h.name ?? '').slice(0, 24), role: ROLE_TXT[h.role] ?? '', pct: s?.shares ? Math.round((h.shares / s.shares) * 1000) / 10 : null }))
    .sort((a, b) => (b.role === 'Gründer') - (a.role === 'Gründer') || (b.pct ?? 0) - (a.pct ?? 0)).slice(0, 3);
  const keys = Object.keys(KEY_ROLES).map((r) => { const k = (pf.keys ?? []).find((y) => y.role === r); return k ? { role: KEY_ROLES[r].label, name: String(k.name ?? '').slice(0, 24) } : null; }).filter(Boolean);
  out.firm = {
    name: String(pf.name).slice(0, 60), symbol: pf.symbol, sector: SECTORS[pf.sector]?.name ?? '', status: STATUS_TXT[pf.status] ?? pf.status, listed: !!listed,
    since: listed && Number.isFinite(pf.ipoDay) ? `seit Handelstag ${pf.ipoDay}` : Number.isFinite(pf.foundedDay) ? `gegründet Handelstag ${pf.foundedDay}` : '',
    role: isFounder ? 'Gründer' : 'Mitgründer', quote, tiles: tiles.slice(0, 6), projects, decide, dates,
    alert: alerts[0] ?? null, alerts: alerts.length, holders, keys, keyMax: Object.keys(KEY_ROLES).length,
  };
  return out;
}

function svgChef(d, B) {
  const o = [];
  const f = d.firm;
  if (!f) {
    const n = d.none ?? { why: [], level: null, invites: [] };
    let y = 80;
    const head = n.level ? `Gründen ab Stufe ${n.level} (Voraussetzung)` : n.why.length ? 'Noch nicht möglich' : 'Du kannst gründen';
    const lines = [];
    for (const w of n.why) lines.push(...wrap(`– ${w}`, 18, CW - 40, 2));
    if (n.cap && n.level) lines.push(...wrap(`– ${n.cap}`, 18, CW - 40, 3));
    if (!n.why.length && !n.level) lines.push(...wrap('Alle Voraussetzungen sind erfüllt. Gründe im Spiel unter „Meine Firma“ dein eigenes Unternehmen in Wiborien.', 18, CW - 40, 3));
    for (const v of n.invites) lines.push(...wrap(`Einladung als Mitgründer: ${v}`, 18, CW - 40, 2));
    const h = Math.min(B - y, 112 + lines.length * lh(20, 25));
    o.push(R(PX + 1, y + 1, CW - 2, h, { stroke: D, sw: 2, r: 14 }));
    o.push(T(PX + 20, y + 46, 'Noch keine Firma', { size: 28, w: 700, fam: 'Inter Display' }));
    o.push(T(PX + 20, y + 78, fit(head, 20, CW - 40, { weight: 700 }), { size: 20, w: 700 }));
    lines.forEach((l, i) => { if (y + 110 + i * 25 < y + h) o.push(T(PX + 20, y + 110 + i * lh(18, 25), l, { size: 18, c: D })); });
    y += h + 34;
    if (y + 60 <= B) wrap('Diese Seite zeigt dann Kurs, Kennzahlen, Projekte, Fristen und offene Entscheidungen deiner Firma. Auf dem Gerät erscheint sie erst, wenn du eine Firma führst.', 17, CW, 4)
      .forEach((l, i) => { if (y + i * 23 <= B) o.push(T(PX, y + i * lh(17, 23), l, { size: 17, c: D })); });
    return o.join('');
  }
  let y = 64;
  // Kopf: Name, Status
  o.push(T(PX, y + 30, fit(f.name, 28, CW, { family: 'Inter Display', weight: 700 }), { size: 28, w: 700, fam: 'Inter Display' }));
  const st = [f.symbol, f.status, f.since, f.sector].filter(Boolean).join(' · ');
  o.push(T(PX, y + 56, fit(st, 17, CW), { size: 17, c: D }));
  y += 70;
  // Kurs bzw. Bewertung, eigener Anteil
  const q = f.quote;
  if (q) {
    o.push(Ln(PX, y, RX, y, K, 2));
    const own = [q.own !== null ? `dein Anteil ${num(q.own, 1)} %` : '', Number.isFinite(q.value) ? `im Depot ${mio(q.value)}` : ''].filter(Boolean).join(' · ');
    if (f.listed) {
      const ps = `${num(q.px, 2)} €`;
      o.push(T(PX - 1, y + 42, ps, { size: 34, w: 700, fam: 'Inter Display' }));
      const pw = textWidth(ps, 34, { family: 'Inter Display', weight: 700 });
      if (q.ch !== null) o.push(delta(PX + pw + 14, y + 40, q.ch, pct(q.ch), 22).svg);
      o.push(T(RX, y + 40, 'heute', { size: 16, c: D, a: 'end' }));
      o.push(T(PX, y + 66, firstFit([[`Börsenwert ${mio(q.mcap)}`, own].filter(Boolean).join(' · '), `Börsenwert ${mio(q.mcap)}${q.own !== null ? ` · dein Anteil ${num(q.own, 1)} %` : ''}`, `Börsenwert ${mio(q.mcap)}`], 16, CW), { size: 16, w: 600 }));
      y += 76;
    } else {
      o.push(T(PX, y + 28, fit(q.val !== null ? `Firmenwert ${mio(q.val)} (vor dem Börsengang)` : 'noch nicht börsennotiert', 19, CW, { weight: 600 }), { size: 19, w: 600 }));
      if (own) o.push(T(PX, y + 52, fit(own, 16, CW), { size: 16, c: D }));
      y += own ? 62 : 40;
    }
  }
  // Warnkasten (invertiert)
  if (f.alert) {
    const tl = fit(f.alert.text, 17, CW - 28);
    const more = f.alerts > 1 ? `+${f.alerts - 1}` : '';
    o.push(R(PX, y + 4, CW, 62, { fill: K, r: 10 }));
    o.push(T(PX + 14, y + 27, fit(f.alert.title.toUpperCase(), 16, CW - 80, { weight: 700 }), { size: 16, w: 700, c: WH, ls: 1 }));
    if (more) o.push(T(RX - 14, y + 27, more, { size: 16, w: 700, c: WH, a: 'end' }));
    o.push(T(PX + 14, y + 52, tl, { size: 17, c: WH }));
    y += 76;
  } else y += 8;
  // Kennzahlen-Kacheln (3 je Reihe)
  // Grundlinien nach der gezeichneten Schrift (große Schrift: höhere Kacheln, nichts überlappt)
  const ty1 = 4 + effSize(14), ty2 = ty1 + 4 + effSize(22), ty3 = ty2 + 2 + effSize(13);
  const cols = 3, gap = 10, tw = (CW - gap * (cols - 1)) / cols, th = Math.max(74, ty3 + 8);
  const rows = Math.ceil(f.tiles.length / cols);
  for (let r = 0; r < rows; r++) {
    if (y + th > B) break;
    f.tiles.slice(r * cols, r * cols + cols).forEach((t, i) => {
      const x = PX + i * (tw + gap);
      o.push(R(x, y, tw, th, { fill: L, r: 10 }));
      o.push(T(x + 10, y + ty1, fit(t.k, 14, tw - 18, { weight: 600 }), { size: 14, w: 600 }));
      o.push(T(x + 10, y + ty2, fit(t.v, 22, tw - 18, { weight: 700 }), { size: 22, w: 700 }));
      if (t.s) o.push(t.d ? delta(x + 10, y + ty3, t.d, fit(t.s, 13, tw - 36), 13, { w: 600 }).svg : T(x + 10, y + ty3, fit(t.s, 13, tw - 18), { size: 13, w: 600, c: K }));
    });
    y += th + gap;
  }
  // Entscheidungen und Termine
  const sec = (title, yy) => { o.push(T(PX, yy, title.toUpperCase(), { size: 14, w: 700, c: D, ls: 1.2 })); };
  const items = [...f.decide.map((t) => ({ ...t, dec: true })), ...f.dates];
  if (items.length && y + 50 <= B) {
    y += 14;
    sec(f.decide.length ? 'Du musst entscheiden · Termine' : 'Nächste Termine', y + 4);
    y += 12;
    // Platz für bis zu zwei Projekte freihalten (mindestens zwei Termine, wenn es welche gibt)
    const keep = Math.min(2, f.projects.length) ? 32 + Math.min(2, f.projects.length) * 46 : 0;
    let n = 0;
    for (const it of items) {
      if (y + 28 > B || (n >= 2 && y + 28 > B - keep)) break;
      n++;
      o.push(Ln(PX, y, RX, y, L, 1));
      const right = it.in === null ? '' : dayTxt(it.in);
      const rw = right ? textWidth(right, 16, { weight: 700 }) + 12 : 0;
      let x = PX;
      if (it.warn) { o.push(R(PX, y + 7, 6, 16, { fill: K, r: 2 })); x += 12; }
      o.push(T(x, y + 21, fit(it.dec ? `Entscheiden: ${it.title}` : it.title, 17, RX - x - rw, { weight: it.dec ? 700 : 400 }), { size: 17, w: it.dec ? 700 : 400 }));
      if (right) o.push(T(RX, y + 21, right, { size: 16, w: 700, c: it.in <= 1 ? K : D, a: 'end' }));
      y += 28;
    }
  }
  // Projekte
  if (f.projects.length && y + 70 <= B) {
    y += 18;
    sec('Projekte', y + 4);
    y += 14;
    for (const pr of f.projects) {
      if (y + 44 > B) break;
      const right = pr.left === null ? '' : pr.left <= 0 ? 'Entscheidung heute' : `noch ${pr.left} Tag${pr.left === 1 ? '' : 'e'}`;
      const rw = right ? textWidth(right, 15, { weight: 600 }) + 12 : 0;
      o.push(T(PX, y + 18, fit(`${pr.name} · ${pr.stage} (${pr.step}/${pr.of})`, 17, CW - rw, { weight: 600 }), { size: 17, w: 600 }));
      if (right) o.push(T(RX, y + 18, right, { size: 15, w: 600, c: D, a: 'end' }));
      o.push(bar(PX, y + 25, CW, 14, pr.frac));
      y += 46;
    }
  }
  // Besetzung
  if (y + 30 <= B && (f.holders.length || f.keys.length)) {
    y += 8;
    o.push(Ln(PX, y, RX, y, D, 1));
    const ppl = f.holders.map((h) => `${h.name} (${h.role}${h.pct !== null ? ` ${num(h.pct, 0)} %` : ''})`).join(', ');
    const ks = f.keys.length ? `Vorstand: ${f.keys.map((k) => `${k.role} ${k.name}`).join(', ')}` : `Vorstand: ${f.keyMax} Stellen offen`;
    const l1 = fit(ppl, 15, CW), lh2 = lh(15, 20);
    o.push(T(PX, y + 21, l1, { size: 15, c: D }));
    if (y + 22 + lh2 <= B) o.push(T(PX, y + 21 + lh2, fit(ks, 15, CW), { size: 15, c: D }));
  }
  return o.join('');
}

// ================================================================ Schnittstelle für pages.js
/** Chefbüro nur, solange der Spieler an einer aktiven Firma beteiligt ist */
export function chefVisible(g, p) {
  try { return !!g.firm?.firmOf?.(p.id); } catch { return false; }
}
export function bizModel(g, p, id, now) {
  return id === 'boersennews' ? newsBoardModel(g, p, now) : chefModel(g, p);
}
export const BIZ_RIGHT = {
  boersennews: (d) => (d.total ? `${d.total} Meldung${d.total === 1 ? '' : 'en'} · 24 Std.` : 'letzte 24 Std.'),
  chef: (d) => (d.firm ? d.firm.role : `Handelstag ${d.day}`),   // Gründungstag bzw. Börsengang stehen unter dem Namen
};
/** Inhalt je Seite; B = untere Kante des freien Bereichs, höchstens CONTENT_BOTTOM (Platz für den Update-Hinweis der Fußzeile) */
export const CONTENT_BOTTOM = 724;
export const BIZ_BODY = {
  boersennews: (d, B) => svgNewsBoard(d, Math.min(B, CONTENT_BOTTOM)),
  chef: (d, B) => svgChef(d, Math.min(B, CONTENT_BOTTOM)),
};
