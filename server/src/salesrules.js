// Lieferkette Stufe 3: Vertrieb – reine Regeln (docs/LIEFERKETTE.md Abschnitt 6). Keine Spielwelt, kein Zufall: Anfragen,
// Bedarf der Kundschaft, Abschlusschance, Angebote, Wert eines Abschlusses, Empfehlung des Autopiloten (beste erwartete
// Möglichkeit), Plan einer Anfrage (Erwartung unter dem Autopiloten, gerechnet über alle möglichen Bedarfe), Vertriebswege,
// Forderungen mit Ausfallrisiko, Kreditversicherung und Factoring. Die Spielseite steht in firmsales.js.
//
// Grundsatz: Der Autopilot wählt je Anfrage die Möglichkeit mit dem höchsten erwarteten Wert (Deckungsbeitrag, Rabatt,
// Expresskosten, erwarteter Forderungsausfall und Kapitalkosten des Zahlungsziels, bei möglichen Großkunden deren Wert).
// Der Plan einer Anfrage ist genau dieser Erwartungswert – unter dem Autopiloten ist die Abweichung im Mittel 0, und keine
// feste Politik kann ihn im Mittel schlagen. Vorteil haben nur Spieler, die mehr wissen (Gegenangebot, Vertriebsvorstand).
import { clamp } from './util.js';

export const SALES_V = 4;   // pf.sc.v nach der Migration (Stufe 2: 3)
const r6 = (x) => Math.round(x * 1e6) / 1e6;

// ====================================================================== Anfragen (Abschnitt 6.3)
/** Anteil am Quartalsgewinn, den der geplante Deckungsbeitrag der Pipeline je Quartal ausmacht: K_PIPE · σ_Branche · E */
export const K_PIPE = 0.1;
/** Herkunft der Anfragen (Abschnitt 6.3): bestehende Großkunden, Neukunden, Ausland, Händler-Listungen */
export const SRC = { kunde: 0.4, neu: 0.35, ausland: 0.15, haendler: 0.1 };
export const SRC_LABEL = { kunde: 'Großkunde (Ausbau)', neu: 'Neukunde', ausland: 'Ausland', haendler: 'Händler-Listung', gk: 'möglicher Großkunde' };
export const HAENDLER_SECTORS = ['consumer', 'pharma', 'media'];
export const ENDKUNDEN = ['consumer', 'pharma', 'health', 'telecom', 'media', 'banks', 'utilities', 'realestate'];
/** Anfragen je Quartal: firmScLeadsQ · (1 + 0,5 · (Marke − 50)/50) · Mengenfaktor der Preisklasse */
export function leadsQ(base = 4, brand = 50, vol = 1) {
  return Math.max(0, Number(base) || 0) * clamp(1 + 0.5 * ((Number(brand) || 50) - 50) / 50, 0.5, 1.5) * clamp(Number(vol) || 1, 0.5, 2);
}
/** Größe einer Anfrage um ihr Mittel (gleichverteilt 0,5–1,5; Händler ruhiger: × 0,7 Streuung) */
export const sizeOf = (u, chan = 'direkt') => 1 + (2 * clamp(Number(u) || 0.5, 0, 1) - 1) * 0.5 * (chan === 'haendler' ? 0.7 : 1);

// ====================================================================== Preisklassen im Vertrieb (Abwägung Menge – Marge – Risiko)
/**
 * vol: Mengenfaktor (mehr, kleinere Anfragen bei günstig; weniger, größere bei hochwertig), bd: Rabattempfindlichkeit je
 * Prozentpunkt (gemessen so, dass bei mittlerer Lage in jeder Klasse das Standardangebot das beste ist; günstig reagiert am
 * stärksten auf Rabatt, hochwertig am schwächsten – dafür trägt hochwertig ein hartes Angebot bei starker Marke eher),
 * bq: Qualitätsempfindlichkeit (hochwertig doppelt), cyc: Konjunkturempfindlichkeit der abgeschlossenen Menge.
 */
