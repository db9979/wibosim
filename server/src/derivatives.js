// Hebelprodukte: Optionsscheine (Call/Put) und Turbo-Zertifikate mit Knock-out eines fiktiven Emittenten.
//
// Gehandelt wird nur mit dem Emittenten (kein Orderbuch zwischen Spielern, ähnlich dem Abendhandel mit dem Market Maker):
// Er stellt laufend Geld- und Briefkurse, solange der Basiswert gehandelt wird – im Börsenhandel am letzten Kurs, im
// Abend-/Wochenendhandel an der Mitte des Market Makers (spot); Knock-outs gelten dann ebenfalls an dieser Mitte. Der Emittent sichert sich nicht ab –
// Käufe und Verkäufe von Scheinen bewegen den Basiswert nicht.
//
//  – Optionsscheine: europäisch, Barausgleich (innerer Wert × Bezugsverhältnis) am Fälligkeitstag zum Durchschnittskurs
//    der letzten Handelsminuten samt Schlussauktion (Mittel der Minutenkurse, derivSettleMin; ohne Umsatz: Schlusskurs).
//    Preis nach Black-Scholes mit Leitzins, erwarteten Dividenden (bis zur Fälligkeit, vom Kurs abgezogen) und einer
//    Volatilität aus realisierter Schwankung und Grundvolatilität des Basiswerts. Nie unter dem inneren Wert.
//    Laufzeiten in Handelstagen des Spielkalenders (1M/1Q/1J nach daysPerYear), rollierend neu aufgelegt.
//  – Turbos: open end, Basispreis = Knock-out-Schwelle, täglich um Finanzierungskosten angepasst. Berührt der
//    Basiswert die Schwelle, verfällt der Turbo sofort wertlos (Benachrichtigung, „Mein Tag“, Toast).
//  – Ereignisaufschlag (docs/BALANCING.md Abschnitt 40): Bekannte Termine des Basiswerts bis zur Fälligkeit
//    (Quartalszahlen, Hauptversammlung, Ex-Tag, Parlamentsabstimmung mit Wirkung auf die Branche, beim WIBO-10 der
//    Zinsentscheid) gehen als eigener Kurssprung in die Volatilität ein: Gesamtvarianz = σ² · T + Σ (m · Sprung)².
//    Nach dem Termin fällt der Sprung heraus („Vola-Crush“). m (derivEventMult) ist der Aufschlag des Emittenten.
//    Turbos: erwarteter Lückenverlust über die Schwelle nur im Briefkurs (Inhaber gewinnen nichts, Käufer zahlen mehr).
//
// Bewertung im Depot zum Geldkurs. Hebelprodukte belasten keine Margin (Verlust höchstens der Einsatz) und dienen
// auch nicht als Sicherheit für Leerverkäufe.
import { applyFill } from './accounts.js';
import { INDEX_SYMBOLS, COMPANIES } from './world.js';
import { registerTodo } from './todo.js';
import { clamp, fmt, normCdf } from './util.js';
import { depthNotional } from './exchange.js';
import { gapPct, mmMid, exLast } from './offex.js';

export const ISSUER = 'Wiborische Handelsbank';
export const IDX = 'WIBO10';
export const KIND_LABEL = { call: 'Call', put: 'Put', long: 'Turbo Long', short: 'Turbo Short' };
// Die Indexwerte können wechseln (Nachrücker nach einem Rückzug von der Börse) – daher als Funktionen
const indexList = () => [...INDEX_SYMBOLS];
/** Optionsscheine: die zehn Indexwerte (die liquidesten Aktien), der Index, Gold und Öl */
export const warrantUnderlyings = () => [...indexList(), IDX, 'GOLD', 'OEL'];

/**
 * Volatilitäts-Skew der Optionsscheine auf Aktien und den Index: Die implizite Vola steigt für tiefere Basispreise (Absicherung
 * gegen Kursstürze ist gefragt), für höhere sinkt sie. σ(K) = σ_ATM × (1 − SKEW_K × x) mit der standardisierten Moneyness
 * x = ln(K/S) / (σ_ATM·√T), begrenzt auf 0,85 … 1,35. Ein Put 10 % aus dem Geld mit drei Monaten Laufzeit liegt bei 25 % Vola
 * gut 3 Vola-Punkte über dem Geld (real 3–6), bei längeren Laufzeiten flacher. Rohstoffe (Gold, Öl) bleiben flach.
 */
export const SKEW_K = 0.15;
export function skewFactor(K, S, sigma, T, u = null) {
  if (u === 'GOLD' || u === 'OEL' || !(K > 0) || !(S > 0) || !(sigma > 0) || !(T > 0)) return 1;
  const x = Math.log(K / S) / (sigma * Math.sqrt(T));
  return clamp(1 - SKEW_K * x, 0.85, 1.35);
}
/** Turbos zusätzlich auf Erdgas und WiboCoin */
export const turboUnderlyings = () => [IDX, 'GOLD', 'OEL', 'GAS', 'WIBC', ...indexList()];
const LEVERAGES = [2, 3, 5, 8, 12, 20];      // Ziel-Hebel der Turbos (Abstand zur Schwelle = 1/Hebel)
const STRIKE_SD = [-1, -0.5, 0, 0.5, 1];      // Basispreise in Standardabweichungen bis zur Fälligkeit
const MAX_STRIKES = 11;                        // je Serie (Basiswert + Fälligkeit)
const MAX_TURBOS = 14;                         // je Basiswert und Richtung
export const DERIV = {
  tick: 0.001,              // kleinste Preiseinheit
  maxOrder: 25_000,         // höchstens € je Order
  maxQty: 1_000_000,        // Stück je Order
  maxPerUnderlying: 50_000, // Einsatz je Basiswert und Depot (Einstand)
  perMinute: 20,            // Orders je Minute und Spieler
  perDay: 300,              // Orders je Handelstag und Spieler
  finSpread: 0.03,          // Finanzierungsaufschlag der Turbos p. a.
  turboPremium: 0.001,      // Aufgeld der Turbos (Anteil des Basiswerts)
  minKoDist: 0.005,         // so nah an der Schwelle stellt der Emittent keinen Briefkurs mehr
  koNear: 0.03,             // „Mein Tag“: Knock-out-Nähe
};
/**
 * Erwarteter Kurssprung (Standardabweichung, Anteil) je Ereignisart. Zahlen: Einstellung derivEventEarn (Standard 6 %,
 * gemessen: mittlere |Rendite| am Zahlentag 4–7 % gegen 2,4–4 % sonst, docs/BALANCING.md Abschnitte 14 und 22).
 * Abstimmung: |Wirkung auf den Branchengewinn| × √(p · (1 − p)), höchstens BILL_MAX.
 */
export const EVENT_JUMP = { agm: 0.015, exdiv: 0.005, cb: 0.008 };
const BILL_MAX = 0.04;
export const EVENT_LABEL = { earn: 'Quartalszahlen', agm: 'Hauptversammlung', exdiv: 'Ex-Tag', bill: 'Parlamentsabstimmung', cb: 'Zinsentscheid' };
/** Erwarteter Verlust je Einheit des Basiswerts, wenn ein Sprung (Standardabweichung j) über einen Abstand d hinausgeht */
export function gapLoss(d, j) {
  if (!(j > 0)) return 0;
  const z = Math.max(0, d) / j;
  return j * Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI) - Math.max(0, d) * (1 - normCdf(z));
}
export const RISK_TEXT = 'Totalverlust möglich, Zeitwert schmilzt täglich, Knock-out kann jederzeit eintreten.';

const r3 = (x) => Math.round(x * 1000) / 1000;
const floor3 = (x) => Math.floor(x * 1000 + 1e-7) / 1000;
const ceil3 = (x) => Math.ceil(x * 1000 - 1e-7) / 1000;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const isWarrant = (k) => k === 'call' || k === 'put';

/** „Runde“ Schrittweite (1, 2, 2,5, 5 × 10^n) höchstens x */
export function niceStep(x) {
  const e = 10 ** Math.floor(Math.log10(Math.max(1e-9, x)));
  for (const m of [5, 2.5, 2, 1]) if (m * e <= x) return m * e;
  return e;
}
/** Bezugsverhältnis so, dass Basiswert × Verhältnis etwa 3–30 € ergibt (Index: 0,01) */
export const ratioFor = (spot) => (spot >= 2000 ? 10 ** (2 - Math.floor(Math.log10(spot))) : 10 ** (1 - Math.round(Math.log10(Math.max(0.01, spot)))));

/**
 * Black-Scholes (europäisch) mit diskreten Dividenden: S wird um den Barwert der Dividenden bis zur Fälligkeit (div)
 * gekürzt. T in Jahren, r und sigma als Anteil p. a. Liefert Preis und Delta je Einheit des Basiswerts.
 */
export function blackScholes({ type, S, K, T, r, sigma, div = 0 }) {
  const Sx = Math.max(1e-9, S - div);
  const call = type === 'call';
  if (!(T > 1e-9) || !(sigma > 1e-9)) {
    const v = call ? Math.max(0, Sx - K) : Math.max(0, K - Sx);
    return { price: v, delta: call ? (Sx > K ? 1 : 0) : (Sx < K ? -1 : 0) };
  }
  const sq = sigma * Math.sqrt(T);
  const d1 = (Math.log(Sx / K) + (r + 0.5 * sigma * sigma) * T) / sq;
  const d2 = d1 - sq;
  const df = Math.exp(-r * T);
  if (call) return { price: Sx * normCdf(d1) - K * df * normCdf(d2), delta: normCdf(d1) };
  return { price: K * df * normCdf(-d2) - Sx * normCdf(-d1), delta: normCdf(d1) - 1 };
}

/**
 * Untergrenze je Einheit: nie unter dem inneren Wert. Beim Put zusätzlich nicht unter K − (S − Dividenden): Im Spiel
 * bringt Bargeld keine Zinsen – sonst ergäbe „Aktie + Put kaufen, Dividende kassieren“ einen sicheren Gewinn.
 */
export function floorValue(type, S, K, div = 0) {
  return type === 'call' ? Math.max(0, S - K) : Math.max(0, K - S + Math.max(0, div));
}

/**
 * Spanne (Brief − Geld) relativ zum Mittelkurs: breiter, je weiter aus dem Geld und je näher die Fälligkeit (1–15 %).
 * otmSd: Abstand aus dem Geld in Standardabweichungen bis zur Fälligkeit · daysLeft: Handelstage bis zur Fälligkeit
 */
export function warrantSpread(otmSd, daysLeft) {
  const near = clamp(1 - daysLeft / 3, 0, 1);
  return clamp(0.01 + 0.035 * clamp(otmSd, 0, 2) + 0.05 * near, 0.01, 0.15);
}
/** Turbos: 1 % Grundspanne, bis 6 % kurz vor der Schwelle */
export const turboSpread = (dist) => clamp(0.01 + 0.05 * clamp(1 - dist / 0.05, 0, 1), 0.01, 0.15);

