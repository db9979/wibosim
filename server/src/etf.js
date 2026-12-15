// Indexfonds (ETFs) des fiktiven Emittenten „WiboInvest“: vier Index-ETFs auf WIBO-10, WIBO-Mid, WIBO-Small und
// WIBO-All-Share sowie vier Branchen-ETFs.
//
// Mechanik (warum so): ETFs sind normale Wertpapiere im Orderbuch (wie Anleihen und Rohstoffe in assets.js) – so gelten
// Auktionen, Abendhandel, Leerverkauf, Chart-Zeiträume, Tageskerzen, Depot und Orderticket ohne Sonderwege. Ihr „innerer
// Wert“ ist der Nettoinventarwert (NAV): ein fester Korb aus Aktien je Anteil plus angesammelte Dividenden. Der Market
// Maker quotiert um den NAV, Arbitrage-Bots nehmen Abweichungen mit – wie bei echten ETFs, deren Market Maker sich am
// laufend berechneten indikativen NAV orientieren. Der faire Kurs folgt dem NAV daher ohne eigenes Rauschen
// (economy.js); große Spielerorders verschieben den Kurs nur vorübergehend (Market Impact), daraus entsteht die
// sichtbare Abweichung zum NAV.
//
// Korb: Index-ETFs bilden ihren Index exakt nach (dieselben Stückzahlen wie in indices.js, skaliert auf den NAV); nach
// jeder Indexüberprüfung zieht der Korb mit. Branchen-ETFs gewichten ihre Branche(n) nach Börsenwert, je Wert höchstens
// 25 %, Überprüfung je Quartal. Verkettung: Beim Umschichten bleibt der NAV gleich.
//
// Kosten und Erträge: Die laufenden Kosten (TER, 0,1–0,45 % p. a.) werden täglich anteilig aus dem Fondsvermögen
// entnommen (Korb schrumpft um TER ÷ Handelstage je Jahr). Alle ETFs sind AUSSCHÜTTEND: Dividenden der Bestandteile
// werden gesammelt (zählen bis dahin zum NAV) und einmal je Quartal ausgeschüttet – mit Ex-Tag wie bei Aktien.
// Thesaurierende Fonds hätten in Deutschland die „Vorabpauschale“ gebraucht; ausschüttend ist leichter zu verstehen.
import { INDEX_SYMBOLS, SECTORS } from './world.js';
import { cappedWeights, INDEX_DEFS } from './indices.js';
import { fmt } from './util.js';
import { dayChangeShown, fairPx, offHours } from './offex.js';

const ISSUER = 'WiboInvest';   // fiktiver Emittent
const SECTOR_CAP = 0.25;
const SHARES = 2e8;            // „Anteile im Umlauf“ (für Markttiefe und Leihpool)

// index: Index aus indices.js · sectors: Branchen-ETF · ter: laufende Kosten p. a.
export const ETF_DEFS = [
  { symbol: 'EW10', index: 'WIBO10', ter: 0.001, price: 100, vol: 0.14, name: `${ISSUER} WIBO-10 ETF` },
  { symbol: 'EWMID', index: 'WIBOMID', ter: 0.0015, price: 100, vol: 0.15, name: `${ISSUER} WIBO-Mid ETF` },
  { symbol: 'EWSML', index: 'WIBOSMALL', ter: 0.0025, price: 100, vol: 0.17, name: `${ISSUER} WIBO-Small ETF` },
  { symbol: 'EWALL', index: 'WIBOALL', ter: 0.0012, price: 100, vol: 0.14, name: `${ISSUER} WIBO-All-Share ETF` },
  { symbol: 'ETECH', sectors: ['tech'], ter: 0.0035, price: 50, vol: 0.22, name: `${ISSUER} Technologie ETF` },
  { symbol: 'EBANK', sectors: ['banks'], ter: 0.0035, price: 50, vol: 0.2, name: `${ISSUER} Banken ETF` },
  { symbol: 'EENGY', sectors: ['energy', 'utilities'], ter: 0.004, price: 50, vol: 0.18, name: `${ISSUER} Energie & Versorger ETF` },
  { symbol: 'EHLTH', sectors: ['pharma', 'health'], ter: 0.0045, price: 50, vol: 0.18, name: `${ISSUER} Gesundheit ETF` },
];