export const CLS_SALES = {
  guenstig: { m: 0.14, vol: 1.3, bd: 0.28, bq: 0.2, cyc: 1.3 },
  mittel: { m: 0.2, vol: 1, bd: 0.2, bq: 0.4, cyc: 1 },
  hochwertig: { m: 0.28, vol: 0.75, bd: 0.14, bq: 0.8, cyc: 0.75 },
};
export const clsSales = (c) => (typeof c === 'string' && Object.hasOwn(CLS_SALES, c) ? CLS_SALES[c] : CLS_SALES.mittel);
/** Konjunktur: Abweichung der Branchenstimmung von ihrem gleitenden Mittel × Empfindlichkeit, gedeckelt */
export const CYC_K = 0.25;
export const cycFactor = (cls, dev = 0) => clamp(1 + CYC_K * clsSales(cls).cyc * clamp(Number(dev) || 0, -1, 1), 0.6, 1.4);

// ====================================================================== Bedarf und Abschlusschance (Abschnitt 6.4)
/** Bedarf der Kundschaft: Rabatt in Prozentpunkten (Mittel 5) und Zahlungsziel in Tagen (Mittel 60), fest je Anfrage */
export const NEED_D = [[0, 0.2], [3, 0.25], [5, 0.25], [8, 0.15], [12, 0.15]];
export const NEED_T = [[30, 0.3], [60, 0.4], [90, 0.3]];
const pick = (tab, u) => { let a = 0; for (const [v, w] of tab) { a += w; if (u < a) return v; } return tab.at(-1)[0]; };
export const needOf = (u1, u2) => ({ d: pick(NEED_D, clamp(Number(u1) || 0, 0, 0.999999)), t: pick(NEED_T, clamp(Number(u2) || 0, 0, 0.999999)) });
/** Gewichte: β je Prozentpunkt Rabatt (Klasse), je 30 Tage Ziel, Qualität, Zufriedenheit, Marke, Wegpassung, Vertriebsvorstand, Express */
export const BETA = { t: 0.3, s: 0.3, b: 0.2, k: 0.2, v: 0, f: 0.3 };
export const sig = (z) => 1 / (1 + Math.exp(-z));
/**
 * Abschlusschance eines Angebots {d (Anteil), t (Tage), fast} bei Bedarf {d (Punkte), t} und Lage
 * ctx {cls, q, sat, brand, fit, fastOk}. Ohne Vorteile ist p = 0,5 bei genau passendem Angebot.
 */
export function zOf(o, need, ctx = {}) {
  const c = clsSales(ctx.cls);
  const q = Number.isFinite(ctx.q) ? ctx.q : 60, sat = Number.isFinite(ctx.sat) ? ctx.sat : 65, brand = Number.isFinite(ctx.brand) ? ctx.brand : 50;
  return c.bd * (o.d * 100 - need.d) + BETA.t * (o.t - need.t) / 30 + c.bq * (q - 60) / 20 + BETA.s * (sat - 65) / 20 + BETA.b * (brand - 50) / 50
    + BETA.k * clamp(Number(ctx.fit) || 0, -1, 1) + (o.fast && ctx.fastOk ? BETA.f : 0) + (Number(ctx.shift) || 0);
}
export const chance = (o, need, ctx) => sig(zOf(o, need, ctx));

// ====================================================================== Angebote und Verhandlung (Abschnitt 6.5)
export const OFFERS = {
  standard: { label: 'Standard', d: 0.05, t: 60, short: '5 % Rabatt, 60 Tage Zahlungsziel' },
  entgegen: { label: 'Entgegenkommend', d: 0.08, t: 90, short: '8 % Rabatt, 90 Tage Zahlungsziel' },
  hart: { label: 'Hart', d: 0.02, t: 30, short: '2 % Rabatt, 30 Tage Zahlungsziel' },
};
export const isOffer = (k) => typeof k === 'string' && Object.hasOwn(OFFERS, k);
/** Möglichkeiten einer Anfrage: drei Angebote, mit Express je eines mehr (Id mit Endung „_x“) */
export function offerOpts(fastOk = false) {
  const out = [];
  for (const [id, o] of Object.entries(OFFERS)) {
    out.push({ id, d: o.d, t: o.t, fast: false });
    if (fastOk) out.push({ id: `${id}_x`, d: o.d, t: o.t, fast: true });
  }
  return out;
}
export const offerById = (id, fastOk = false) => offerOpts(fastOk).find((o) => o.id === id) ?? null;
/**
 * Gegenangebot nur, wenn das Angebot hinter dem Bedarf zurückblieb und der Abstand klein ist (höchstens 3 Punkte Rabatt und
 * 30 Tage Ziel); wer trotz passendem Angebot absagt, hat anders entschieden (kein Gegenangebot).
 */