/** Geld/Brief aus Mittelkurs und relativer Spanne (Mindest-Geld 0,001 €; wertlos: Geld 0, Brief nicht) */
export function quotePair(mid, spread, floor = 0) {
  if (!(mid >= DERIV.tick)) return { bid: 0, ask: Math.max(DERIV.tick, ceil3(Math.max(mid, floor) * (1 + spread / 2))) };
  const bid = Math.max(DERIV.tick, floor3(mid * (1 - spread / 2)));
  const ask = Math.max(bid + DERIV.tick, ceil3(mid * (1 + spread / 2)), ceil3(floor));
  return { bid: r3(bid), ask: r3(ask) };
}

/** höchstens so viele laufende Schutzfristen im Spielstand (je Person und Basiswert ein Eintrag) */
const TOUCH_SAVE_MAX = 2000;

export class Derivs {
  constructor(g, saved) {
    this.g = g;
    this.products = new Map((saved?.products ?? []).map((x) => [x.id, x]));
    // ältere Spielstände: beendete Produkte ohne gültigen Endtag gleich beim Laden zum Aufräumen freigeben (Endtag 0)
    for (const p of this.products.values()) if (p.status !== 'active' && !Number.isFinite(p.endDay)) p.endDay = 0;
    this.seq = saved?.seq ?? 0;
    this.vol = saved?.vol ?? {};          // Basiswert → { v: Varianz p. a. (EWMA), last: letzter Schluss }
    this.lastFin = saved?.lastFin ?? null; // Spieltag der letzten Finanzierungsanpassung
    this.lastKoTs = 0;
    this.rate = new Map();                 // Spieler → Zeitstempel der letzten Orders (Massenhandel)
    // "Person\tBasiswert" → {t, ref}: eigener Handel im Basiswert; laufende Schutzfristen werden kompakt mitgespeichert
    this.touches = new Map((Array.isArray(saved?.touches) ? saved.touches : [])
      .filter((x) => Array.isArray(x) && typeof x[0] === 'string' && Number.isFinite(x[1]) && x[2] > 0)
      .map(([k, t, ref]) => [k, { t, ref }]));
  }
  get cfg() { return this.g.cfg; }
  snapshot() {
    const now = this.g.clock.now();
    const touches = [];
    for (const [k, e] of this.touches) if (this.#active(e, now) && touches.length < TOUCH_SAVE_MAX) touches.push([k, e.t, e.ref]);
    return { products: [...this.products.values()], seq: this.seq, vol: this.vol, lastFin: this.lastFin, ...(touches.length ? { touches } : {}) };
  }

  // ================================================================ Basiswerte
  uName(u) { return u === IDX ? 'WIBO-10' : u; }
  uLabel(u) { return u === IDX ? 'WIBO-10' : this.g.stocks.get(u)?.name ?? u; }
  /**
   * Kurs des Basiswerts, an dem der Emittent seine Scheine ausrichtet (Index: berechneter Stand).
   * Im Börsenhandel und nachts der letzte börsliche Kurs. Im Abend-/Wochenendhandel dagegen die Mitte des Market Makers
   * (dieselbe Mitte wie Abendquote, vorbörsliche Indikation und Depotbewertung, offex.js mmMid), beim WIBO-10 der Stand aus
   * diesen Mitten: Der Emittent sichert sich zu dem Kurs ab, zu dem der Basiswert gerade wirklich handelbar ist. Früher
   * blieb der Schein abends auf dem Schlusskurs stehen, während Indikation und Abendquote einer Meldung schon gefolgt
   * waren – Kauf zum veralteten Kurs und Verkauf zur Eröffnung brachte fast risikolos ein Vielfaches des Einsatzes.
   */
  spot(u) {
    if (u === IDX) return this.#idxEvening() ?? this.g.index().value;
    const s = this.g.stocks.get(u);
    if (!s || s.delisted) return NaN;   // eingestellte Aktie: keine neuen Scheine, keine Kurse
    return this.#eveningMid(s) ?? s.last;
  }
  /** Woher der Kurs des Basiswerts gerade kommt: 'evening' (Mitte des Market Makers im Abend-/Wochenendhandel) oder 'last' */
  spotSource(u) {
    if (u === IDX) return this.#idxEvening() !== null ? 'evening' : 'last';
    const s = this.g.stocks.get(u);
    return s && !s.delisted && this.#eveningMid(s) !== null ? 'evening' : 'last';
  }
  /** Mitte des Market Makers im Abend-/Wochenendhandel (ungerundet) oder null */
  #eveningMid(s) {
    if (s.allDay || !this.g.afterHours() || !this.g.ex?.eveningQuote(s)) return null;
    const m = mmMid(s);
    return m > 0 ? m : null;
  }
  /** WIBO-10 im Abend-/Wochenendhandel: Stand aus den Mitten des Market Makers (gleiche Gewichte wie g.index) oder null */
  #idxEvening() {
    const g = this.g;
    if (!g.afterHours()) return null;
    let v = 0, any = false;
    for (const x of indexList()) {
      const s = g.stocks.get(x);
      if (!s || s.kind !== 'stock') continue;
      const m = this.#eveningMid(s);
      if (m !== null) any = true;
      v += (m ?? exLast(s)) * s.baseShares;
    }
    return any ? (v / g.indexBase()) * 10_000 : null;
  }
  // ================================================================ Referenzkurs für den Barausgleich (Durchschnittskurs)
  /** Länge des Abrechnungsfensters in ms (derivSettleMin Handelsminuten einer 8,5-h-Sitzung; Turbo: Anteil des Spieltags) */
  settleWindowMs() {
    const min = Number(this.cfg.derivSettleMin ?? 30);
    if (!(min > 0)) return 0;
    const perMs = this.g.clock.dayFraction(1);
    return perMs > 0 ? (min / 510) / perMs : 0;
  }
  /**
   * Börslicher Umsatz eines Werts (fortlaufender Handel und Auktionen, ohne Abendhandel; exchange.js): in Zeitscheiben
   * gesammelt (Umsatz und Volumen je Zeitscheibe), damit zum Verfall der Durchschnittskurs der letzten Handelsminuten
   * bekannt ist. Nur für Basiswerte
   * der Optionsscheine.
   */
  noteTrade(s, px, qty, ts, auction = false) {
    if (!(px > 0) || !(qty > 0) || !this.#warrantU(s.symbol)) return;
    const W = this.settleWindowMs();
    if (!(W > 0)) return;
    if (!auction) (this.lastCont ??= new Map()).set(s.symbol, ts);   // letzter Abschluss im fortlaufenden Handel
    const slice = Math.max(1, W / 30);
    const k = Math.floor(ts / slice);
    const list = (this.vw ??= new Map()).get(s.symbol) ?? [];
    let b = list[list.length - 1];
    if (!b || b.k !== k) { b = { k, t: k * slice, pv: 0, v: 0 }; list.push(b); }
    b.pv += px * qty; b.v += qty;
    while (list.length && list[0].t < ts - 2 * W) list.shift();
    this.vw.set(s.symbol, list);
  }
  #warrantU(sym) {
    if (!this.wuSet || this.wuDay !== this.g.day) { this.wuSet = new Set(warrantUnderlyings()); this.wuDay = this.g.day; }
    return this.wuSet.has(sym);
  }
  /**
   * Durchschnittskurs eines Werts seit `from` (oder null ohne Umsatz): Mittel der Minutenkurse (VWAP je Zeitscheibe, jede
   * Scheibe mit Umsatz gleich gewichtet). Ein einzelner großer Abschluss – etwa eine große Order in der Schlussauktion –
   * zählt so nur als eine Scheibe von dreißig, nicht mit seinem ganzen Volumen.
   */
  #vwapOf(sym, now) {
    // Fenster: die letzten W des fortlaufenden Handels (bis zum letzten fortlaufenden Abschluss) plus die Schlussauktion
    const W = this.settleWindowMs();
    const from = Math.min(now, this.lastCont?.get(sym) ?? now) - W;
    let sum = 0, n = 0;
    for (const b of this.vw?.get(sym) ?? []) if (b.t >= from && b.v > 0) { sum += b.pv / b.v; n++; }
    return n > 0 ? sum / n : null;
  }
  /**
   * Referenzkurs für den Barausgleich fälliger Optionsscheine: Durchschnittskurs der letzten derivSettleMin Handelsminuten
   * samt Schlussauktion (Mittel der Minutenkurse) – wie bei Emittenten und Indexabrechnungen, die nicht auf einen
   * einzelnen Auktionskurs abstellen.
   * Ein Kaufschub kurz vor Schluss verschiebt so nur einen kleinen Teil der Abrechnung (früher: Schlusskurs der Auktion).
   * Ohne Umsatz im Fenster gilt der Schlusskurs. WIBO-10: Stand aus den Durchschnittskursen der Indexwerte.
   * @returns {{px:number, kind:'vwap'|'close', close:number, min:number}}
   */
  settleRef(u, now = this.g.clock.now()) {
    const close = this.closeOf(u);
    const W = this.settleWindowMs();
    const min = Number(this.cfg.derivSettleMin ?? 30);
    if (!(W > 0)) return { px: close, kind: 'close', close, min: 0 };
    if (u === IDX) {
      let v = 0, any = false;
      for (const x of indexList()) {
        const s = this.g.stocks.get(x);
        if (!s || s.kind !== 'stock') continue;
        const w = this.#vwapOf(x, now);
        if (w !== null) any = true;
        v += (w ?? exLast(s)) * s.baseShares;
      }
      return any ? { px: r4((v / this.g.indexBase()) * 10_000), kind: 'vwap', close, min } : { px: close, kind: 'close', close, min };
    }
    const w = this.#vwapOf(u, now);
    return w !== null ? { px: r4(w), kind: 'vwap', close, min } : { px: close, kind: 'close', close, min };
  }

  /** Schlusskurs (Schlussauktion) */
  closeOf(u) {
    if (u === IDX) return this.g.index().value;   // nach der Schlussauktion: Stand aus den Schlusskursen
    const s = this.g.stocks.get(u);
    return s?.close ?? s?.last ?? NaN;
  }
  #baseVol(u) {
    const g = this.g;
    if (u === IDX) {
      const m = indexList().map((x) => g.stocks.get(x)).filter(Boolean);
      return 0.6 * (m.reduce((a, s) => a + g.econ.volNow(s), 0) / Math.max(1, m.length));
    }
    const s = g.stocks.get(u);
    return s ? g.econ.volNow(s) : 0.3;
  }
  /** Volatilität für die Bewertung: Mischung aus realisierter (EWMA der Tagesrenditen) und Grundvolatilität */
  sigma(u) {
    const base = this.#baseVol(u);
    const v = this.vol[u]?.v;
    const mix = Number.isFinite(v) && v > 0 ? Math.sqrt(0.5 * v + 0.5 * base * base) : base;
    return clamp(mix, 0.08, 1.6);
  }
  r() { return clamp((this.g.macro?.rate ?? 3) / 100, -0.02, 0.2); }
  /**
   * Erwartete Dividenden je Einheit des Basiswerts in den nächsten `days` Handelstagen: gezählt werden die Ex-Tage, die
   * wirklich im Zeitraum liegen (angekündigte Dividende, danach je ein Ex-Tag am Tag nach den nächsten Quartalszahlen,
   * Betrag wie zuletzt) – nicht der Anteil des Quartals.
   */
  divUntil(u, days) {
    const g = this.g;
    const one = (s) => {
      const f = s?.fund;
      if (!f || days <= 0) return 0;
      const qd = Math.max(1, this.cfg.quarterDays);
      const end = g.day + days;
      const pend = f.exDivDay && f.exDivDay > g.day && f.exDivDay <= end && f.pendingDividend > 0 ? f.pendingDividend : 0;
      const each = f.pendingDividend > 0 ? f.pendingDividend : Math.max(0, f.lastDividend ?? 0);
      const first = Math.max(g.day, Number.isFinite(f.nextEarningsDay) ? f.nextEarningsDay : g.day + qd) + 1;   // Ex-Tag: Tag nach den Zahlen
      const n = first <= end ? 1 + Math.floor((end - first) / qd) : 0;
      return pend + n * each;
    };
    if (u === IDX) {
      const base = g.indexBase?.() ?? COMPANIES.filter((c) => INDEX_SYMBOLS.has(c.symbol)).reduce((a, c) => a + c.price * c.shares, 0);
      let d = 0;
      for (const x of indexList()) { const s = g.stocks.get(x); if (s) d += one(s) * s.baseShares; }
      return (d / base) * 10_000;
    }
    const s = g.stocks.get(u);
    return s?.kind === 'stock' ? one(s) : 0;
  }
  /** Status des Basiswerts: null = handelbar, sonst Grund */
  closedReason(u) {
    const g = this.g;
    if (u === IDX) {
      if (g.afterHours()) return null;
      if (g.market.phase !== 'continuous') return 'Der WIBO-10 wird gerade nicht fortlaufend berechnet (Auktion oder Börse geschlossen)';
      if (indexList().some((x) => g.stocks.get(x)?.volaEndsAt)) return 'Volatilitätsunterbrechung in einem Indexwert – der Emittent stellt keine Kurse';
      return null;
    }
    const s = g.stocks.get(u);
    if (!s) return 'Basiswert unbekannt';
    const st = g.ex.status(s);
    if (st === 'continuous') return null;
    if (st === 'closed' && !s.allDay && g.ex.eveningQuote(s)) return null;   // Abend-/Wochenendhandel
    return st === 'vola' ? 'Volatilitätsunterbrechung im Basiswert – der Emittent stellt keine Kurse'
      : st === 'call' ? 'Im Basiswert läuft eine Auktion – Handel mit Hebelprodukten ruht' : 'Der Basiswert wird gerade nicht gehandelt';
  }

  // ================================================================ Ereignisse (Ereignisaufschlag)
  #evCfg() {
    const c = this.cfg;
    const num = (k, d) => (Number.isFinite(Number(c[k])) ? Number(c[k]) : d);
    return { on: c.derivEventOn !== false, earn: Math.max(0, num('derivEventEarn', 6)) / 100, m: Math.max(0, num('derivEventMult', 1.2)), turboDays: Math.max(0, Math.round(num('derivEventTurboDays', 1))) };
  }
  /** Beginn (Vorbörse) des Handelstags g.day + k (k ≥ 1); je Minute zwischengespeichert, ebenso die Ereignislisten */
  #dayStart(k) {
    const g = this.g, now = g.clock.now();
    const key = `${g.day}|${g.market.phase}|${Math.floor(now / 60_000)}`;
    if (this.evCache?.key !== key) this.evCache = { key, m: new Map(), ev: new Map() };
    const hit = this.evCache.m.get(k);
    if (hit !== undefined) return hit;
    const st = g.phaseInfo ?? g.clock.state(now);
    // nach Handelsschluss zeigt die Uhr schon auf den nächsten Handelstag, der Spieltag zählt erst zur Vorbörse hoch
    const off = g.market.phase === 'closed' && g.market.date && st.date !== g.market.date ? 1 : 0;
    const v = g.clock.tradingDayStart(Math.max(0, k - off), now);
    this.evCache.m.set(k, v);
    return v;
  }

  /**
   * Bekannte Termine des Basiswerts, die noch bevorstehen: [{kind, at, jump, day?, detail?}] – at = Zeitpunkt des
   * Kurssprungs (Zahlen und Ex-Tag zur Vorbörse, Hauptversammlung und Abstimmung zum Ende, Zinsentscheid im Handel).
   */
  events(u) {
    const ev = this.#evCfg();
    if (!ev.on) return [];
    const g = this.g, now = g.clock.now();
    this.#dayStart(1);
    const hit = this.evCache.ev.get(u);
    if (hit) return hit;
    const out = [];
    const dayEv = (kind, D, jump) => { const k = D - g.day; if (k >= 1 && jump > 0) out.push({ kind, at: this.#dayStart(k), day: D, jump }); };
    if (u === IDX) {
      const kc = (g.econ?.nextCbDay?.() ?? NaN) - g.day;
      if (Number.isFinite(kc) && kc >= 0) {
        const at = kc === 0 ? g.econ.cbAt : this.#dayStart(kc) + 1;
        if (at > now) out.push({ kind: 'cb', at, day: g.day + kc, jump: EVENT_JUMP.cb });
      }
    } else {
      const s = g.stocks.get(u);
      if (s?.kind === 'stock' && !s.delisted && s.fund) {
        const f = s.fund;
        if (Number.isFinite(f.nextEarningsDay)) dayEv('earn', f.nextEarningsDay, ev.earn);
        if (f.exDivDay && f.pendingDividend > 0) dayEv('exdiv', f.exDivDay, EVENT_JUMP.exdiv);
        for (const m of g.agm?.open ?? []) if (m.symbol === u && m.endsAt > now) out.push({ kind: 'agm', at: m.endsAt, jump: EVENT_JUMP.agm });
        for (const e of g.pol?.pipeline ?? []) {
          if (e.stage !== 'abstimmung' || !(e.endsAt > now)) continue;
          const eff = Math.abs(Number(e.bill?.effects?.[s.sector]) || 0), pr = clamp(Number(e.p) || 0.5, 0, 1);
          const j = Math.min(BILL_MAX, eff * Math.sqrt(pr * (1 - pr)));
          if (j >= 0.002) out.push({ kind: 'bill', at: e.endsAt, jump: j, detail: e.bill?.title ?? '' });
        }
      }
    }
    out.sort((a, b) => a.at - b.at);
    this.evCache.ev.set(u, out);
    return out;
  }

  /** Ereignisvarianz eines Optionsscheins bei Restlaufzeit `days` (Termine nach dem Bewertungszeitpunkt bis zur Fälligkeit) */
  #eventVar(p, days) {
    const list = this.events(p.u);
    if (!list.length) return { v: 0, list };
    const shift = Math.max(0, Math.round(this.daysLeft(p) - days));   // Theta: Bewertung „morgen“
    const t0 = shift > 0 ? this.#dayStart(shift) : this.g.clock.now();
    const tEnd = this.#dayStart(p.expDay - this.g.day + 1);           // Barausgleich zum Schluss des Fälligkeitstags
    const used = list.filter((e) => e.at > t0 && e.at < tEnd);
    const m = this.#evCfg().m;
    return { v: used.reduce((a, e) => a + (m * e.jump) ** 2, 0), list: used };
  }

  /** Turbos: Termine bis zum Beginn des Handelstags nach derivEventTurboDays → Gesamtsprung (Standardabweichung) */
  #turboJump(u) {
    const ev = this.#evCfg();
    const list = this.events(u);
    if (!list.length || !(ev.turboDays > 0)) return null;
    const until = this.#dayStart(ev.turboDays + 1);
    const used = list.filter((e) => e.at < until);
    if (!used.length) return null;
    return { j: ev.m * Math.sqrt(used.reduce((a, e) => a + e.jump ** 2, 0)), list: used };
  }

  /** Ereignisse für Anzeige und Orderticket */
  #evItems(list) { return list.map((e) => ({ kind: e.kind, label: EVENT_LABEL[e.kind] ?? e.kind, at: e.at, day: e.day ?? null, jumpPct: Math.round(e.jump * 1000) / 10, ...(e.detail ? { detail: e.detail } : {}) })); }

  // ================================================================ Zeit
  /** Anteil des laufenden Handelstags, der noch vor der Schlussauktion liegt (1 vor Eröffnung, 0 nach Schluss) */
  #todayLeft() {
    const g = this.g;
    const ph = g.market.phase;
    if (ph === 'preopen' || ph === 'opening') return 1;
    if (ph !== 'continuous') return 0;
    const st = g.phaseInfo ?? g.clock.state();
    const len = st.closeAt - st.openAt;
    return len > 0 ? clamp((st.closeAt - g.clock.now()) / len, 0, 1) : 0;
  }
  /** Restlaufzeit in Handelstagen (mit Bruchteil des laufenden Tags) */
  daysLeft(p) { return isWarrant(p.kind) ? Math.max(0, p.expDay - this.g.day) + this.#todayLeft() : null; }
  /** Datum (Beginn) des Fälligkeitstags */
  expTs(p) {
    const g = this.g, now = g.clock.now();
    const st = g.phaseInfo ?? g.clock.state(now);
    const off = g.market.phase === 'closed' && g.market.date && st.date !== g.market.date ? 1 : 0;
    return g.clock.tradingDayStart(Math.max(0, p.expDay - g.day - off), now);
  }

  // ================================================================ Bewertung
  /**
   * Kurse und Kennzahlen eines Produkts. spot/days überschreibbar (Tests, Theta).
   * @returns {{bid:number, ask:number, mid:number, spread:number, spot:number, intrinsic:number, lev:number|null, omega?:number, delta:number,
   *   theta?:number, premiumPct?:number, breakEven?:number, sigma?:number, daysLeft?:number, dist?:number}}
   */
  quote(p, opts = {}) {
    const q = this.#quote(p, opts);
    // Schutz gegen das Verschieben des Basiswerts mit eigenen Orders: Hat die Person (opts.pid) den Basiswert kurz zuvor
    // selbst gehandelt, quotiert ihr der Emittent vorsichtig aus aktuellem Kurs und Kurs vor ihrem Handel – Kauf zum
    // ungünstigeren, Verkauf zum ungünstigeren. Ein selbst hochgedrückter Kurs bringt so beim Verkauf eines Calls/Turbo
    // Long nichts. Alle anderen handeln zum normalen Kurs. (Nur Live-Kurse; spot vorgegeben = Rechnung.)
    if (!opts.pid || opts.spot !== undefined || p.status !== 'active' || q.ko) return q;
    const R = this.touchRef(opts.pid, p.u);
    const S = q.spot;
    if (!(S > 0) || !(R > 0) || Math.abs(R / S - 1) < 1e-9) return q;
    const up = p.kind === 'call' || p.kind === 'long';
    let sBid = up ? Math.min(S, R) : Math.max(S, R);
    const sAsk = up ? Math.max(S, R) : Math.min(S, R);
    // Turbos: höchstens den halben Abstand zur Knock-out-Schwelle abschlagen (der Referenzkurs kann jenseits liegen)
    if (!isWarrant(p.kind)) sBid = up ? Math.max(sBid, (S + p.strike) / 2) : Math.min(sBid, (S + p.strike) / 2);
    const qb = this.#quote(p, { ...opts, spot: sBid }), qa = this.#quote(p, { ...opts, spot: sAsk });
    return { ...q, bid: Math.min(q.bid, qb.bid), ask: Math.max(q.ask, qa.ask), ref: R, guarded: true };
  }

  /** Kurse zu einem bestimmten Kurs des Basiswerts (ohne Referenzkurs-Schutz) */
  #quote(p, { spot = this.spot(p.u), days = this.daysLeft(p), sigma = this.sigma(p.u), r = this.r(), events = true } = {}) {
    if (p.status !== 'active') return { bid: 0, ask: 0, mid: 0, spread: 0, spot, intrinsic: 0, lev: null, delta: 0, value: p.settle ?? 0 };
    const k = p.ratio;
    if (isWarrant(p.kind)) {
      const T = days / Math.max(1, this.cfg.daysPerYear);
      const div = this.divUntil(p.u, days);
      // Skew: implizite Vola des Basispreises (am Terminkurs ohne Dividende gemessen)
      sigma *= skewFactor(p.strike, Math.max(1e-9, spot - div), sigma, Math.max(T, 1 / Math.max(1, this.cfg.daysPerYear)), p.u);
      // Ereignisaufschlag: bekannte Termine bis zur Fälligkeit als zusätzliche Varianz (verteilt auf die Restlaufzeit)
      const ev = events && T > 1e-9 ? this.#eventVar(p, days) : { v: 0, list: [] };
      const sigmaBase = sigma;
      if (ev.v > 0) sigma = Math.sqrt(sigma * sigma + ev.v / T);
      const bs = blackScholes({ type: p.kind, S: spot, K: p.strike, T, r, sigma, div });
      const floor = floorValue(p.kind, spot, p.strike, div);
      const unit = Math.max(bs.price, floor);
      const mid = unit * k;
      let event = null;
      if (ev.v > 0) {
        const mid0 = Math.max(blackScholes({ type: p.kind, S: spot, K: p.strike, T, r, sigma: sigmaBase, div }).price, floor) * k;
        event = { add: mid - mid0, pct: mid0 > 0 ? (mid / mid0 - 1) * 100 : null, sigmaBase, items: this.#evItems(ev.list) };
      }
      const intrinsic = Math.max(0, p.kind === 'call' ? spot - p.strike : p.strike - spot) * k;
      const sdT = Math.max(0.03, sigma * Math.sqrt(Math.max(T, 1e-6)));
      const otm = Math.max(0, p.kind === 'call' ? Math.log(p.strike / Math.max(1e-9, spot - div)) : Math.log(Math.max(1e-9, spot - div) / p.strike));
      const spread = warrantSpread(otm / sdT, days);
      const q = quotePair(mid, spread, floor * k);
      // Zeitwertverlust: Wert morgen bei gleichem Kurs
      const T1 = Math.max(0, days - 1) / Math.max(1, this.cfg.daysPerYear);
      const div1 = div;   // dieselben Ex-Tage bis zur Fälligkeit: Das Theta zeigt nur den Zeitablauf, keinen Dividendentermin
      // morgen: Termine, die bis dahin vorbei sind, fallen aus der Varianz (der Vola-Crush steckt im Theta)
      const ev1 = ev.v > 0 && T1 > 1e-9 ? this.#eventVar(p, Math.max(0, days - 1)) : { v: 0 };
      const sigma1 = ev1.v > 0 ? Math.sqrt(sigmaBase * sigmaBase + ev1.v / T1) : sigmaBase;
      const next = Math.max(blackScholes({ type: p.kind, S: spot, K: p.strike, T: T1, r, sigma: sigma1, div: div1 }).price, floorValue(p.kind, spot, p.strike, div1)) * k;
      const delta = unit > floor + 1e-12 || floor === 0 ? bs.delta : (p.kind === 'call' ? 1 : -1);
      const ref = q.ask || mid;
      const omega = ref > 0 ? Math.abs(delta) * spot * k / ref : null;
      const breakEven = p.kind === 'call' ? p.strike + q.ask / k : p.strike - q.ask / k;
      const premiumPct = (p.kind === 'call' ? breakEven / spot - 1 : 1 - breakEven / spot) * 100;
      return { bid: q.bid, ask: q.ask, mid, spread, spot, intrinsic, lev: omega, omega, delta, theta: next - mid, premiumPct, breakEven, sigma, daysLeft: days, div, event };
    }
    const long = p.kind === 'long';
    const inner = (long ? spot - p.strike : p.strike - spot);
    const dist = inner / spot;
    if (inner <= 0) return { bid: 0, ask: 0, mid: 0, spread: 0, spot, intrinsic: 0, lev: null, delta: 0, dist: 0, ko: true };
    const mid = (inner + DERIV.turboPremium * spot) * k;
    const spread = turboSpread(dist);
    const q = quotePair(mid, spread, inner * k);
    // Ereignisaufschlag der Turbos: erwarteter Verlust des Emittenten, wenn der Kurs zum Termin über die Schwelle springt
    // (Lückenrisiko). Nur im Briefkurs – Inhaber gewinnen durch einen nahenden Termin nichts, Käufer zahlen ihn.
    let event = null;
    const tj = events ? this.#turboJump(p.u) : null;
    if (tj) {
      const add = gapLoss(dist, tj.j) * spot * k;
      if (add >= DERIV.tick / 2) {
        const before = q.ask;
        q.ask = r3(Math.max(q.ask, ceil3(q.ask + add)));
        event = { add: q.ask - before, pct: before > 0 ? (q.ask / before - 1) * 100 : null, askOnly: true, items: this.#evItems(tj.list) };
      }
    }
    const lev = q.ask > 0 ? spot * k / q.ask : null;
    const fin = this.finRate(p.kind);
    return {
      bid: q.bid, ask: q.ask, mid, spread, spot, intrinsic: inner * k, lev, delta: long ? 1 : -1, dist, ko: false,
      theta: -(Math.abs(fin) * p.strike * k) / Math.max(1, this.cfg.daysPerYear), premiumPct: (DERIV.turboPremium * spot * k) / Math.max(1e-9, q.ask) * 100,
      breakEven: long ? p.strike + q.ask / k : p.strike - q.ask / k, event,
    };
  }
  /** Finanzierungssatz p. a. für die tägliche Anpassung des Basispreises (Long: steigt, Short: sinkt – nie zugunsten des Inhabers) */
  finRate(kind) { return kind === 'long' ? Math.max(0, this.r() + DERIV.finSpread) : Math.min(0, this.r() - DERIV.finSpread); }

  name(p) {
    const strike = p.strike >= 1000 ? fmt(p.strike).replace(/,00$/, '') : fmt(p.strike);
    return `${KIND_LABEL[p.kind]} ${this.uName(p.u)} ${strike}`;
  }

  /** Öffentliche Ansicht eines Produkts mit Kursen */
  view(p, q = this.quote(p)) {
    const w = isWarrant(p.kind);
    return {
      id: p.id, name: this.name(p), kind: p.kind, u: p.u, uName: this.uName(p.u), strike: p.strike, ratio: p.ratio, status: p.status,
      tenor: p.tenor ?? null, expDay: p.expDay ?? null, daysLeft: w ? q.daysLeft ?? this.daysLeft(p) : null, expTs: w ? this.expTs(p) : null,
      ko: w ? null : p.strike, dist: w ? null : q.dist ?? null,
      bid: q.bid, ask: q.ask, spread: q.spread, spot: q.spot, intrinsic: q.intrinsic, lev: q.lev, delta: q.delta, theta: q.theta ?? null,
      premiumPct: q.premiumPct ?? null, breakEven: q.breakEven ?? null, sigma: q.sigma ?? null, issuedDay: p.issuedDay, event: q.event ?? null,
      settle: p.settle ?? null, endedAt: p.endedAt ?? null, spotSrc: p.status === 'active' && q.spot !== undefined ? this.spotSource(p.u) : null,
      ...(p.settleRef ? { settleRef: p.settleRef } : {}),
    };
  }

  // ================================================================ Emission (rollierend)
  #newId() { this.seq += 1; return `WH${this.seq.toString(36).toUpperCase().padStart(4, '0')}`; }
  #add(p) { this.products.set(p.id, p); this.g.metaDirty = true; return p; }

  tenors() {
    const y = Math.max(8, this.cfg.daysPerYear);
    return [{ key: '1M', d: Math.max(2, Math.round(y / 12)) }, { key: '1Q', d: Math.max(4, Math.round(y / 4)) }, { key: '1J', d: y }];
  }

  /** Fehlende Serien und Turbos auflegen (beim Laden, zu Handelsbeginn und regelmäßig) */
  issue({ warrants = true, turbos = true } = {}) {
    const g = this.g;
    const active = [...this.products.values()].filter((p) => p.status === 'active');
    if (warrants) {
      for (const u of warrantUnderlyings()) {
        const S = this.spot(u);
        if (!(S > 0)) continue;
        const sigma = this.sigma(u);
        for (const t of this.tenors()) {
          const series = active.filter((p) => p.u === u && p.tenor === t.key && isWarrant(p.kind));
          const maxExp = Math.max(-1, ...series.map((p) => p.expDay));
          let expDay = maxExp;
          if (!series.length || maxExp - g.day < t.d / 2) expDay = g.day + t.d;
          // Basispreise um den aktuellen Kurs (fehlt ein Basispreis am Geld, wird nachgelegt)
          const T = Math.max(1, expDay - g.day) / Math.max(1, this.cfg.daysPerYear);
          const sd = Math.max(0.03, sigma * Math.sqrt(T));
          const step = niceStep(S * 0.02);
          const have = series.filter((p) => p.expDay === expDay);
          const nearAtm = have.some((p) => Math.abs(Math.log(p.strike / S)) < 0.3 * sd);
          if (have.length && nearAtm) continue;
          const strikes = new Set(have.map((p) => p.strike));
          let n = new Set(have.map((p) => p.strike)).size;
          for (const z of STRIKE_SD) {
            const K = Math.round((S * Math.exp(z * sd)) / step) * step;
            const Kr = r4(K);
            if (!(Kr > 0) || strikes.has(Kr) || n >= MAX_STRIKES) continue;
            strikes.add(Kr); n++;
            const ratio = ratioFor(S);
            for (const kind of ['call', 'put']) this.#add({ id: this.#newId(), kind, u, strike: Kr, ratio, expDay, tenor: t.key, issuedDay: g.day, status: 'active' });
          }
        }
      }
    }
    if (turbos) {
      for (const u of turboUnderlyings()) {
        const S = this.spot(u);
        if (!(S > 0)) continue;
        const step = niceStep(S * 0.002);
        for (const kind of ['long', 'short']) {
          const list = active.filter((p) => p.u === u && p.kind === kind && p.status === 'active');
          // weit entfernte, von niemandem gehaltene Turbos vom Markt nehmen
          for (const p of list) {
            const lev = S / Math.abs(S - p.strike);
            if (lev < 1.6 && !this.#held(p.id)) { p.status = 'delisted'; p.endedAt = g.clock.now(); p.endDay = g.day; this.g.metaDirty = true; }
          }
          const live = list.filter((p) => p.status === 'active');
          for (const L of LEVERAGES) {
            if (live.length >= MAX_TURBOS) break;
            if (live.some((p) => { const lev = S / Math.abs(S - p.strike); return lev >= L * 0.8 && lev <= L * 1.25; })) continue;
            const K = r4(Math.round((kind === 'long' ? S * (1 - 1 / L) : S * (1 + 1 / L)) / step) * step);
            if (!(K > 0) || live.some((p) => p.strike === K)) continue;
            live.push(this.#add({ id: this.#newId(), kind, u, strike: K, ratio: ratioFor(S), issuedDay: g.day, status: 'active' }));
          }
        }
      }
    }
  }

  #held(id) {
    for (const acc of this.g.allAccounts()) if (acc.derivs?.[id]?.qty > 0) return true;
    return false;
  }

  // ================================================================ Laden & Takt
  /** Nach dem Laden: Produkte erzeugen (auch für alte Spielstände ohne Hebelprodukte), verwaiste Positionen erstatten */
  init() {
    const g = this.g;
    for (const u of new Set([...warrantUnderlyings(), ...turboUnderlyings()])) {
      const S = this.spot(u);
      if (!this.vol[u] && S > 0) this.vol[u] = { v: this.#baseVol(u) ** 2, last: S };
    }
    this.issue();
    for (const acc of g.allAccounts()) {
      for (const [id, pos] of Object.entries(acc.derivs ?? {})) {
        if (this.products.has(id)) continue;
        // Produkt fehlt (z. B. Spielstand ohne Emittentendaten): Einsatz zurück
        acc.cash += pos.qty * pos.avgCost;
        delete acc.derivs[id];
        g.markDirty(acc);
      }
    }
  }

  /** Zu Beginn eines Handelstags: Finanzierungsanpassung der Turbos, Knock-outs prüfen, neue Serien auflegen */
  onNewDay() {
    const g = this.g;
    if (this.lastFin !== g.day) {
      this.lastFin = g.day;
      const dpy = Math.max(1, this.cfg.daysPerYear);
      for (const p of this.products.values()) {
        if (p.status !== 'active' || isWarrant(p.kind)) continue;
        p.strike = r4(p.strike * (1 + this.finRate(p.kind) / dpy));
      }
      g.metaDirty = true;
    }
    this.#checkKnockouts(true);
    this.issue();
    this.#prune();
  }

  /** Nach der Schlussauktion: Verfall mit Barausgleich, realisierte Volatilität fortschreiben */
  onClose() {
    const g = this.g;
    for (const p of [...this.products.values()]) {
      if (p.status === 'active' && isWarrant(p.kind) && p.expDay <= g.day) this.#expire(p, this.settleRef(p.u));
    }
    for (const u of new Set([...warrantUnderlyings(), ...turboUnderlyings()])) {
      const c = this.closeOf(u);
      const st = this.vol[u];
      if (!(c > 0)) continue;
      // Zahlentag: Der Sprung ist als Ereignisaufschlag getrennt bepreist und zählt nicht zur laufenden Schwankung –
      // sonst stiege die Vola nach den Zahlen sofort wieder an und der Vola-Crush bliebe aus
      const su = u === IDX ? null : g.stocks.get(u);
      const earnDay = this.#evCfg().on && su?.fund?.quarters?.at(-1)?.day === g.day;
      if (st?.last > 0 && earnDay) st.last = c;
      else if (st?.last > 0) {
        const ret = Math.log(c / st.last);
        st.v = 0.92 * st.v + 0.08 * ret * ret * Math.max(1, this.cfg.daysPerYear);
        st.last = c;
      } else this.vol[u] = { v: this.#baseVol(u) ** 2, last: c };
    }
    g.metaDirty = true;
  }

  // ================================================================ Referenzkurs & Emissionsvolumen
  /** Schutzfrist nach eigenem Handel im Basiswert (Handelstage): derivSelfWindow × Abklingzeit des Market Impact */
  #window() { return (this.cfg.derivSelfWindow ?? 3) * (this.cfg.impactHalfLifeDays ?? 0.005); }

  /**
   * Eigene Order im Basiswert (exchange.js, vor der Ausführung): Kurs davor merken. Innerhalb der Schutzfrist bleibt der
   * erste Kurs die Referenz, jede weitere Order verlängert die Frist. Index: Handel in einem Indexwert zählt für den WIBO-10.
   */
  touch(pid, sym, px) {
    if (!pid || !(px > 0) || !(this.#window() > 0)) return;
    const now = this.g.clock.now();
    const set = (u, v) => {
      const k = `${pid}\t${u}`, e = this.touches.get(k);
      if (e && this.#guarded(pid, u, e, now)) e.t = now; else this.touches.set(k, { t: now, ref: v });
    };
    // Referenz ist der Kurs, an dem der Emittent gerade bepreist (abends die Mitte des Market Makers, sonst der letzte Kurs)
    const sp = this.spot(sym);
    set(sym, sp > 0 ? sp : px);
    if (INDEX_SYMBOLS.has(sym)) set(IDX, this.spot(IDX));
    if (this.touches.size > 5000) for (const [k, e] of this.touches) if (!this.#active(e, now)) this.touches.delete(k);
  }
  #active(e, now) { return this.g.clock.dayFraction(Math.max(0, now - e.t)) < this.#window(); }
  /** Schutzfrist läuft – oder der eigene Auftrag im Basiswert wirkt noch dauerhaft nach (exchange.metaActive) */
  #guarded(pid, u, e, now) { return this.#active(e, now) || (u !== IDX && !!this.g.ex?.metaActive?.(pid, u)); }
  /** Referenzkurs aus der Schutzfrist (oder null) */
  touchRef(pid, u) {
    const e = this.touches.get(`${pid}\t${u}`);
    return e && this.#guarded(pid, u, e, this.g.clock.now()) ? e.ref : null;
  }

  /** Markttiefe des Basiswerts in € (Index: Summe der Indexwerte) */
  depth(u) {
    if (u === IDX) return indexList().reduce((a, x) => a + (this.g.stocks.get(x) ? depthNotional(this.g.stocks.get(x)) : 0), 0);
    const s = this.g.stocks.get(u);
    return s ? depthNotional(s) : 0;
  }
  /** Emissionsvolumen je Spieler und Basiswert: höchstens so viel Basiswert-Volumen (€, deltagewichtet) */
  cap(u) { return (this.cfg.derivDepthMult ?? 5) * this.depth(u); }
  /** Basiswert-Volumen eines Scheins in € (Bezugsverhältnis × Kurs × |Delta|) */
  unitExposure(p, q = this.quote(p)) { return Math.abs(q.delta ?? 0) * p.ratio * (q.spot > 0 ? q.spot : 0); }
  /** Basiswert-Volumen aller Hebelprodukte einer Person (alle Konten) auf einen Basiswert */
  exposure(pid, u) {
    let v = 0;
    for (const acc of this.g.allAccounts()) {
      if (this.g.ownerOf(acc) !== pid) continue;
      for (const [id, pos] of Object.entries(acc.derivs ?? {})) {
        const p = this.products.get(id);
        if (p?.u === u && p.status === 'active' && pos.qty > 0) v += pos.qty * this.unitExposure(p);
      }
    }
    return v;
  }

  tick() {
    const g = this.g;
    this.#checkKnockouts(false);
    // verpasster Verfall (z. B. Server war zum Handelsschluss aus)
    for (const p of this.products.values()) if (p.status === 'active' && isWarrant(p.kind) && p.expDay < g.day) this.#expire(p, { px: this.closeOf(p.u), kind: 'close', close: this.closeOf(p.u), min: 0 });
    if (g.tickCount % 30 === 0) this.issue({ warrants: false });
  }

  /** Tiefst-/Höchstkurs je Basiswert seit der letzten Prüfung (aus den Umsätzen) */
  #range(u, since) {
    const S = this.spot(u);
    let lo = S, hi = S;
    if (u !== IDX) {
      const from = Math.max(since, this.koFrom?.get(u) ?? 0);   // nach einem Ex-Tag nur Umsätze nach dem Abschlag
      for (const t of this.g.stocks.get(u)?.tape ?? []) {
        if (t.ts <= from) break;
        if (t.price < lo) lo = t.price;
        if (t.price > hi) hi = t.price;
      }
    }
    return { lo, hi };
  }

  /**
   * Wird der Basiswert gerade börslich gehandelt? Dann gelten für Knock-outs die Umsätze (offex.js). Krypto handelt durchgehend.
   */
  #live(u) {
    const g = this.g;
    if (u === IDX) return g.market.phase === 'continuous';
    const s = g.stocks.get(u);
    return !!s && (s.allDay || g.market.phase === 'continuous');
  }
  /**
   * Maßgeblicher Kurs für Knock-outs in der jeweiligen Handelsphase: 'live' (Börsenhandel, Umsätze), 'evening' (Abend-/
   * Wochenendhandel: Mitte des Market Makers, an der der Emittent den Schein auch bepreist – einzelne Abendabschlüsse zu Geld
   * oder Brief zählen nicht) oder null (Nacht, Vorbörse, Auktion: kein Handel, die Lücke wirkt mit dem Eröffnungskurs).
   */
  #koPhase(u) {
    if (this.#live(u)) return 'live';
    return this.spotSource(u) === 'evening' ? 'evening' : null;
  }

  /** nach der Eröffnungsauktion (game/day.js): Schwellen sofort mit dem Eröffnungskurs prüfen */
  onOpen() { this.#checkKnockouts(false, true); }

  #checkKnockouts(spotOnly, open = false) {
    const now = this.g.clock.now();
    const since = this.lastKoTs || now;
    this.lastKoTs = now;
    const ranges = new Map();
    for (const p of [...this.products.values()]) {
      if (p.status !== 'active' || isWarrant(p.kind)) continue;
      const phase = this.#koPhase(p.u);
      if (!phase) continue;
      if (phase === 'evening') {
        const S = this.spot(p.u);
        if (S > 0 && (p.kind === 'long' ? S <= p.strike : S >= p.strike)) this.#knockout(p, S, false, 'evening');
        continue;
      }
      if (open && !ranges.has(p.u)) {
        // Eröffnung: nur der Eröffnungskurs zählt (Abendtrades auf dem Band sind außerbörslich)
        const S = this.spot(p.u);
        ranges.set(p.u, { lo: S, hi: S });
      }
      if (!ranges.has(p.u)) ranges.set(p.u, spotOnly ? { lo: this.spot(p.u), hi: this.spot(p.u) } : this.#range(p.u, since));
      const { lo, hi } = ranges.get(p.u);
      if (p.kind === 'long' ? lo <= p.strike : hi >= p.strike) this.#knockout(p, p.kind === 'long' ? Math.min(lo, p.strike) : Math.max(hi, p.strike), open);
    }
  }

  /** Einzelprodukt sofort prüfen (vor jeder Order) */
  checkKo(p) {
    const phase = p.status === 'active' && !isWarrant(p.kind) ? this.#koPhase(p.u) : null;
    if (!phase) return false;
    const S = this.spot(p.u);
    if (p.kind === 'long' ? S <= p.strike : S >= p.strike) { this.#knockout(p, S, false, phase === 'evening' ? 'evening' : null); return true; }
    return false;
  }

  #prune() {
    const g = this.g;
    for (const [id, p] of this.products) {
      if (p.status === 'active') continue;
      // ältere Spielstände: vom Markt genommene Turbos hatten keinen Endtag und blieben für immer im Spielstand
      if (!Number.isFinite(p.endDay)) { p.endDay = g.day; g.metaDirty = true; continue; }
      if (p.endDay < g.day - 2) this.products.delete(id);
    }
  }

  /** Inhaber eines Produkts (alle Konten) */
  *#holders(id) {
    for (const acc of this.g.allAccounts()) {
      const pos = acc.derivs?.[id];
      if (pos?.qty > 0) yield [acc, pos];
    }
  }

  /** Position ausbuchen (Verfall, Knock-out, Saisonende); liefert die Gutschrift */
  #bookOut(acc, p, px, kind) {
    const g = this.g;
    const pos = acc.derivs?.[p.id];
    if (!pos?.qty) return 0;
    const qty = pos.qty;
    const realized = qty * (px - pos.avgCost);
    acc.cash += qty * px;
    acc.realized = (acc.realized ?? 0) + realized;
    delete acc.derivs[p.id];
    g.recordFill({ ts: g.clock.now(), owner: g.ownerOf(acc), account: acc.id, symbol: p.id, side: 'sell', qty, price: px, fee: 0, realized, kind });
    g.markDirty(acc);
    g.todo?.touch(g.ownerOf(acc));
    return { qty, realized, amount: qty * px };
  }

  #knockout(p, at, open = false, venue = null) {
    const g = this.g;
    // Lücke zur Eröffnung: der Eröffnungskurs lag schon jenseits der Schwelle (offex.js)
    const gap = open && Math.abs(at - p.strike) > 1e-9 ? Math.round(gapPct(p.strike, at) * 100) / 100 : null;
    p.status = 'ko';
    p.endedAt = g.clock.now();
    p.endDay = g.day;
    p.koSpot = at;
    if (venue) p.koVenue = venue;
    p.settle = 0;
    g.metaDirty = true;
    for (const [acc] of [...this.#holders(p.id)]) {
      const r = this.#bookOut(acc, p, 0, 'derivKO');
      const owner = g.ownerOf(acc);
      const pl = g.players.get(owner);
      const where = acc.kind === 'fund' ? ' (Clan-Fonds)' : acc.owner ? ' (Battle-Depot)' : '';
      const hit = venue === 'evening' ? `hat im ${this.g.afterHours() === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} die Knock-out-Schwelle von ${fmt(p.strike)} berührt (Mitte des Market Makers ${fmt(at)} – an diesem Kurs stellt der Emittent abends seine Preise)`
        : gap === null ? `hat die Knock-out-Schwelle von ${fmt(p.strike)} berührt (${fmt(at)})`
        : `hat zur Eröffnung jenseits der Knock-out-Schwelle von ${fmt(p.strike)} eröffnet (Eröffnungskurs ${fmt(at)}, Lücke ${gap > 0 ? '+' : gap < 0 ? '−' : ''}${fmt(Math.abs(gap))} %)`;
      const text = `${this.uName(p.u)} ${hit}. Deine ${r.qty} Stück verfallen wertlos – Verlust ${fmt(-r.realized)} €${where}.`;
      g.notify(owner, { kind: 'deriv', title: `Knock-out: ${this.name(p)}`, text, action: { symbol: p.u === IDX ? indexList()[0] : p.u } });
      g.sendTo(owner, { type: 'derivKO', id: p.id, name: this.name(p), u: p.u, strike: p.strike, spot: at, ...(gap !== null ? { gap } : {}), ...(venue ? { venue } : {}), qty: r.qty, loss: -r.realized, account: acc.kind === 'fund' ? 'fund' : acc.owner ? 'battle' : 'main' });
      if (pl) {
        pl.derivHits = [...(pl.derivHits ?? []).filter((x) => x.day === g.day), { id: p.id, name: this.name(p), u: p.u, qty: r.qty, loss: -r.realized, day: g.day, kind: 'ko' }].slice(-10);
        g.unlock(pl, 'lever_ko');
      }
    }
  }

  /**
   * Verfall mit Barausgleich zum Referenzkurs ref (settleRef). Schutz gegen das Verschieben des Basiswerts mit eigenen
   * Orders (wie bei den Kursen, quote): Hat ein Inhaber den Basiswert im Abrechnungsfenster selbst gehandelt, rechnet der
   * Emittent ihm zum ungünstigeren von Referenzkurs und Kurs vor seinem Handel ab.
   */
  #expire(p, ref) {
    const g = this.g;
    const close = ref.px;
    const call = p.kind === 'call';
    const pay = (S) => r4(Math.max(0, call ? S - p.strike : p.strike - S) * p.ratio);
    const px = pay(close);
    p.status = 'expired';
    p.endedAt = g.clock.now();
    p.endDay = g.day;
    p.settle = px;
    p.settleSpot = close;
    p.settleRef = { kind: ref.kind, min: ref.min ?? 0, close: ref.close ?? close };
    g.metaDirty = true;
    const lc = p.u === IDX ? null : this.lastCont?.get(p.u);
    const from = Math.min(g.clock.now(), lc ?? g.clock.now()) - Math.max(this.settleWindowMs(), 1);
    const refTxt = ref.kind === 'vwap' ? `Referenzkurs ${fmt(close)} (Durchschnittskurs der letzten ${ref.min} Handelsminuten samt Schlussauktion, Schlusskurs ${fmt(ref.close)})` : `Schlusskurs ${fmt(close)}`;
    for (const [acc] of [...this.#holders(p.id)]) {
      const owner = g.ownerOf(acc);
      // eigener Handel im Basiswert während des Abrechnungsfensters: ungünstigerer Kurs (Kurs vor dem eigenen Handel)
      const e = this.touches.get(`${owner}\t${p.u}`);
      const R = e && e.t >= from && e.ref > 0 ? e.ref : null;
      const S = R === null ? close : call ? Math.min(close, R) : Math.max(close, R);
      const guarded = R !== null && Math.abs(S - close) > 1e-9;
      const unitPx = guarded ? pay(S) : px;
      const r = this.#bookOut(acc, p, unitPx, 'derivExpiry');
      const pl = g.players.get(owner);
      const guardTxt = guarded ? ` Weil du ${this.uName(p.u)} kurz vor Schluss selbst gehandelt hast, rechnet der Emittent dir zum Kurs vor deinem Handel ab (${fmt(S)}) – so bringt ein selbst verschobener Kurs nichts.` : '';
      const text = unitPx > 0
        ? `Barausgleich zum ${refTxt}: ${fmt(unitPx)} € je Schein, zusammen ${fmt(r.amount)} € gutgeschrieben (${r.realized >= 0 ? '+' : '−'}${fmt(Math.abs(r.realized))} €).${guardTxt}`
        : `${refTxt.charAt(0).toUpperCase()}${refTxt.slice(1)} – der Schein ist wertlos verfallen (Verlust ${fmt(-r.realized)} €).${guardTxt}`;
      g.notify(owner, {
        kind: 'deriv', title: `Fällig: ${this.name(p)}`, text,
        facts: [
          [ref.kind === 'vwap' ? `Referenzkurs (Ø ${ref.min} min)` : 'Schlusskurs Basiswert', `${fmt(close)} (Basispreis ${fmt(p.strike)})`],
          ref.kind === 'vwap' && ['Schlusskurs Basiswert', fmt(ref.close)],
          guarded && ['Eigener Handel im Basiswert', `abgerechnet zu ${fmt(S)} (Kurs vor deinem Handel)`, 'neg'],
          ['Auszahlung', unitPx > 0 ? `${fmt(unitPx)} € je Schein × ${r.qty} = ${fmt(r.amount)} €` : 'keine – wertlos verfallen', unitPx > 0 ? 'pos' : 'neg'],
          ['Dein Ergebnis', `${r.realized >= 0 ? '+' : '−'}${fmt(Math.abs(r.realized))} €`, r.realized > 0 ? 'pos' : r.realized < 0 ? 'neg' : null],
        ].filter(Boolean),
        action: { symbol: p.u === IDX ? indexList()[0] : p.u },
      });
      g.sendTo(owner, { type: 'derivExpiry', id: p.id, name: this.name(p), qty: r.qty, price: unitPx, amount: r.amount, realized: r.realized, ref: close, refKind: ref.kind, ...(guarded ? { guarded: true } : {}) });
      if (pl) pl.derivHits = [...(pl.derivHits ?? []).filter((x) => x.day === g.day), { id: p.id, name: this.name(p), u: p.u, qty: r.qty, pnl: r.realized, day: g.day, kind: 'expiry' }].slice(-10);
    }
  }

  /**
   * Basiswert von der Börse genommen (delist.js): alle laufenden Scheine und Turbos auf ihn zum Abfindungskurs mit ihrem
   * inneren Wert abrechnen (Optionsschein: Differenz zum Basispreis × Bezugsverhältnis; Turbo ebenso, ohne Aufgeld).
   * Liefert die Zahl der abgerechneten Produkte.
   */
  onDelist(u, price) {
    const g = this.g;
    let n = 0;
    for (const p of [...this.products.values()]) {
      if (p.u !== u || p.status !== 'active') continue;
      const up = p.kind === 'call' || p.kind === 'long';
      const px = r4(Math.max(0, up ? price - p.strike : p.strike - price) * p.ratio);
      Object.assign(p, { status: 'expired', endedAt: g.clock.now(), endDay: g.day, settle: px, settleSpot: price, delisted: true });
      g.metaDirty = true;
      n++;
      for (const [acc] of [...this.#holders(p.id)]) {
        const r = this.#bookOut(acc, p, px, 'derivDelist');
        const owner = g.ownerOf(acc);
        const pl = g.players.get(owner);
        if (pl && !pl.rival) g.notify(owner, { kind: 'deriv', title: `Abgerechnet: ${this.name(p)}`, text: `Der Basiswert wurde von der Börse genommen. Abrechnung zum Abfindungskurs ${fmt(price)} €: ${fmt(px)} € je Schein, zusammen ${fmt(r.amount)} € (${r.realized >= 0 ? '+' : '−'}${fmt(Math.abs(r.realized))} €).` });
      }
    }
    return n;
  }

  /**
   * Kapitalmaßnahme im Basiswert (Abspaltung, spinoff.js): Der Kurs springt um den Faktor f, ohne dass sich der Wert für
   * die Aktionäre ändert. Laufende Scheine und Turbos werden wie an der Terminbörse angepasst: Basispreis bzw.
   * Knock-out-Schwelle × f, Bezugsverhältnis ÷ f. Innerer Wert und Abstand zur Schwelle bleiben gleich, niemand gewinnt
   * oder verliert durch die Maßnahme. Liefert die Zahl der angepassten Produkte; Inhaber werden benachrichtigt.
   */
  adjustUnderlying(u, f, why = 'Kapitalmaßnahme') {
    const g = this.g;
    if (!(f > 0) || Math.abs(f - 1) < 1e-9) return 0;
    let n = 0;
    const told = new Set();
    for (const p of this.products.values()) {
      if (p.u !== u || p.status !== 'active') continue;
      const before = this.name(p);
      p.strike = r4(p.strike * f);
      p.ratio = p.ratio / f;
      p.adjusted = [...(p.adjusted ?? []), { day: g.day, f, why }].slice(-4);
      n++;
      for (const [acc] of [...this.#holders(p.id)]) {
        const owner = g.ownerOf(acc);
        const pl = g.players.get(owner);
        if (!pl || pl.rival || told.has(`${owner}|${p.id}`)) continue;
        told.add(`${owner}|${p.id}`);
        g.notify(owner, { kind: 'deriv', title: `Angepasst: ${before}`, text: `${why}: Basispreis ${p.kind === 'long' || p.kind === 'short' ? '(Knock-out-Schwelle) ' : ''}jetzt ${fmt(p.strike)}, Bezugsverhältnis ${p.ratio.toLocaleString('de-DE', { maximumFractionDigits: 4 })}. Der Wert deines Scheins bleibt gleich.` });
      }
    }
    if (this.vol[u]?.last > 0) this.vol[u].last *= f;   // realisierte Schwankung: der Sprung ist keine Kursbewegung
    for (const [k, e] of this.touches) if (k.endsWith(`\t${u}`)) e.ref *= f;   // Referenzkurse der Schutzfrist ebenso
    if (n) g.metaDirty = true;
    return n;
  }

  /**
   * Ex-Tag im Basiswert (exchange.exDividend, unmittelbar VOR dem Abschlag): Der Kurs fällt gleich um `drop` €, ohne dass
   * die Firma an Wert verliert. Turbos werden wie beim Emittenten angepasst: Basispreis und Knock-out-Schwelle sinken um
   * denselben Betrag, beim WIBO-10 um den Anteil der Aktie am Index. Abstand zur Schwelle und Wert bleiben gleich – sonst
   * gewänne „Short“ den Abschlag planbar über Nacht und „Long“ verlöre ihn. Optionsscheine bleiben, wie sie sind: Dort ist
   * die Dividende im Preis berücksichtigt (divUntil).
   */
  exDividend(s, drop, label = 'Dividende') {
    const g = this.g;
    if (!(drop > 0)) return 0;
    // Schwellen, die schon vor dem Abschlag berührt wurden, noch mit den alten Kursen abrechnen …
    if (this.#koPhase(s.symbol) === 'live') this.#checkKnockouts(false);
    // … danach zählen nur Umsätze ab jetzt (Umsätze vor dem Abschlag lägen über der gesenkten Schwelle)
    (this.koFrom ??= new Map()).set(s.symbol, g.clock.now());
    const cuts = [[s.symbol, drop]];
    if (s.kind === 'stock' && INDEX_SYMBOLS.has(s.symbol)) cuts.push([IDX, (drop * s.baseShares / g.indexBase()) * 10_000]);
    let n = 0;
    for (const [u, d] of cuts) {
      const told = new Map();
      for (const p of this.products.values()) {
        if (p.u !== u || p.status !== 'active' || isWarrant(p.kind)) continue;
        const before = this.name(p), x = p.strike - d;
        // zur sicheren Seite runden: Die Anpassung allein darf keine Schwelle an den Kurs heranschieben
        p.strike = Math.max(1e-4, (p.kind === 'long' ? Math.floor(x * 1e4 + 1e-6) : Math.ceil(x * 1e4 - 1e-6)) / 1e4);
        n++;
        if (u === IDX) continue;   // Index: wenige Punkte, ohne Nachricht
        for (const [acc] of this.#holders(p.id)) {
          const owner = g.ownerOf(acc), pl = g.players.get(owner);
          if (pl && !pl.rival) told.set(owner, (told.get(owner) ?? new Set()).add(`${before}: Knock-out-Schwelle jetzt ${fmt(p.strike)}`));
        }
      }
      for (const [owner, lines] of told) g.notify(owner, { kind: 'deriv', title: `Turbo angepasst: ${this.uName(u)}`, text: `Ex-Tag (${label} ${fmt(drop)} € je Aktie): ${[...lines].join(' · ')}. Der Kurs der Aktie wird um denselben Betrag abgeschlagen, der Wert deines Turbos bleibt gleich.`, action: { symbol: s.symbol } });
      for (const [k, e] of this.touches) if (k.endsWith(`\t${u}`)) e.ref = Math.max(1e-4, e.ref - d);   // Referenzkurse der Schutzfrist ebenso
    }
    if (n) g.metaDirty = true;
    return n;
  }

  /** Saisonende: alle Hebelprodukte aller Konten zum Geldkurs ausbuchen */
  liquidateAll(reason = 'season') {
    for (const acc of this.g.allAccounts()) {
      for (const id of Object.keys(acc.derivs ?? {})) {
        const p = this.products.get(id);
        if (!p) { delete acc.derivs[id]; continue; }
        const q = this.quote(p);
        this.#bookOut(acc, p, q.bid ?? 0, reason === 'season' ? 'derivSeason' : 'derivClose');
      }
    }
  }

  // ================================================================ Depot
  /** Wert aller Hebelprodukte eines Kontos zum Geldkurs */
  value(acc) {
    let v = 0;
    for (const [id, pos] of Object.entries(acc.derivs ?? {})) {
      const p = this.products.get(id);
      if (!p || !(pos.qty > 0)) continue;
      v += pos.qty * (this.quote(p).bid ?? 0);
    }
    return v;
  }

  positions(acc) {
    const out = [];
    for (const [id, pos] of Object.entries(acc.derivs ?? {})) {
      const p = this.products.get(id);
      if (!p || !(pos.qty > 0)) continue;
      const q = this.quote(p);
      const v = this.view(p, q);
      out.push({ ...v, qty: pos.qty, avgCost: pos.avgCost, value: pos.qty * q.bid, pnl: pos.qty * (q.bid - pos.avgCost), pnlPct: pos.avgCost > 0 ? (q.bid / pos.avgCost - 1) * 100 : 0, cost: pos.qty * pos.avgCost });
    }
    return out.sort((a, b) => b.value - a.value);
  }

  /** Produktliste für den Reiter „Hebelprodukte“ */
  list(u, p = null) {
    const g = this.g;
    u = u === 'WIBO-10' ? IDX : u;
    if (u !== IDX && !g.stocks.has(u)) throw new Error('Unbekannter Basiswert');
    const held = p?.derivs ?? {};
    const items = [...this.products.values()].filter((x) => x.u === u && x.status === 'active').map((x) => ({ ...this.view(x), held: held[x.id]?.qty ?? 0 }));
    const kindOrder = { call: 0, put: 1, long: 2, short: 3 };
    items.sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || (a.expDay ?? 0) - (b.expDay ?? 0) || a.strike - b.strike);
    const hasW = warrantUnderlyings().includes(u), hasT = turboUnderlyings().includes(u);
    return {
      u, uName: this.uName(u), uLabel: this.uLabel(u), spot: this.spot(u), spotSrc: this.spotSource(u), sigma: this.sigma(u), rate: this.r(), issuer: ISSUER,
      closed: hasW || hasT ? this.closedReason(u) : null, warrants: hasW, turbos: hasT, items,
      indexLink: INDEX_SYMBOLS.has(u), tenors: this.tenors(), limits: { maxOrder: DERIV.maxOrder, maxPerUnderlying: DERIV.maxPerUnderlying, cap: this.cap(u), used: p ? this.exposure(p.id, u) : 0 },
      ack: !!p?.derivAck, day: g.day,
    };
  }

  detail(id, p = null) {
    const x = this.products.get(String(id ?? ''));
    if (!x) throw new Error('Unbekanntes Produkt');
    if (x.status === 'active') this.checkKo(x);
    return { ...this.view(x), held: p?.derivs?.[x.id]?.qty ?? 0, closed: x.status === 'active' ? this.closedReason(x.u) : 'Produkt ist nicht mehr handelbar' };
  }

  // ================================================================ Handel mit dem Emittenten
  #rateCheck(p) {
    const now = this.g.clock.now();
    const st = this.rate.get(p.id) ?? { times: [], day: this.g.day, n: 0 };
    if (st.day !== this.g.day) { st.day = this.g.day; st.n = 0; }
    st.times = st.times.filter((t) => now - t < 60_000);
    if (st.times.length >= DERIV.perMinute) throw new Error(`Höchstens ${DERIV.perMinute} Orders in Hebelprodukten pro Minute – bitte kurz warten`);
    if (st.n >= DERIV.perDay) throw new Error(`Höchstens ${DERIV.perDay} Orders in Hebelprodukten pro Handelstag`);
    st.times.push(now); st.n++;
    this.rate.set(p.id, st);
    if (this.rate.size > 5000) this.rate.clear();
  }

  /**
   * Kauf oder Verkauf beim Emittenten – sofort oder gar nicht. o: { id, side, qty, account?, limit?, ack? }
   * limit: schlechtester akzeptierter Preis (sonst gilt der aktuelle Geld- bzw. Briefkurs).
   */
  order(pl, o = {}) {
    const g = this.g, cfg = this.cfg;
    const acc = g.resolveAccount(pl, o.account, o.accountId);
    if (acc.kind === 'fund') throw new Error('Im Clan-Fonds sind Hebelprodukte nicht erlaubt – Fondsgeld der Mitglieder soll nicht mit Totalverlustrisiko gehebelt werden');
    const p = this.products.get(String(o.id ?? ''));
    if (!p) throw new Error('Unbekanntes Produkt');
    const side = o.side;
    if (side !== 'buy' && side !== 'sell') throw new Error('Ungültige Seite');
    const qty = Math.floor(Number(o.qty));
    if (!(qty >= 1 && qty <= DERIV.maxQty)) throw new Error('Ungültige Stückzahl');
    if (p.status === 'active') this.checkKo(p);
    if (p.status !== 'active') throw new Error(p.status === 'ko' ? 'Knock-out: Der Turbo ist verfallen' : 'Dieses Produkt ist nicht mehr handelbar');
    if (side === 'buy') {
      if (acc.locked) throw new Error('Depot gesperrt: Eigenkapital ist negativ – nur das Abbauen von Positionen ist erlaubt');
      if (acc.rules?.noLever) throw new Error('In diesem Battle-Modus sind Hebelprodukte nicht erlaubt');
      if (acc.rules?.symbols && !acc.rules.symbols.includes(p.u)) throw new Error(`Im Battle nur erlaubt: ${acc.rules.label ?? acc.rules.symbols.join(', ')}`);
      if (acc.rules?.noShort && (p.kind === 'put' || p.kind === 'short')) throw new Error('In diesem Battle-Modus sind nur steigende Wetten erlaubt (Call, Turbo Long)');
    }
    const why = this.closedReason(p.u);
    if (why) throw new Error(why);
    const q = this.quote(p, { pid: g.ownerOf(acc) });   // Schutzfrist nach eigenem Handel im Basiswert
    const owned = acc.derivs?.[p.id]?.qty ?? 0;
    let px;
    if (side === 'buy') {
      if (!isWarrant(p.kind) && q.dist < DERIV.minKoDist) throw new Error('Zu nah an der Knock-out-Schwelle – der Emittent nimmt nur noch Verkäufe an');
      px = q.ask;
      if (!(px > 0)) throw new Error('Der Emittent stellt gerade keinen Briefkurs');
    } else {
      if (qty > owned) throw new Error(owned ? `Du hast nur ${owned} Stück – Leerverkauf von Hebelprodukten ist nicht möglich` : 'Nicht im Depot – Leerverkauf von Hebelprodukten ist nicht möglich');
      px = q.bid;
      if (!(px > 0)) throw new Error('Der Schein ist praktisch wertlos – der Emittent stellt keinen Geldkurs (Ausbuchung bei Fälligkeit)');
    }
    if (o.limit !== undefined && o.limit !== null && o.limit !== '') {
      const lim = Number(o.limit);
      if (!(lim > 0)) throw new Error('Ungültiges Limit');
      if (side === 'buy' ? px > lim + 1e-9 : px < lim - 1e-9) throw new Error(`Der Kurs hat sich bewegt: Der Emittent ${side === 'buy' ? 'verkauft' : 'kauft'} jetzt zu ${fmt3(px)} € – dein Limit ${fmt3(lim)} € wird nicht erreicht`);
    }
    const notional = qty * px;
    if (side === 'buy' && notional > DERIV.maxOrder) throw new Error(`Höchstens ${fmt(DERIV.maxOrder)} € je Order – bei ${fmt3(px)} € also ${Math.floor(DERIV.maxOrder / px)} Stück`);
    const fee = notional * cfg.feeRate + cfg.fixedFee;
    if (side === 'buy') {
      if (notional + fee > g.freeCash(acc) + 1e-6) throw new Error('Nicht genug Kaufkraft');
      const cap = this.cap(p.u), add = qty * this.unitExposure(p, q);
      if (cap > 0 && add > 0) {
        const used = this.exposure(g.ownerOf(acc), p.u);
        if (used + add > cap + 1e-6) {
          const n = Math.max(0, Math.floor((cap - used) / (add / qty)));
          throw new Error(`Für diesen Basiswert ist das Emissionsvolumen ausgeschöpft: Der Emittent gibt je Spieler Hebelprodukte auf höchstens ${fmt(cap)} € Basiswert-Volumen aus (bisher ${fmt(used)} €, diese Order ${fmt(add)} €). ${n > 0 ? `Möglich sind noch ${n} Stück.` : 'Verkaufe zuerst Scheine auf diesen Basiswert.'}`);
        }
      }
      const inU = Object.entries(acc.derivs ?? {}).reduce((a, [id, x]) => a + (this.products.get(id)?.u === p.u ? x.qty * x.avgCost : 0), 0);
      if (inU + notional > DERIV.maxPerUnderlying) throw new Error(`Höchstens ${fmt(DERIV.maxPerUnderlying)} € Einsatz in Hebelprodukten je Basiswert und Depot (bisher ${fmt(inU)} €)`);
      const owner = g.players.get(g.ownerOf(acc));
      if (owner && !owner.derivAck) {
        if (o.ack !== true) { const e = new Error(`Bitte bestätige zuerst den Risikohinweis: ${RISK_TEXT}`); e.needAck = true; throw e; }
        owner.derivAck = true;
        g.markDirty(owner);
      }
    } else if (notional - fee < 0) throw new Error('Der Erlös deckt die Gebühr nicht');
    this.#rateCheck(pl);
    // Buchung (Hebelprodukte liegen getrennt von Aktienpositionen in acc.derivs)
    acc.derivs ??= {};
    const avgBefore = acc.derivs[p.id]?.avgCost ?? 0;
    const book = { positions: acc.derivs, cash: acc.cash, fees: acc.fees, realized: acc.realized, trades: acc.trades };
    const gross = applyFill(book, p.id, side === 'buy' ? qty : -qty, px, fee);
    Object.assign(acc, { cash: book.cash, fees: book.fees, realized: book.realized, trades: book.trades });
    if (acc.derivs[p.id]) acc.derivs[p.id].ts ??= g.clock.now();
    const realized = gross !== 0 ? gross - fee : 0;
    const owner = g.ownerOf(acc);
    g.recordFill({ ts: g.clock.now(), owner, account: acc.id, symbol: p.id, side, qty, price: px, fee, realized, kind: 'deriv' });
    g.markDirty(acc);
    g.todo?.touch(owner);
    const pp = g.players.get(owner);
    if (pp) {
      g.prog.event(pp, 'trade');
      if (side === 'buy') g.unlock(pp, 'lever_first');
      if (side === 'sell' && avgBefore > 0 && px >= 2 * avgBefore) g.unlock(pp, 'lever_double');
      // Aufsicht (Abstimmungen): ein Schein auf eine Aktie zählt wie Handel in der Aktie – Call/Turbo Long kaufen wie ein Kauf
      const us = p.u === IDX ? null : g.stocks.get(p.u);
      if (us?.kind === 'stock') {
        const up = p.kind === 'call' || p.kind === 'long';
        try { g.pol?.checkTrade(pp, us, (side === 'buy') === up ? 'buy' : 'sell', qty * this.unitExposure(p, q)); } catch (e) { console.warn('[hebel/aufsicht]', e.message); }
      }
    }
    return { id: `d${g.clock.now().toString(36)}`, product: p.id, name: this.name(p), side, qty, price: px, fee, realized, status: 'filled', notional };
  }
}
const fmt0 = (x) => Number(x).toLocaleString('de-DE', { maximumFractionDigits: 0 });
const fmt3 = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

// ================================================================ „Mein Tag“
registerTodo('derivs', (g, p, ctx) => {
  const d = g.derivs;
  if (!d) return [];
  const out = [];
  const accounts = [p, ...[...g.battleAccounts.values()].filter((a) => a.owner === p.id)];
  for (const acc of accounts) {
    const where = acc === p ? '' : ' (Battle-Depot)';
    for (const [id, pos] of Object.entries(acc.derivs ?? {})) {
      const x = d.products.get(id);
      if (!x || x.status !== 'active' || !(pos.qty > 0)) continue;
      const target = { view: 'handeln', symbol: x.u === IDX ? indexList()[0] : x.u, stab: 'derivs', deriv: x.id };
      if (isWarrant(x.kind)) {
        const k = x.expDay - g.day;
        if (k <= 0) {
          out.push({ id: `dexp-${id}`, group: 'today', icon: 'hourglass', title: `${d.name(x)} wird heute fällig${where}`,
            detail: `${pos.qty} Stück – Barausgleich zum Durchschnittskurs von ${d.uName(x.u)} in den letzten ${fmt0(d.cfg.derivSettleMin ?? 30)} Handelsminuten samt Schlussauktion. Bis zur Schlussauktion kannst du noch verkaufen.`, deadline: ctx.closeAt, target });
        } else if (k === 1) {
          out.push({ id: `dexp-${id}`, group: 'watch', icon: 'hourglass', title: `${d.name(x)} wird morgen fällig${where}`,
            detail: `${pos.qty} Stück – der Zeitwert schmilzt jetzt am schnellsten.`, deadline: ctx.dayStart(1), target });
        }
      } else {
        const q = d.quote(x);
        if (q.dist < DERIV.koNear) {
          out.push({ id: `dko-${id}`, group: 'urgent', icon: 'warn', title: `Knock-out nah: ${d.name(x)}${where}`,
            detail: `${d.uName(x.u)} steht nur noch ${fmt(q.dist * 100)} % von der Schwelle ${fmt(x.strike)} entfernt – bei Berührung verfällt der Turbo wertlos.`, target });
        }
      }
    }
  }
  for (const h of (p.derivHits ?? []).filter((x) => x.day === g.day)) {
    out.push(h.kind === 'ko'
      ? { id: `dhit-${h.id}`, group: 'watch', icon: 'flame', title: `Knock-out: ${h.name}`, detail: `${h.qty} Stück wertlos verfallen (−${fmt(h.loss)} €).`, target: { view: 'depot' } }
      : { id: `dhit-${h.id}`, group: 'watch', icon: 'doc', title: `Fällig: ${h.name}`, detail: `${h.qty} Stück abgerechnet (${h.pnl >= 0 ? '+' : '−'}${fmt(Math.abs(h.pnl))} €).`, target: { view: 'depot' } });
  }
  return out;
});