const descOf = (d) => {
  const idx = INDEX_DEFS.find((x) => x.id === d.index);
  const what = idx ? `bildet den ${idx.name} nach (${idx.desc.replace(/\.$/, '')})` : `investiert in die Branche${d.sectors.length > 1 ? 'n' : ''} ${d.sectors.map((k) => SECTORS[k]?.name ?? k).join(' und ')}, gewichtet nach Börsenwert (je Wert höchstens ${SECTOR_CAP * 100} %)`;
  return `Börsengehandelter Indexfonds (ETF) des fiktiven Emittenten ${ISSUER}: ${what}. Laufende Kosten ${(d.ter * 100).toLocaleString('de-DE')} % p. a., ausschüttend (Dividenden der enthaltenen Aktien einmal je Quartal).`;
};

/** Wertpapier-Definitionen für die Börse (wie INSTRUMENTS in assets.js) */
export const ETFS = ETF_DEFS.map((d) => ({
  symbol: d.symbol, kind: 'etf', name: d.name, price: d.price, shares: SHARES, vol: d.vol, pullDays: 0.3, misSd: 0, liq: 1,
  desc: descOf(d), etf: { index: d.index ?? null, sectors: d.sectors ?? null, ter: d.ter },
}));

const r4 = (x) => Math.round(x * 1e4) / 1e4;

export class Etfs {
  constructor(g) { this.g = g; }
  get cfg() { return this.g.cfg; }
  list() { return [...this.g.stocks.values()].filter((s) => s.kind === 'etf'); }

  /** Korb und Zustand je ETF (gespeichert in s.asset); alte Spielstände und frische ETFs bekommen ihn beim Laden */
  init() {
    for (const s of this.list()) {
      const a = (s.asset ??= {});
      if (a.basket && Object.keys(a.basket).length) continue;
      Object.assign(a, { basket: {}, accrued: 0, lastDistDay: this.g.day, syncDay: this.g.day, dists: [], start: { day: this.g.day, nav: s.last, ref: this.#refValue(s) } });
      this.#rebuild(s, s.last > 0 ? s.last : s.price);
      a.start.ref = this.#refValue(s);
    }
  }

  /** Nettoinventarwert je Anteil: Korb zum letzten Kurs plus angesammelte Dividenden */
  nav(s, field = 'last') {
    const a = s.asset;
    if (!a?.basket) return s.last;
    let v = a.accrued ?? 0;
    for (const sym in a.basket) { const x = this.g.stocks.get(sym); if (x) v += a.basket[sym] * x[field]; }
    return v;
  }

  /**
   * Indikativer NAV (iNAV): Korb zu den Kursen, zu denen die Bestandteile gerade handelbar wären (offex.js fairPx). Im
   * Börsenhandel gleich dem NAV. Abends, am Wochenende und nachts rechnet er mit Abendquote bzw. vorbörslicher Indikation
   * der Bestandteile statt mit ihren Schlusskursen – der Market Maker des ETF quotiert danach, so lässt sich eine
   * Abendmeldung nicht über den ETF zum alten Kurs handeln.
   */
  inav(s) {
    const a = s.asset;
    if (!a?.basket) return s.last;
    let v = a.accrued ?? 0;
    for (const sym in a.basket) { const x = this.g.stocks.get(sym); if (x) v += a.basket[sym] * fairPx(this.g, x); }
    return v;
  }

  /** Bezugsgröße (Indexstand bzw. Branchen-Börsenwert) für den Vergleich ETF und Index */
  #refValue(s) {
    const e = s.etf;
    if (e.index) return this.g.indices?.value(e.index) ?? null;
    return null;
  }

  /** Zielgewichte bzw. Stückzahlen des Index/der Branche (unskaliert): Symbol → Stück */
  #targetUnits(s) {
    const g = this.g, e = s.etf;
    if (e.index === 'WIBO10') {
      const out = {};
      for (const x of g.stocks.values()) if (x.kind === 'stock' && !x.delisted && INDEX_SYMBOLS.has(x.symbol)) out[x.symbol] = x.baseShares;
      return out;
    }
    if (e.index) return { ...(g.indices?.st.idx[e.index]?.units ?? {}) };
    const members = [...g.stocks.values()].filter((x) => x.kind === 'stock' && !x.delisted && e.sectors.includes(x.sector) && x.last > 0);
    const w = cappedWeights(Object.fromEntries(members.map((x) => [x.symbol, x.last * x.shares])), SECTOR_CAP);
    const out = {};
    for (const x of members) if (w[x.symbol] > 0) out[x.symbol] = w[x.symbol] / x.last;
    return out;
  }

  /** Korb neu zusammensetzen, NAV bleibt gleich (Verkettung) */
  #rebuild(s, nav = this.nav(s)) {
    const a = s.asset;
    const units = this.#targetUnits(s);
    let raw = 0;
    for (const sym in units) raw += units[sym] * (this.g.stocks.get(sym)?.last ?? 0);
    const invested = nav - (a.accrued ?? 0);
    if (!(raw > 0) || !(invested > 0)) {
      // kein neuer Korb möglich (Branche ohne handelbare Aktie oder Korb wertlos): eingestellte Werte trotzdem
      // herausnehmen, ihr eingefrorener Wert (Abfindung, bei Insolvenz 0) wird Barbestand – der NAV bleibt gleich
      for (const sym in a.basket ?? {}) {
        const x = this.g.stocks.get(sym);
        if (x && !x.delisted) continue;
        a.accrued = (a.accrued ?? 0) + a.basket[sym] * (x?.last ?? 0);
        delete a.basket[sym];
      }
      return;
    }
    const k = invested / raw;
    a.basket = {};
    for (const sym in units) if (units[sym] > 0) a.basket[sym] = units[sym] * k;
    a.syncDay = this.g.day;
  }