export const counterOk = (o, need) => (need.d > o.d * 100 + 1e-9 || need.t > o.t) && need.d <= o.d * 100 + 3 + 1e-9 && need.t <= o.t + 30;
/** In der Mitte treffen: Chance 0,6 */
export const MID_P = 0.6;
export const midOf = (o, need) => ({ d: r6((o.d + need.d / 100) / 2), t: Math.round((o.t + need.t) / 2), fast: !!o.fast });

// ====================================================================== Vertriebswege (Abschnitt 6.6)
/**
 * cf: Deckungsbeitrag je Weg gegenüber direkt (Marge des Wegs, erwartete Retouren, Fracht), dso: Forderungslaufzeit (Tage),
 * fr: Frachtfaktor, ret: Retourenquote (Mittel; Kosten 0,3 × Stückpreis), var: Mengenstreuung. Gemessen so, dass bei
 * üblichem Zins kein Weg dem direkten Vertrieb im Mittel überlegen ist; die Passung (Marke im Endkundengeschäft, Händler in
 * Konsum/Pharma/Medien, Auslandsmärkte) bringt höchstens rund 1 % des Pipeline-Deckungsbeitrags je Punkt.
 */
export const CHANNELS = {
  direkt: { label: 'direkt', cf: 1, dso: 60, fr: 1, ret: 0, var: 1, note: 'Großkunden und Ausschreibungen, Zahlungsziel 60 Tage' },
  haendler: { label: 'Händler', cf: 0.95, dso: 30, fr: 0.8, ret: 0, var: 0.7, note: 'gebündelt an den Händler: etwas weniger Marge, ruhiger Absatz, schnelleres Geld' },
  online: { label: 'online', cf: 1.08, dso: 3, fr: 1.4, ret: 0.1, var: 1, note: 'an Endkunden: keine Zwischenhändler, aber Retouren und teurer Paketversand; Geld sofort' },
  export: { label: 'Ausland', cf: 0.97, dso: 75, fr: 1.2, ret: 0, var: 1, note: 'über Hafen oder Grenze: Wechselkurs und Zölle, längeres Zahlungsziel' },
};
export const isChan = (c) => typeof c === 'string' && Object.hasOwn(CHANNELS, c);
export const RET_COST = 0.3;
/** Expresslieferung: Fracht +30 % für die Menge */
export const EXPRESS = 0.3;
/** Stufen je Weg (0 aus, 1 wenig, 2 mittel, 3 viel) – der Anteil ist Stufe ÷ Summe */
export const CHAN_LEVELS = { 0: 'aus', 1: 'wenig', 2: 'mittel', 3: 'viel' };
/** Branchenstandard der Wege */
export function stdMix(sector, { abroad = 0 } = {}) {
  const m = { direkt: 3, haendler: HAENDLER_SECTORS.includes(sector) ? 2 : 0, online: ENDKUNDEN.includes(sector) ? 1 : 0, export: abroad > 0 ? 1 : 0 };
  return m;
}
/** welche Wege eine Firma nutzen kann */
export function chanAllowed(c, sector, { abroad = 0 } = {}) {
  if (c === 'direkt') return true;
  if (c === 'online') return ENDKUNDEN.includes(sector);
  if (c === 'export') return abroad > 0;
  if (c === 'haendler') return HAENDLER_SECTORS.includes(sector) || ENDKUNDEN.includes(sector);
  return false;
}
export function mixShares(mix = {}) {
  const sum = Object.keys(CHANNELS).reduce((a, c) => a + clamp(Number(mix[c]) || 0, 0, 3), 0);
  if (!(sum > 0)) return { direkt: 1, haendler: 0, online: 0, export: 0 };
  return Object.fromEntries(Object.keys(CHANNELS).map((c) => [c, clamp(Number(mix[c]) || 0, 0, 3) / sum]));
}
/** Passung eines Wegs (−1 … 1): Online lohnt mit starker Marke im Endkundengeschäft, Händler in Konsum/Pharma/Medien, Ausland mit Märkten */
export function chanFit(c, { sector = 'industry', brand = 50, abroad = 0 } = {}) {
  if (c === 'online') return ENDKUNDEN.includes(sector) ? clamp((brand - 50) / 50, -1, 1) : -1;
  if (c === 'haendler') return HAENDLER_SECTORS.includes(sector) ? 0.5 : 0;
  if (c === 'export') return clamp(0.25 * abroad, 0, 0.75);
  return 0;
}
/**
 * Wert eines Wegs gegenüber direkt (in Deckungsbeiträgen der Pipeline): Marge, Retouren, Fracht, Kapitalkosten der
 * Forderungslaufzeit (kc je Quartal), Passung über die Abschlusschance (βk · 0,25 je Punkt ≈ Chance +5 %).
 */