  /**
   * Aktie von der Börse genommen (delist.js, nach dem Index-Umbau): Fonds, die sie halten, sowie alle Index-ETFs werden
   * sofort umgeschichtet. Der Bestand zählt zum Abfindungskurs (eingefrorener Kurs) – der NAV bleibt beim Umschichten gleich.
   */
  onDelist(sym) {
    for (const s of this.list()) {
      const a = s.asset;
      if (!a?.basket || !(sym in a.basket || s.etf.index)) continue;
      this.#rebuild(s, this.nav(s));
    }
  }

  /**
   * Abspaltung (spinoff.js): Fonds, die die Mutter halten, bekommen je Stück perShare Aktien der Tochter in den Korb –
   * wie ein Aktionär. Der NAV bleibt gleich; Index-ETFs gleichen sich bei der nächsten Korbanpassung dem Index an.
   */
  onSpinoff(parentSym, childSym, perShare) {
    for (const s of this.list()) {
      const u = s.asset?.basket?.[parentSym];
      if (u > 0) s.asset.basket[childSym] = (s.asset.basket[childSym] ?? 0) + u * perShare;
    }
  }

  /** Fusion (merger.js): Bestand des Ziels im Korb in Aktien des Käufers umtauschen (je Ziel-Aktie ratio Käufer-Aktien) */
  onMerger(targetSym, buyerSym, ratio) {
    for (const s of this.list()) {
      const u = s.asset?.basket?.[targetSym];
      if (!(u > 0)) continue;
      s.asset.basket[buyerSym] = (s.asset.basket[buyerSym] ?? 0) + u * ratio;
      delete s.asset.basket[targetSym];
    }
  }

  /** Dividende einer enthaltenen Aktie (Ex-Tag, aus exchange.exDividend): dem Fonds gutschreiben */
  onDividend(stock, amount) {
    if (stock.kind !== 'stock' || !(amount > 0)) return;
    for (const s of this.list()) {
      const u = s.asset?.basket?.[stock.symbol];
      if (u) s.asset.accrued = (s.asset.accrued ?? 0) + u * amount;
    }
  }

  /** Vorbörse: laufende Kosten entnehmen, Korb nachziehen, quartalsweise ausschütten */
  newDay() {
    const g = this.g, q = this.cfg.quarterDays, dpy = Math.max(1, this.cfg.daysPerYear);
    for (const s of this.list()) {
      const a = s.asset;
      if (!a?.basket) continue;
      // laufende Kosten (TER): täglich anteilig aus dem Fondsvermögen
      const f = 1 - s.etf.ter / dpy;
      for (const sym in a.basket) a.basket[sym] *= f;
      a.accrued = (a.accrued ?? 0) * f;
      // Index-ETFs folgen jeder Indexüberprüfung (Stückzahlen ändern sich nur dann – nachziehen ist billig),
      // Branchen-ETFs prüfen ihre Gewichte selbst einmal je Quartal (dabei kommen auch Börsenneulinge dazu)
      if (s.etf.index || g.day - (a.syncDay ?? 0) >= q) this.#rebuild(s);
      // Ausschüttung: einmal je Quartal, wenn sich Dividenden angesammelt haben
      if (g.day - (a.lastDistDay ?? 0) >= q) {
        const per = Math.floor((a.accrued ?? 0) * 100) / 100;
        a.lastDistDay = g.day;
        if (per >= 0.01) {
          a.accrued = r4(a.accrued - per);
          a.dists = [{ day: g.day, amount: per }, ...(a.dists ?? [])].slice(0, 8);
          // Summe aller Ausschüttungen seit Auflage (die Liste oben hält nur die letzten 8) – für „seit Auflage“
          a.distSum = r4(this.#distSum(a) + per);
          g.causes?.set(`Ausschüttung ${s.symbol}`);
          g.ex.exDividend(s, per, 'Ausschüttung');
        }
      }
    }
  }

  /** Ausschüttungen je Anteil seit Auflage (ältere Spielstände ohne Summe: aus der Liste der letzten Ausschüttungen) */
  #distSum(a) {
    return a.distSum ?? (a.dists ?? []).reduce((x, d) => x + (d.amount ?? 0), 0);
  }

  /** Kennzahlen für Ticker und Kopfzeile */
  info(s) {
    const nav = this.nav(s);
    const lastDist = s.asset?.dists?.[0]?.amount ?? 0;
    const yearDist = (s.asset?.dists ?? []).slice(0, 4).reduce((x, d) => x + d.amount, 0);
    const inav = offHours(this.g) ? this.inav(s) : nav;
    return {
      kind: 'etf', nav, ...(Math.abs(inav - nav) > 1e-9 ? { inav } : {}), premium: nav > 0 ? s.last / nav - 1 : 0, ter: s.etf.ter, index: s.etf.index,
      accrued: s.asset?.accrued ?? 0, lastDist, distYield: s.last > 0 ? yearDist / s.last : 0,
      nextDistIn: Math.max(0, this.cfg.quarterDays - (this.g.day - (s.asset?.lastDistDay ?? this.g.day))),
    };
  }

  /** Detailansicht: Bestandteile mit Gewichten, NAV, Abweichung, Kosten, Ausschüttungen */
  detail(s) {
    const g = this.g, a = s.asset ?? {};
    const nav = this.nav(s);
    const invested = nav - (a.accrued ?? 0);
    const members = Object.entries(a.basket ?? {}).map(([sym, u]) => {
      const x = g.stocks.get(sym);
      return x ? { symbol: sym, name: x.name, sector: x.sector, units: u, weight: invested > 0 ? (u * x.last) / invested : 0, change: dayChangeShown(x) } : null;
    }).filter(Boolean).sort((p, q) => q.weight - p.weight);
    const sec = {};
    for (const m of members) sec[m.sector] = (sec[m.sector] ?? 0) + m.weight;
    const idx = s.etf.index ? INDEX_DEFS.find((d) => d.id === s.etf.index) : null;
    const ref = this.#refValue(s);
    const st = a.start ?? {};
    return {
      ...this.info(s), issuer: ISSUER, indexName: idx?.name ?? null, sectors: (s.etf.sectors ?? []).map((k) => SECTORS[k]?.name ?? k),
      navPrev: this.nav(s, 'prevClose'), members, sectorWeights: Object.entries(sec).map(([k, w]) => ({ sector: k, name: SECTORS[k]?.name ?? k, weight: w })).sort((p, q) => q.weight - p.weight),
      dists: a.dists ?? [], distribution: 'ausschüttend (quartalsweise)',
      // etf: Gesamtertrag je Anteil – NAV (inkl. angesammelter Dividenden) plus alle Ausschüttungen seit Auflage.
      // basket: nur der Aktienkorb ohne Dividenden, vergleichbar mit dem Kursindex (Unterschied ≈ laufende Kosten).
      sinceStart: st.nav ? {
        day: st.day, etf: (nav + this.#distSum(a)) / st.nav - 1, basket: invested / st.nav - 1, distSum: this.#distSum(a),
        index: st.ref && ref ? ref / st.ref - 1 : null,
      } : null,
      nextReviewIn: s.etf.index ? null : Math.max(0, (a.syncDay ?? g.day) + this.cfg.quarterDays - g.day),
    };
  }

  describe(s) { return `${s.name}: NAV ${fmt(this.nav(s))} €`; }
}