export function chanVal(c, { m = 0.2, fr = 0, kc = 0.0175, fit = 0 } = {}) {
  const ch = CHANNELS[c];
  if (!ch || !(m > 0)) return 0;
  const db = m * ch.cf - ch.ret * RET_COST - (ch.fr - 1) * fr;
  const cap = (kc * (CHANNELS.direkt.dso - ch.dso)) / 90;
  return (db + cap) / m - 1 + BETA.k * 0.25 * clamp(fit, -1, 1);
}
/** Wert einer Mischung (Mittel der Wege nach Anteil) */
export function mixVal(mix, ctx = {}, fitOf = () => 0) {
  const w = mixShares(mix);
  return Object.entries(w).reduce((a, [c, s]) => a + (s > 0 ? s * chanVal(c, { ...ctx, fit: fitOf(c) }) : 0), 0);
}
/** Forderungslaufzeit einer Mischung (Tage) */
export const mixDso = (mix) => Object.entries(mixShares(mix)).reduce((a, [c, s]) => a + s * CHANNELS[c].dso, 0);

// ====================================================================== Forderungen und Ausfallrisiko (Abschnitt 6.7)
/** Ausfall je Quartal und offener Forderung: pd(t) × Bonitätsfaktor; Verlust 60 % */
export const PD = { 30: 0.004, 60: 0.008, 90: 0.015 };
export const RATING = { A: 0.5, B: 1, C: 2.5, S: 0 };
export const RATING_W = [['A', 0.3], ['B', 0.5], ['C', 0.2]];
export const LGD = 0.6;
export const ratingOf = (u) => pick(RATING_W, clamp(Number(u) || 0, 0, 0.999999));
/** pd je Quartal bei Ziel t (linear zwischen den Stützstellen) und Bonität, pd60 als Einstellung */
export function pdOf(t, rating = 'B', pd60 = 0.008) {
  const k = pd60 / PD[60];
  const tt = clamp(Number(t) || 60, 0, 120);
  const base = tt <= 30 ? PD[30] * (tt / 30) : tt <= 60 ? PD[30] + (PD[60] - PD[30]) * (tt - 30) / 30 : PD[60] + (PD[90] - PD[60]) * (tt - 60) / 30;
  return base * k * (RATING[rating] ?? 1);
}
/** erwarteter Verlust einer Forderung über ihre Laufzeit (Anteil am Betrag) */
export const elOf = (t, rating, pd60) => pdOf(t, rating, pd60) * (clamp(Number(t) || 60, 0, 120) / 90) * LGD;
/** Kapitalkosten des Zahlungsziels über dem Standard (60 Tage), Anteil am Betrag */
export const capOf = (t, kc) => (kc * ((Number(t) || 60) - 60)) / 90;
/** Absicherung: Kreditversicherung deckt 80 % der Ausfälle, Factoring verkauft die Forderungen (DSO −45 von 60) */
export const AR_MODES = { keine: 'keine Absicherung', versicherung: 'Kreditversicherung', factoring: 'Factoring' };
export const isArMode = (m) => typeof m === 'string' && Object.hasOwn(AR_MODES, m);
export const INSURE_COVER = 0.8, FACTOR_DSO = 0.75;
/** Forderungen des Stammgeschäfts im Risiko: Anteil der üblichen Forderungen, verteilt auf viele Schuldner */
export const POOL_K = 0.1, POOL_N = 50;

// ====================================================================== Wert und Plan einer Anfrage
/**
 * Wert eines Abschlusses zu Bedingungen o für eine Anfrage L {R (Umsatz zum Listenpreis), m, chan, rating, gk}:
 * db (Deckungsbeitrag nach Rabatt, Retouren, Fracht, Express), ar (erwarteter Ausfall und Kapitalkosten des Ziels),
 * gk (Wert eines neuen Großkunden). k: {fr (Fracht je Umsatz), kc, pd60, G (Wert eines Großkunden in €)}
 */
export function dealVal(L, o, k = {}) {
  const ch = CHANNELS[L.chan] ?? CHANNELS.direkt;
  const R = Number(L.R) || 0, fr = Number(k.fr) || 0;
  const std = R * (L.m * ch.cf - ch.ret * RET_COST - (ch.fr - 1) * fr);
  const rab = R * (o.d - 0.05) + (o.fast ? EXPRESS * fr * R : 0);
  const A = R * (1 - o.d);
  const ar = A * (elOf(o.t, L.rating, k.pd60 ?? 0.008) * (Number.isFinite(k.elK) ? k.elK : 1) + capOf(o.t, k.kc ?? 0.0175));
  return { db: std - rab, std, rab, ar, gk: L.gk ? Number(k.G) || 0 : 0, A };
}
const total = (v) => v.db - v.ar + v.gk;
/**
 * Erwartung einer Anfrage unter einem Angebot o (der Autopilot entscheidet ein Gegenangebot nach dem höchsten Wert):
 * über alle Bedarfe gerechnet. Liefert ev (Gesamtwert), db (Deckungsbeitrag), ar (Forderungskosten), p (Abschluss).
 */
export function leadEV(L, o, ctx, k, needs = null) {
  let ev = 0, db = 0, ar = 0, p = 0, gk = 0, std = 0, rab = 0;
  const list = needs ?? NEED_D.flatMap(([d, wd]) => NEED_T.map(([t, wt]) => ({ need: { d, t }, w: wd * wt })));
  for (const { need, w } of list) {
    const p1 = chance(o, need, ctx);
    const v1 = dealVal(L, o, k);
    const e = { p: p1, db: p1 * v1.db, ar: p1 * v1.ar, gk: p1 * v1.gk, std: p1 * v1.std, rab: p1 * v1.rab };
    if (counterOk(o, need)) {
      const c = counterChoice(L, o, need, k);
      const q = (1 - p1) * (c.opt === 'annehmen' ? 1 : c.opt === 'mitte' ? MID_P : 0);
      if (q > 0) { e.p += q; e.db += q * c.v.db; e.ar += q * c.v.ar; e.gk += q * c.v.gk; e.std += q * c.v.std; e.rab += q * c.v.rab; }
    }
    ev += w * (e.db - e.ar + e.gk); db += w * e.db; ar += w * e.ar; p += w * e.p; gk += w * e.gk; std += w * e.std; rab += w * e.rab;
  }
  return { ev, db, ar, p, gk, std, rab };
}
/** Gegenangebot: annehmen (sicher, zum Bedarf), in der Mitte treffen (Chance 0,6) oder ablehnen – der höchste erwartete Wert */
export function counterChoice(L, o, need, k) {
  const acc = dealVal(L, { d: need.d / 100, t: need.t, fast: !!o.fast }, k);
  const mid = dealVal(L, midOf(o, need), k);
  const va = total(acc), vm = MID_P * total(mid);
  if (va >= vm && va > 0) return { opt: 'annehmen', v: acc, ev: va };
  if (vm > 0) return { opt: 'mitte', v: mid, ev: vm };
  return { opt: 'ablehnen', v: { db: 0, ar: 0, gk: 0, std: 0, rab: 0 }, ev: 0 };
}
/** Empfehlung für eine Anfrage: das Angebot mit dem höchsten erwarteten Wert (bei Gleichstand Standard) */
export function recOffer(L, ctx, k) {
  let best = null;
  for (const o of offerOpts(!!ctx.fastOk)) {
    const e = leadEV(L, o, ctx, k);
    if (!best || e.ev > best.e.ev + 1e-9 * Math.max(1, Math.abs(best.e.ev))) best = { o, e };
  }
  return best;
}
/** Zufriedenheit eines Großkunden nach dem Ausgang einer Anfrage: im Mittel 0 unter dem Autopiloten (p̄ = Planquote) */
export const SAT_SWING = 6;
export const satWin = (pbar) => Math.round(SAT_SWING * (1 - clamp(pbar, 0, 1)) * 10) / 10;
export const satLoss = (pbar, byUs = false) => -Math.round((SAT_SWING * clamp(pbar, 0, 1) + (byUs ? 2 : 0)) * 10) / 10;

// ====================================================================== Großkunden aus der Pipeline (Abschnitt 6.9)
/** Wert eines neuen Großkunden für die Empfehlung: mittlerer Anteil × firmClientLossK × Horizont (Quartale) × E */
export const GK_H = 8;
export const GK_SHARE = 0.085;
