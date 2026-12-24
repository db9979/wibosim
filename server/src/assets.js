// Weitere Anlageklassen: Staatsanleihen mit konstanter Laufzeit (Zinskurve), Rohstoffe und US-Dollar.
// Alle Instrumente werden über dasselbe Orderbuch gehandelt wie Aktien (Market Maker, Auktionen, Leerverkauf).
// Ihr „innerer Wert“ folgt der Makrolage: Anleihen der Zinskurve, Öl der Konjunktur und Angebotsschocks,
// Erdgas dem Füllstand der Gasspeicher (die Heizsaison ist im Terminpreis enthalten), Gold Realzins und Angst, der Dollar der Zinsdifferenz.
// Umgekehrt wirken Öl, Gas und Dollar auf Inflation, Wachstum und Unternehmensgewinne; der Risikoaufschlag aus dem
// Staatshaushalt verteuert Kredite.
import { TREND_GDP, yieldAt, longNeutralOf } from './world.js';
import { CORP_BONDS } from './credit.js';
import { Wheat, WHEAT_BASE, wheatSeason } from './wheat.js';
import { gauss, clamp, rnd, fmt } from './util.js';

export const ASSET_CLASSES = { stock: 'Aktien', etf: 'ETFs (Indexfonds)', bond: 'Anleihen', commodity: 'Rohstoffe', fx: 'Devisen', crypto: 'Krypto' };

// price: Startkurs (Anleihen werden beim Start aus der Zinskurve bewertet) · shares: Größe für Markttiefe/Leihe
// pullDays/misSd: wie eng der Kurs dem inneren Wert folgt · vol: Basisvolatilität p. a.
// newsDay/newsCap: Nachrichtenwirkung (log.) höchstens so viel je Tag (gleitend, je Richtung) bzw. insgesamt (BALANCING.md 58)
export const INSTRUMENTS = [
  { symbol: 'WIB2',  kind: 'bond', name: 'Wiborien-Anleihe 2 J.', maturity: 2, coupon: 2.75, price: 100, shares: 6e8, vol: 0.018, pullDays: 0.3, misSd: 0.002, newsDay: 0.004, newsCap: 0.01,
    desc: 'Staatsanleihe der Republik Wiborien mit konstanter Restlaufzeit von 2 Jahren. Kurs in € je 100 € Nennwert, Kupon 2,75 % p. a. (vierteljährlich).' },
  { symbol: 'WIB10', kind: 'bond', name: 'Wiborien-Anleihe 10 J.', maturity: 10, coupon: 3.0, price: 100, shares: 6e8, vol: 0.065, pullDays: 0.3, misSd: 0.004, newsDay: 0.012, newsCap: 0.03,
    desc: 'Staatsanleihe der Republik Wiborien mit konstanter Restlaufzeit von 10 Jahren. Kurs in € je 100 € Nennwert, Kupon 3,0 % p. a. (vierteljährlich).' },
  { symbol: 'OEL',   kind: 'commodity', name: 'Rohöl (1 Barrel)', price: 72.4, shares: 4e8, vol: 0.34, pullDays: 2, misSd: 0.04, newsDay: 0.05, newsCap: 0.12,
    desc: 'Rohöl-Kontrakt, Preis in € je Barrel. Folgt der Weltkonjunktur und Förderentscheidungen des (fiktiven) Petrolia-Kartells. Teures Öl treibt die Inflation und belastet Auto, Industrie und Handel.' },
  { symbol: 'GAS',   kind: 'commodity', name: 'Erdgas (1 MWh)', price: 35.0, shares: 3e8, vol: 0.6, pullDays: 2, misSd: 0.05, newsDay: 0.06, newsCap: 0.15,
    desc: 'Erdgas-Terminkontrakt, Preis in € je Megawattstunde. Der Winteraufschlag ist eingepreist. Entscheidend ist der Füllstand der Gasspeicher: Sind sie vor oder im Winter knapper gefüllt als erwartet, steigt der Preis. Teures Gas treibt die Inflation, belastet Haushalte, Industrie und Handel – Versorger profitieren.' },
  { symbol: 'GOLD',  kind: 'commodity', name: 'Gold (10 g)', price: 742.0, shares: 6e7, vol: 0.16, pullDays: 3, misSd: 0.03, newsDay: 0.02, newsCap: 0.06,
    desc: 'Gold, Preis in € je 10 Gramm. Sicherer Hafen: steigt bei Angst, fallenden Realzinsen und Zweifeln an den Staatsfinanzen.' },
  // Weizen (wheat.js): Saison, Ernte, Wetter, Weltmarkt und Agrarpolitik
  { symbol: 'WEIZ',  kind: 'commodity', name: 'Weizen (1 Tonne)', price: WHEAT_BASE, shares: 3e8, vol: 0.24, pullDays: 2, misSd: 0.035, newsDay: 0.03, newsCap: 0.08,
    desc: 'Weizen-Terminkontrakt, Preis in € je Tonne. Der übliche Verlauf über das Erntejahr ist eingepreist. Wetter in der Wachstumszeit, der Erntebericht, Ausfuhrstopps auf dem Weltmarkt und die Agrarpolitik Wiboriens bewegen den Preis. Teurer Weizen treibt die Lebensmittelpreise und belastet Konsumwerte – die Landbevölkerung freut sich über gute Erzeugerpreise.' },
  { symbol: 'USD',   kind: 'fx', name: 'US-Dollar (100 $)', price: 92.5, shares: 5e8, vol: 0.08, pullDays: 3, misSd: 0.015, newsDay: 0.01, newsCap: 0.03,
    desc: 'Preis von 100 US-Dollar in Euro. Steigt, wenn der Euro schwächer wird – etwa bei sinkender Zinsdifferenz. Ein teurer Dollar hilft Exporteuren und erhöht die Inflation.' },
  // Krypto: rund um die Uhr handelbar (auch nachts und am Wochenende), keine Auktionen, keine Leerverkäufe, kein innerer Wert
  // im klassischen Sinn – der Kurs folgt Stimmung, Hype, Nachrichten und der Zinslage. corridorMult: breitere Preiskorridore.
  { symbol: 'WIBC',  kind: 'crypto', name: 'WiboCoin', price: 418.0, shares: 2.1e7, vol: 0.85, pullDays: 1.5, misSd: 0.1, corridorMult: 2.5, noShort: true, allDay: true,
    desc: 'Fiktive Kryptowährung mit begrenzter Menge (21 Mio. Coins). Rund um die Uhr handelbar, auch wenn die Börse geschlossen ist. Keine Zinsen, keine Dividende, keine Leerverkäufe – der Kurs lebt von Stimmung, Hype und Nachrichten und schwankt sehr stark.' },
];
// Unternehmensanleihen (credit.js) stehen in der Liste direkt hinter den Staatsanleihen
INSTRUMENTS.splice(2, 0, ...CORP_BONDS);
const BASE = Object.fromEntries(INSTRUMENTS.map((i) => [i.symbol, i.price]));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// fiktive Krypto-Ereignisse (size: log. Hype-Schub)
const CRYPTO_EVENTS = [
  { title: 'Zahlungsdienst Fintaxo akzeptiert WiboCoin – Kurs springt', size: 0.25, sectors: ['banks'] },
  { title: 'Großanleger „Nordlicht Capital“ steigt mit Millionenbetrag bei WiboCoin ein', size: 0.3 },
  { title: 'Krypto-Börse „CoinHafen“ meldet Hackerangriff – WiboCoin unter Druck', size: -0.35 },
  { title: 'Finanzaufsicht prüft strengere Regeln für Kryptowährungen', size: -0.2 },
  { title: 'WiboCoin-Halbierung: Neue Coins werden ab sofort nur noch halb so schnell ausgegeben', size: 0.18 },
  { title: 'Influencer-Hype: WiboCoin trendet in sozialen Netzwerken', size: 0.22 },
  { title: 'Großer WiboCoin-Fonds muss Anteile zurücknehmen – Notverkäufe', size: -0.28 },
  { title: 'Zentralbank warnt vor Spekulation mit Kryptowährungen', size: -0.12 },
];
// fiktive Ereignisse am Gasmarkt (supply: log. Angebotsschock, + = knapper/teurer · gap: Änderung des Speicherfüllstands
// gegenüber dem Üblichen · winter: nur in der Heizsaison)
const GAS_EVENTS = [
  { title: 'Kältewelle über Wiborien: Gasverbrauch auf Rekordniveau, die Speicher leeren sich schneller', supply: 0.08, gap: -0.06, winter: true },
  { title: 'Ungewöhnlich milder Winter: Gasspeicher bleiben voller als erwartet', supply: -0.07, gap: 0.05, winter: true },
  { title: 'Wartung an der Nordmeer-Leitung verlängert – weniger Erdgas für Wiborien', supply: 0.1, gap: -0.04 },
  { title: 'Neues Flüssiggas-Terminal in Nordhafen nimmt den Betrieb auf', supply: -0.08, gap: 0.03 },
  { title: 'Lieferland Karvanien droht mit gekürzten Gaslieferungen', supply: 0.1, gap: -0.02 },
  { title: 'Gaslieferverträge mit Karvanien verlängert – Versorgung für zwei Jahre gesichert', supply: -0.1, gap: 0.02 },
];
/** Anlageklassen, bei denen Meldungen den inneren Wert verschieben (Information statt vorübergehendem Preisdruck) */
export const NEWS_KINDS = new Set(['commodity', 'fx', 'bond']);
/** Halbwertszeit der eingepreisten Nachrichtenwirkung in Handelstagen (Echtzeit: als Kalenderzeit, rund 14,5 Tage) */
export const NEWS_HL_DAYS = 10;
// ---------------------------------------------------------------- Wanderndes Preisniveau (docs/BALANCING.md, Abschnitt 68)
// Früher kehrten Rohstoffe, Dollar und WiboCoin immer zu ihrem festen Startwert zurück: „billig kaufen, teuer verkaufen“ schlug
// den Aktienmarkt verlässlich. Jetzt geht ein Teil jeder abklingenden Abweichung dauerhaft in das Niveau über (asset.lvl, log.
// gegenüber dem Startkurs). An der Schwankung je Tag ändert das nichts, nur die Rückkehr wird kleiner. Auf Wirtschaft, Firmen und
// Haushalt wirkt weiter nur die Abweichung vom wandernden Niveau (dev) – sie verhält sich genau wie früher die vom Startwert.
/** dauerhafter Anteil: langsame Drift, Angebotsschocks/Hype/Meldungen und Grundrauschen des Kurses */
export const PERM_DRIFT = 0.9, PERM_SHOCK = 0.85, PERM_NOISE = 0.85;
/** Leitplanke: ab dieser Entfernung des Niveaus vom Startkurs (log.) zieht es langsam zurück, damit Preise über viele Jahre plausibel bleiben */
export const LEVEL_FREE = { OEL: 0.9, GAS: 0.9, GOLD: 0.9, WEIZ: 0.6, USD: 0.25, WIBC: 0.9 };
/** Üblicher Nachrichtenfluss (log. je Handelstag, gleitend mit dieser Halbwertszeit): Er zählt nicht als Überraschung und verschiebt
 *  das Niveau nicht. Ohne das zögen einseitige Meldungen (etwa mehr schlechte als gute Ölmeldungen) den Preis Jahr für Jahr weiter. */
export const FLOW_HL = 120;
/** Dauerhafter Teil einer abklingenden Wirkung x aus days Handelstagen; a[key] ist der gelernte übliche Fluss */
export function keepFlow(a, key, x, days) {
  if (!(days > 0)) return 0;
  const m = a[key] ?? 0, w = Math.exp((-Math.LN2 * days) / FLOW_HL), next = m * w + (x / days) * (1 - w);
  if (Math.abs(next) < 1e-9) delete a[key]; else a[key] = next;
  return PERM_SHOCK * (x - m * days);
}
const LEVEL_PULL = 0.01;            // Rückzug je Handelstag auf den Teil jenseits der Leitplanke
const LEVEL_KINDS = new Set(['commodity', 'fx', 'crypto']);
export const FOREIGN_RATE = 3.5;     // Zinsniveau im Ausland (langfristiger Mittelwert)
const CURVE_POINTS = [0.25, 1, 2, 3, 5, 7, 10, 20, 30];

// ---------------------------------------------------------------- Erdgas: Heizsaison und Gasspeicher
// Das Spieljahr hat Jahreszeiten. In Echtzeit (auch Hybrid) folgt es dem Kalender des Servers in der Spiel-Zeitzone.
// Im Turbo-Modus läuft es über die Handelstage (daysPerYear je Jahr); Spieltag 1 liegt dann Anfang April. Die Speicher
// sind nach dem Winter fast leer, werden über den Sommer gefüllt und im Winter wieder geleert.
const GAS_PHASE0 = 0.25;
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const TAU = 2 * Math.PI;
/** Stelle im Spieljahr (0 = 1. Januar … 1) für einen Handelstag */
export function yearPhase(day, daysPerYear) {
  const y = Math.max(1, daysPerYear);
  return ((((day - 1) % y) + y) % y / y + GAS_PHASE0) % 1;
}
/** Stelle im Kalenderjahr für einen Zeitpunkt (Datum in der Zeitzone tz); der Monat ergibt sich exakt als floor(phase × 12) */
// Zwischenspeicher: Intl.DateTimeFormat anzulegen ist teuer, und das Datum ändert sich höchstens einmal je Stunde
// (alle üblichen Zeitzonen haben ganzstündige Abstände). Vorher kostete das rund ein Viertel der Rechenzeit eines Takts.
const fmtCache = new Map();
let phaseCache = { key: '', v: 0 };
export function calendarPhase(ts, tz) {
  const key = `${tz}|${Math.floor(ts / 3_600_000)}`;
  if (phaseCache.key === key) return phaseCache.v;
  let fmt = fmtCache.get(tz);
  if (!fmt) fmtCache.set(tz, (fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' })));
  const p = Object.fromEntries(fmt.formatToParts(new Date(ts)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  const days = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
  const v = (p.month - 1 + (p.day - 0.5) / days) / 12;
  phaseCache = { key, v };
  return v;
}
/** Saisonaufschlag auf den Spotpreis (log.): Höchststand Mitte Januar (≈ +15 %), Tiefststand Mitte Juli (≈ −13 %). Gehandelt wird
 *  ein Terminkontrakt: Der planbare Verlauf ist über den Terminaufschlag eingepreist und bewegt den Kurs nicht (Abschnitt 68). */
export function gasSeason(phase) { return 0.14 * Math.cos(TAU * (phase - 0.04)); }
/** üblicher Füllstand der Gasspeicher (0…1): voll Mitte Oktober (≈ 90 %), fast leer Mitte April (≈ 34 %) */
export function storageNorm(phase) { return 0.62 + 0.28 * Math.cos(TAU * (phase - 0.79)); }
/** Wie stark der Füllstand den Preis bewegt: vor und im Winter voll, im Hochsommer kaum */
export function winterWeight(phase) { return 0.5 + 0.5 * Math.cos(TAU * (phase - 0.97)); }
const STORE_K = 1.2;       // log. Preisaufschlag je fehlendem Füllstand (1 = 100 %) bei vollem Wintergewicht
const GAP_SD = 0.05;       // typische Abweichung des Füllstands vom Üblichen
/** Messwert der Gasspeicher gilt höchstens so lange nach seinem Datum (danach rechnet wieder das Spielmodell) */
export const STORAGE_MAX_AGE = 4 * 86_400_000;
/** Angleichen an den Messwert: höchstens so viel Füllstand (Anteil) je Handelstag */
export const STORAGE_SYNC_PER_DAY = 0.15;
const r3 = (x) => Math.round(x * 1000) / 1000;

/** Startzustand je Instrument (wird mit dem Spielstand gespeichert) */
export function initAsset(s, day) {
  if (s.kind === 'bond') return { couponStart: day };
  if (s.kind === 'crypto') return { drift: 0, hype: 0, lvl: 0 };
  return { drift: 0, supply: 0, lvl: 0 };
}

// Rendite je Laufzeit (Zinskurve): world.js yieldAt (dort auch die Laufzeit-Konstante CURVE_K und der Diskontsatz der Aktien)
export { yieldAt };

/** Sauberer Anleihekurs je 100 Nennwert bei vierteljährlichem Kupon */
export function bondPrice(coupon, T, y) {
  const n = Math.round(T * 4), c = coupon / 4, r = y / 400;
  let pv = 0;
  for (let i = 1; i <= n; i++) pv += c / (1 + r) ** i;
  return pv + 100 / (1 + r) ** n;
}

export class Assets {
  constructor(g) { this.g = g; this.foreignRate = FOREIGN_RATE; this.wheat = new Wheat(g); }
  get cfg() { return this.g.cfg; }
  list() { return [...this.g.stocks.values()].filter((s) => s.kind !== 'stock' && !s.delisted); }   // ohne eingestellte Anleihen
  get(sym) { return this.g.stocks.get(sym); }

  /** Wanderndes Niveau eines Werts (log. gegenüber dem Startkurs) */
  level(sym) { return this.get(sym)?.asset?.lvl ?? 0; }
  /** Preis, zu dem der Rest der Abweichung zurückkehrt: Startkurs × wanderndes Niveau */
  anchor(sym) { return BASE[sym] * Math.exp(this.level(sym)); }
  /** Abweichung des inneren Werts vom wandernden Niveau (log.) */
  dev(sym) { const s = this.get(sym); return s?.fv > 0 ? Math.log(s.fv / BASE[sym]) - (s.asset?.lvl ?? 0) : 0; }
  /** Erwarteter Preis in days Handelstagen: nur der vorübergehende Teil der Abweichung baut sich ab (Halbwertszeit half) */
  forward(sym, days, half) {
    const s = this.get(sym), now = s?.fv > 0 ? s.fv : s?.last ?? BASE[sym];
    const w = 0.5 ** (Math.max(0, days) / Math.max(1, half));
    return now * Math.exp(-(1 - PERM_DRIFT) * this.dev(sym) * (1 - w));
  }
  /** Niveau um x (log.) verschieben; der innere Wert zieht sofort mit, damit dev() gleich bleibt */
  lift(s, x) {
    if (!x || !Number.isFinite(x) || !LEVEL_KINDS.has(s?.kind)) return;
    const a = (s.asset ??= initAsset(s, this.g.day));
    a.lvl = (a.lvl ?? 0) + x;
    if (s.fv) s.fv *= Math.exp(x);
  }
  /** Dauerhafter Anteil des Grundrauschens (economy.#stepPrice); v2: Varianz des Schritts */
  noise(s, eps, v2) { this.lift(s, PERM_NOISE * eps - 0.5 * PERM_NOISE * PERM_NOISE * v2); }

  /** Makrogrößen, die für alle Bewertungen gelten */
  curveCtx(base) {
    const m = this.g.macro;
    const pub = m.published ?? m;
    return {
      rateEff: base.rateEff, risk: base.risk ?? 0, sentiment: m.sentiment,
      longNeutral: longNeutralOf(pub.inflation), inflation: pub.inflation,
    };
  }

  /** Innerer Wert eines Nicht-Aktien-Instruments, einschließlich eingepreister Nachrichten (newsLr) */
  value(s, ctx) {
    const v = this.#baseValue(s, ctx), n = this.newsLr(s);
    return n ? v * Math.exp(n) : v;
  }

  #baseValue(s, ctx) {
    if (s.kind === 'etf') return this.g.etfs?.inav(s) ?? s.last;   // Indexfonds: indikativer Nettoinventarwert (etf.js; im Handel = NAV)
    const c = this.curveCtx(ctx);
    const a = s.asset ?? {};
    const m = this.g.macro;
    if (s.kind === 'bond') {
      if (s.matDay) return this.g.mktBonds?.value(s, c) ?? s.last;   // feste Fälligkeit (mktbonds.js)
      // Unternehmensanleihen: Staatsrendite gleicher Laufzeit + Risikoaufschlag nach Rating des Emittenten
      const y0 = yieldAt(s.maturity, c), y = y0 + (s.issuer ? this.g.credit?.spread(s) ?? 0 : 0);
      const accrued = (s.coupon / 4) * clamp((this.g.day - (a.couponStart ?? this.g.day)) / ctx.quarterDays, 0, 1);
      return this.g.credit?.distressPrice(s, (sp) => bondPrice(s.coupon, s.maturity, y0 + sp) + accrued) ?? bondPrice(s.coupon, s.maturity, y) + accrued;
    }
    const realRate = c.rateEff - c.inflation;
    let ln = Math.log(BASE[s.symbol]) + (a.lvl ?? 0) + (a.drift ?? 0);
    // Börsenstimmung wirkt auf Öl und Gold schwächer als früher (0,06 bzw. 0,05): Sie springt über Nacht um 0,1–0,3, und
    // neue Daten der handelsfreien Zeit gehen bei Rohstoffen jetzt direkt in die Eröffnung (economy.#trackFv, BALANCING.md 58)
    if (s.symbol === 'OEL') ln += 0.1 * (m.gdp - TREND_GDP) + 0.04 * m.sentiment + (a.supply ?? 0);
    else if (s.symbol === 'GAS') {
      // knappe Speicher vor/im Winter (die Heizsaison steckt im Terminaufschlag, Abschnitt 68); schwach an Konjunktur und (Ölpreisbindung alter Lieferverträge) an Öl gekoppelt
      // dazu die Energielage aus echten Daten (energy.js: Gasverbrauch, Speicher, Strompreis – begrenzt, langsam eingepreist)
      ln += this.gasTerm() + 0.05 * (m.gdp - TREND_GDP) + 0.2 * clamp(this.dev('OEL'), -1, 1) + (a.supply ?? 0) + (this.g.energy?.logOf('GAS') ?? 0);
    }
    else if (s.symbol === 'WEIZ') ln += this.wheat.term(this.ext());
    // Risikoaufschlag des Staatshaushalts (Prozentpunkte, in der Haushaltskrise 1,5 und mehr): Gold +4 %, Dollar +2 % je
    // Punkt. Vorher 0,1 bzw. 0,05 – eine Krise hob Gold allein darüber um 15–20 % (BALANCING.md 58)
    else if (s.symbol === 'GOLD') ln += -0.08 * (realRate - 0.5) - 0.03 * m.sentiment + 0.04 * c.risk;
    else if (s.symbol === 'USD') ln += 0.04 * (this.foreignRate - c.rateEff - (FOREIGN_RATE - 2.5)) + 0.02 * c.risk;
    else if (s.kind === 'crypto') ln += (a.hype ?? 0) + 0.3 * m.sentiment - 0.06 * (c.rateEff - 2.5) + 0.15 * c.risk;
    return Math.exp(ln);
  }

  // ---------------------------------------------------------------- Nachrichten als Information (BALANCING.md 58)
  // Meldungen verschieben bei Rohstoffen, Devisen und Anleihen den inneren Wert (a.news, log.), nicht nur den Marktpreis.
  // Vorher sprang nur der faire Kurs, und die Rückkehr zum inneren Wert (pullDays 0,3–3 Handelstage) holte den Sprung
  // zurück – aber nur im Handel. Meldungen der Nacht wurden so zur Eröffnungslücke, die der Tag wieder abgab: rote Kerzen
  // in einem steigenden Trend, und eine Flut gleichgerichteter Meldungen schob den Kurs immer weiter vom Wert weg. Jetzt:
  //  – die Wirkung klingt mit NEWS_HL_DAYS Handelstagen ab, gleichmäßig rund um die Uhr (Kalenderzeit; fairer Kurs und
  //    innerer Wert wandern gemeinsam, kein Rückfall gerade im Handel),
  //  – je Wert höchstens newsDay (log.) je Tag und Richtung (gleitender Saldo, Halbwertszeit ein Kalendertag) und
  //    höchstens newsCap insgesamt; Gegenbewegungen sind frei.
  /** eingepreiste Nachrichtenwirkung (log.) eines Instruments */
  newsLr(s) { return NEWS_KINDS.has(s.kind) ? s.asset?.news ?? 0 : 0; }
  /** Grenzen eines Instruments: [je Tag, insgesamt] (Anleihen ohne eigene Angabe: 1 % / 3 %) */
  #newsCaps(s) {
    const bond = s.kind === 'bond';
    return [s.newsDay ?? (bond ? 0.01 : Infinity), s.newsCap ?? (bond ? 0.03 : Infinity)];
  }
  #now() { return this.g.clock?.now?.() ?? Date.now(); }
  /** gleitender Tagessaldo der Nachrichtenwirkung (log.) */
  #newsLoad(s, now = this.#now()) {
    const b = s.asset?.newsLoad;
    if (!b) return 0;
    const hl = this.g.clock?.turbo ? Math.max(60_000, this.cfg.dayMs) : 86_400_000;
    return b.v * Math.exp((-Math.LN2 * Math.max(0, now - b.ts)) / hl);
  }
  /** Wie viel einer Nachrichtenwirkung (Anteil, z. B. 0,01) noch durchgeht – ohne etwas zu verbuchen */
  newsRoom(s, imp) {
    if (!imp || !NEWS_KINDS.has(s.kind) || !Number.isFinite(imp) || imp <= -1) return imp;
    const [day, cap] = this.#newsCaps(s);
    const n = s.asset?.news ?? 0, v = this.#newsLoad(s);
    let x = Math.log1p(imp);
    const room = (cur, lim) => { if (!Number.isFinite(lim)) return; x = Math.abs(cur) >= lim ? (Math.sign(x) === Math.sign(cur) ? 0 : x) : clamp(cur + x, -lim, lim) - cur; };
    room(v, day);
    room(n, cap);
    return Math.expm1(x);
  }
  /** Nachrichtenwirkung verbuchen (nachdem sie den fairen Kurs verschoben hat): innerer Wert und Tagessaldo */
  addNews(s, imp) {
    if (!imp || !NEWS_KINDS.has(s.kind) || !Number.isFinite(imp) || imp <= -1) return;
    const a = (s.asset ??= initAsset(s, this.g.day)), x = Math.log1p(imp), now = this.#now();
    a.news = (a.news ?? 0) + x;
    a.newsLoad = { v: this.#newsLoad(s, now) + x, ts: now };
    // der faire Kurs ist schon verschoben (shiftFair): innerer Wert und Bezug von #trackFv ziehen mit, sonst zählte die
    // Meldung bei geschlossener Börse doppelt
    const f = Math.exp(x);
    if (s.fv) s.fv *= f;
    if (s.fvRef) s.fvRef *= f;
  }
  /**
   * Nachrichtenwirkung abklingen lassen (jeder Takt, auch bei geschlossener Börse): fairer Kurs und innerer Wert wandern
   * gemeinsam, die Fehlbewertung bleibt. Die Quote zieht wie bei jeder Modellbewegung über die Quote-Basis nach.
   */
  decayNews(dtMs) {
    if (!(dtMs > 0)) return;
    const turbo = this.g.clock?.turbo;
    const hl = NEWS_HL_DAYS * (turbo ? Math.max(60_000, this.cfg.dayMs) : (365 / 252) * 86_400_000);
    const days = (NEWS_HL_DAYS * dtMs) / hl;   // Handelstage
    const k = Math.exp((-Math.LN2 * dtMs) / hl), viaQuote = this.cfg.quoteCapSigma > 0;
    for (const s of this.g.stocks.values()) {
      const a = s.asset;
      if (!(a?.news || a?.flowN) || s.delisted || !NEWS_KINDS.has(s.kind)) continue;
      const n0 = a.news ?? 0, n1 = Math.abs(n0 * k) < 1e-6 ? 0 : n0 * k, lost = n0 - n1;
      a.news = n1;
      // ein Teil der Meldung bleibt dauerhaft im Niveau, nur der Rest läuft zurück (Anleihen: alles wie bisher)
      const keep = LEVEL_KINDS.has(s.kind) ? keepFlow(a, 'flowN', lost, days) : 0, d = keep - lost;
      if (keep) a.lvl = (a.lvl ?? 0) + keep;
      if (!n1) delete a.newsLoad;
      const f = Math.exp(d);
      s.fair *= f;
      if (s.fv) s.fv *= f;
      if (s.fvRef) s.fvRef *= f;
      if (viaQuote || this.g.econ?.gliding?.(s)) s.qd = (s.qd ?? 0) - d;
    }
  }

  /**
   * Außenwirtschaftliche Größen für Makro und Unternehmensgewinne (log. Abweichung vom wandernden Niveau, geglättet über den
   * inneren Wert): An dauerhaft teurere Rohstoffe haben sich Preise und Löhne angepasst, nur Abweichungen davon wirken.
   */
  ext() {
    // Gas: ein normaler Winter ist eingeplant (Terminaufschlag); die Gaspreisbremse halbiert, was von teurem Gas bei
    // Verbrauchern und in der Inflation ankommt
    const gas = clamp(this.dev('GAS'), -1, 1);
    return {
      oil: clamp(this.dev('OEL'), -1, 1),
      gas, gasCpi: gas > 0 && this.lawActive('gasbrake') ? gas * 0.5 : gas,
      usd: clamp(this.dev('USD'), -0.5, 0.5),
      risk: this.g.gov?.riskPremium() ?? 0,
      wheat: this.wheat.dev(),   // Weizen: Abweichung vom saisonüblichen Preis (Lebensmittel)
    };
  }

  /** Langsame Zufallsbewegungen und abklingende Angebotsschocks (dt in Handelstagen) */
  step(dtDays) {
    for (const s of this.list()) this.stepOne(s, dtDays);
    const k = Math.LN2 / 120;
    this.foreignRate += k * (FOREIGN_RATE - this.foreignRate) * dtDays + 0.25 * Math.sqrt(dtDays / 21) * gauss() * 0.3;
    this.foreignRate = clamp(this.foreignRate, 0, 8);
  }

  /** Zufallsbewegung eines einzelnen Instruments */
  stepOne(s, dtDays) {
    const ou = (x, hl, sd) => {
      const k = Math.LN2 / hl;
      return x * Math.exp(-k * dtDays) + sd * Math.sqrt(2 * k * dtDays) * gauss();
    };
    {
      if (s.kind === 'bond' || s.kind === 'etf') return;
      const a = (s.asset ??= initAsset(s, this.g.day));
      const sd = { OEL: 0.12, GAS: 0.16, GOLD: 0.08, USD: 0.04, WEIZ: 0.07 }[s.symbol] ?? (s.kind === 'crypto' ? this.cfg.cryptoDriftSd ?? 0.35 : 0.05);
      const hl = s.kind === 'crypto' ? 40 : 60;
      // was abklingt, geht zum Teil dauerhaft in das Niveau über (Abschnitt 68)
      let up = PERM_DRIFT * (a.drift ?? 0) * (1 - Math.exp((-Math.LN2 * dtDays) / hl));
      a.drift = ou(a.drift ?? 0, hl, sd);
      let gone = 0;
      const fade = (k, h) => { if (a[k]) { const x = a[k] * Math.exp((-Math.LN2 * dtDays) / h); gone += a[k] - x; a[k] = x; } };
      fade('supply', 30);
      fade('hype', 6);      // Hype verfliegt (Halbwertszeit ~6 Handelstage)
      up += keepFlow(a, 'flowS', gone, dtDays);
      const lvl = a.lvl ?? 0, free = LEVEL_FREE[s.symbol] ?? 0.7;
      if (Math.abs(lvl) > free) up -= LEVEL_PULL * dtDays * (lvl - Math.sign(lvl) * free);
      this.lift(s, up);
    }
  }

  /** Vorbörse: Kupons, Förderentscheidungen */
  newDay() {
    this.g.causes?.set('Rohstoffe & Devisen: Marktlage');
    const g = this.g, cfg = this.cfg;
    for (const s of this.list()) {
      if (s.kind !== 'bond') continue;
      s.asset ??= initAsset(s, g.day);
      if (g.day - s.asset.couponStart >= cfg.quarterDays) {
        s.asset.couponStart = g.day;
        g.ex.exDividend(s, Math.round((s.coupon / 4) * 100) / 100, 'Kupon');
      }
    }
    // Erdgas: Heizsaison und Speicher rücken einen Tag weiter; zu jedem Konjunkturtermin ein Speicherbericht
    g.causes?.set('Erdgas: Heizsaison & Gasspeicher');
    // Unternehmensanleihen mit fester Fälligkeit: Rückzahlung, Kündigung, neue Emissionen (nach den Kupons)
    try { g.mktBonds?.newDay(); } catch (e) { console.warn('[anleihen]', e.message); }
    g.econ.revalue(() => this.stepGas());
    if (g.day % cfg.macroEveryDays === 0) this.gasReport();
    // Gasmarkt: etwa drei größere Ereignisse je Spieljahr
    if (Math.random() < 3 / cfg.daysPerYear) this.gasEvent();
    // Weizen: Saison, Erntebericht, Wetter und Weltmarkt (wheat.js)
    g.causes?.set('Weizen: Saison & Ernte');
    try { this.wheat.newDay(); } catch (e) { console.warn('[weizen]', e.message); }
    g.causes?.set('Rohstoffe & Devisen: Marktlage');
    // Ölkartell: im Mittel etwa zwei Entscheidungen je Spieljahr
    // Größe 4–10 % (log.): eine Förderentscheidung bewegt Öl spürbar, aber nicht um ein Fünftel über Nacht (BALANCING.md 58)
    if (Math.random() < 2 / cfg.daysPerYear) this.oilShock(rnd(0.04, 0.1) * (Math.random() < 0.55 ? 1 : -1));
    // Krypto: etwa sechs große Ereignisse je Spieljahr
    if (Math.random() < 6 / cfg.daysPerYear) this.cryptoEvent();
    // Indexfonds: laufende Kosten, Korb nachziehen, Ausschüttungen (etf.js)
    try { g.etfs?.newDay(); } catch (e) { console.warn('[etf]', e.message); }
  }

  /** Krypto-Ereignis (fiktiv): Hype-Schub nach oben oder unten; k: zusätzliche Stärke (Wochenende: weekendCryptoScale) */
  cryptoEvent(ev = null, k = 1) {
    const g = this.g, s = this.get('WIBC');
    if (!s) return null;
    ev ??= pick(CRYPTO_EVENTS);
    g.causes?.set(`Krypto: ${ev.title}`);
    this.hype(s, ev.size * rnd(0.7, 1.3) * (this.cfg.cryptoEventScale ?? 1) * k);
    g.addNews({ id: `crypto-${Date.now()}-${Math.floor(Math.random() * 1e4)}`, title: ev.title, source: 'Kryptomarkt', real: false, sentiment: 0, sectors: ev.sectors ?? [], symbol: 'WIBC', affected: ['WIBC'], ts: Date.now() }, false);
    g.log('macro', ev.title);
    return ev;
  }
  /**
   * Hype verschieben (log. Größe) – Nachrichten, Ereignisse. Tagesbudget (docs/BALANCING.md, Abschnitt 18): alle Hype-Schübe
   * zählen in einen gleitenden Saldo, der mit einer Halbwertszeit von einem Kalendertag (Turbo: einem Handelstag) abklingt.
   * Er darf cryptoHypeCap (log.) in keine Richtung übersteigen – so stapeln sich mehrere schlechte Meldungen nicht zu −40 %
   * an einem Tag; Gegenbewegungen sind frei.
   */
  hype(s, size) {
    const cap = this.cfg.cryptoHypeCap ?? 0;
    s.asset ??= initAsset(s, this.g.day);
    if (cap > 0) {
      const now = this.g.clock?.now?.() ?? Date.now(), hl = this.g.clock?.turbo ? Math.max(60_000, this.cfg.dayMs) : 86_400_000;
      const b = s.asset.hypeLoad ?? { v: 0, ts: now };
      const v = b.v * Math.exp((-Math.LN2 * Math.max(0, now - b.ts)) / hl);
      const next = clamp(v + size, -cap, cap);
      size = Math.abs(v) > cap ? (Math.sign(size) === Math.sign(v) ? 0 : size) : next - v;
      s.asset.hypeLoad = { v: v + size, ts: now };
    }
    if (!size) return;
    this.g.econ.revalue(() => { s.asset.hype = clamp((s.asset.hype ?? 0) + size, -1.5, 1.5); });
    // Unruhe nach dem Schub (cryptoHypeVol, früher fest 8): nachts und am Wochenende klingt sie nur langsam ab – mehrere
    // Ereignisse hielten WiboCoin sonst tagelang bei doppelter Volatilität (BALANCING.md 18)
    this.g.econ.bumpVol(s, 1 + Math.min(3, Math.abs(size) * (this.cfg.cryptoHypeVol ?? 8)));
  }

  /** Angebotsschock beim Öl (log. Größe, + = knapper/teurer) */
  oilShock(size, reason) {
    const g = this.g, s = this.get('OEL');
    if (!s) return;
    g.econ.revalue(() => { s.asset.supply = (s.asset.supply ?? 0) + size; });
    g.econ.bumpVol(s, 2.5);
    const txt = reason ?? (size > 0
      ? `Petrolia-Kartell kürzt die Fördermenge – Ölpreis springt (Angebot −${Math.round(size * 20)} %)`
      : `Petrolia-Kartell weitet die Förderung aus – Ölpreis gibt nach`);
    g.addNews({ id: `oil-${Date.now()}`, title: txt, source: 'Rohstoffmärkte', real: false, sentiment: 0, sectors: ['energy'], symbol: 'OEL', affected: ['OEL'], ts: Date.now() }, false);
    g.log('macro', txt);
    g.econ.cascade('energy', size > 0 ? -size * 0.25 : -size * 0.15, 'Energiepreise');
  }

  // ---------------------------------------------------------------- Erdgas
  /** Gilt ein Gesetz (nach Inkrafttreten)? */
  lawActive(key) {
    const r = this.g.pol?.inForce?.[key];
    return !!r && this.g.day >= (r.day ?? 0);
  }
  /** Stelle im Jahr: in Echtzeit der Kalender der Börse, im Turbo der Handelstag (day) */
  phaseAt(day = null) {
    const clock = this.g.clock;
    return clock && !clock.turbo ? calendarPhase(clock.now(), this.cfg.timezone || 'Europe/Berlin') : yearPhase(day ?? this.g.day, this.cfg.daysPerYear);
  }
  /** Zustand des Gasmarkts (im Makrozustand gespeichert; ältere Spielstände bekommen ihn beim ersten Zugriff) */
  gasState() { return (this.g.macro.gas ??= { gap: 0, day: this.g.day, history: [] }); }
  /** Stelle im Spieljahr, für die der Gaspreis zuletzt bewertet wurde */
  gasPhase() {
    const clock = this.g.clock;
    return clock && !clock.turbo ? calendarPhase(clock.now(), this.cfg.timezone || 'Europe/Berlin') : yearPhase(this.gasState().day, this.cfg.daysPerYear);
  }
  /**
   * Üblicher Füllstand (0…1) für diese Jahreszeit: Speichermodell des Spiels, verschoben um st.adj. Kommt ein echter
   * Messwert (energydata.js), zieht syncStorage st.adj schrittweise auf dessen Vergleichswert (Vorjahr bzw. Mittel der Vorjahre).
   */
  storageNormNow() { return clamp(storageNorm(this.gasPhase()) + (this.gasState().adj ?? 0), 0.05, 1); }
  /** Füllstand der Gasspeicher (0…1) – die eine Zahl für Anzeige, Gaspreis, Meldungen und Infomonitor */
  storage() { return clamp(this.storageNormNow() + this.gasState().gap, 0.02, 1); }
  /** Speicheranteil des Gaspreises (log.); das Wintergewicht gilt je Handelstag (stepGas) */
  gasTerm() {
    return -STORE_K * (this.storage() - this.storageNormNow()) * (this.gasState().w ?? winterWeight(this.gasPhase()));
  }

  /**
   * Echter Messwert der Gasspeicher (energydata.js über g.energyFeed), wenn verfügbar: nur im Echtzeit-Kalender (im Turbo
   * passt die Jahreszeit des Spiels nicht zum Kalender), bei eingeschalteter Energielage und höchstens STORAGE_MAX_AGE alt.
   * → {fill, ref, date, source} (Anteile 0…1) oder null
   */
  measuredStorage() {
    if (this.g.clock?.turbo || !this.g.energy?.cfg?.enabled) return null;
    const S = this.g.energy.data?.()?.storage;
    if (!S || !Number.isFinite(S.now) || !(S.now >= 0 && S.now <= 100)) return null;
    const now = this.g.clock?.now?.() ?? Date.now();
    if (!(Number.isFinite(S.until) && now - S.until <= STORAGE_MAX_AGE)) return null;
    const ref = Number.isFinite(S.ref) && S.ref > 0 && S.ref <= 100 ? S.ref / 100 : null;
    return { fill: S.now / 100, ref, date: S.date ?? null, source: S.source ?? null };
  }

  /**
   * Gasspeicher an den Messwert angleichen (nur im fortlaufenden Handel, game.tick): Füllstand und üblicher Stand laufen
   * mit höchstens STORAGE_SYNC_PER_DAY je Handelstag auf den Messwert bzw. seinen Vergleichswert zu – kein Sprung beim
   * Wechsel zwischen Spielmodell und Messwert. Eingepreist über revalue (Ursache „Erdgas: Gasspeicher (Messwert)“).
   * Ohne Messwert bleibt der Stand, wo er ist; ab dem nächsten Handelstag rechnet das Spielmodell von dort weiter.
   */
  syncStorage(dtDays) {
    const st = this.gasState(), m = this.measuredStorage();
    if (!m) { if (st.src && st.src !== 'modell') { st.src = 'modell'; this.g.metaDirty = true; } return; }
    const baseNorm = storageNorm(this.gasPhase());
    const adjT = m.ref !== null ? clamp(m.ref - baseNorm, -0.5, 0.5) : (st.adj ?? 0);
    const curFill = this.storage(), curAdj = st.adj ?? 0;
    const maxStep = STORAGE_SYNC_PER_DAY * Math.max(0, dtDays);
    const nextAdj = curAdj + clamp(adjT - curAdj, -maxStep, maxStep);
    const nextFill = curFill + clamp(m.fill - curFill, -maxStep, maxStep);
    const done = Math.abs(nextFill - m.fill) < 5e-4 && Math.abs(nextAdj - adjT) < 5e-4;
    const src = done ? 'messwert' : 'angleichung';
    if (st.src !== src) { st.src = src; this.g.metaDirty = true; }
    st.meas = { fill: r3(m.fill), ref: m.ref === null ? null : r3(m.ref), date: m.date, source: m.source };
    if (Math.abs(nextAdj - curAdj) < 1e-6 && Math.abs(nextFill - curFill) < 1e-6) return;
    const apply = () => { st.adj = nextAdj; st.gap = clamp(nextFill - clamp(baseNorm + nextAdj, 0.05, 1), -0.6, 0.6); };
    if (Math.abs(nextFill - curFill) + Math.abs(nextAdj - curAdj) < 1e-4) { apply(); return; }   // winzige Schritte: ohne Neubewertung (der Preis folgt über den inneren Wert)
    this.g.causes?.with ? this.g.causes.with('Erdgas: Gasspeicher (Messwert)', () => this.g.econ.revalue(apply)) : this.g.econ.revalue(apply);
    this.g.metaDirty = true;
  }
  /** Gilt für den Gasspeicher gerade der Messwert (oder wird angeglichen)? */
  storageMeasured() { const s = this.gasState().src; return s === 'messwert' || s === 'angleichung'; }

  /** Ein Handelstag weiter: Jahreszeit fortschreiben; die Abweichung vom üblichen Füllstand schwankt und baut sich ab */
  stepGas() {
    const g = this.g, st = this.gasState(), Y = this.cfg.daysPerYear;
    const dt = Math.min(Y, Math.max(0, g.day - st.day));
    if (!dt) return;
    // Speicherpflicht: Betreiber lagern vor dem Winter etwas mehr ein, Lücken werden schneller geschlossen
    const duty = this.lawActive('gasstore');
    const target = duty ? 0.04 : 0;
    const k = Math.LN2 / (Y * (duty ? 0.12 : 0.25));
    const e = Math.exp(-k * dt);
    // Planbar – der Weg der Lücke zurück zum Üblichen und das Wintergewicht – ist eingepreist: Das Niveau gleicht es aus, nur
    // die Überraschung bewegt den Kurs. Wirtschaft und Firmen spüren die Speicherlage wie bisher (dev, Abschnitt 68).
    const t0 = this.gasTerm(), z = gauss();
    // Messwert vorhanden: der Füllstand kommt aus den echten Daten (syncStorage), das Spielmodell würfelt nicht dazu
    const model = !this.storageMeasured();
    if (model) st.gap = clamp(target + (st.gap - target) * e, -0.3, 0.2);
    st.day = g.day;
    st.w = winterWeight(this.gasPhase());
    const s = this.get('GAS');
    if (s) this.lift(s, t0 - this.gasTerm());
    if (model) st.gap = clamp(st.gap + GAP_SD * Math.sqrt(1 - e * e) * z, -0.3, 0.2);
    st.history.push({ day: g.day, fill: r3(this.storage()), norm: r3(this.storageNormNow()), ...(this.storageMeasured() ? { m: 1 } : {}) });
    if (st.history.length > 120) st.history.splice(0, st.history.length - 120);
  }

  /** Lage am Gasmarkt für Anzeige und Hilfe */
  gasInfo(hist = 60) {
    const st = this.gasState(), ph = this.gasPhase(), norm = this.storageNormNow(), fill = this.storage(), w = winterWeight(ph);
    // Quelle der Zahl: 'messwert' (echte Daten), 'angleichung' (Spielmodell läuft auf den Messwert zu) oder 'modell'
    const m = this.measuredStorage();
    const source = !m ? 'modell' : st.src === 'messwert' ? 'messwert' : 'angleichung';
    return {
      storage: fill, norm, gap: fill - norm, month: MONTHS[Math.floor(ph * 12) % 12], heating: ph >= 0.75 || ph < 0.25,
      source, measured: m ? { date: m.date, source: m.source } : null,
      filling: storageNorm((ph + 0.01) % 1) > storageNorm(ph), winterWeight: w,
      season: Math.exp(gasSeason(ph)) - 1, storagePremium: Math.exp(-STORE_K * (fill - norm) * w) - 1,
      duty: this.lawActive('gasstore'), brake: this.lawActive('gasbrake'), history: hist ? st.history.slice(-hist) : [],
    };
  }

  /** Spotpreis und planbarer Saisonanteil bei Erdgas und Weizen (Anzeige): gehandelt wird der Terminkontrakt ohne diesen Anteil */
  spot(s) {
    const x = s.symbol === 'GAS' ? gasSeason(this.gasPhase()) : s.symbol === 'WEIZ' ? wheatSeason(this.wheat.phase()) : null;
    return x === null ? null : { spot: s.last * Math.exp(x), seasonPct: (Math.exp(x) - 1) * 100 };
  }

  /** Speicherbericht der (fiktiven) Netzagentur – reine Information, der Füllstand ist bereits eingepreist */
  gasReport() {
    const i = this.gasInfo(), p = (x) => Math.round(x * 100);
    const txt = `Gasspeicher-Bericht: Füllstand ${p(i.storage)} % (üblich im ${i.month}: ${p(i.norm)} %) – die Speicher werden ${i.filling ? 'gefüllt' : 'geleert'}`;
    this.g.addNews({ id: `gasrep-${Date.now()}`, title: txt, source: 'Netzagentur Wiborien', real: false, sentiment: 0, sectors: [], symbol: 'GAS', affected: ['GAS'], ts: Date.now() }, false);
  }

  /** Ereignis am Gasmarkt (fiktiv): Angebotsschock und veränderter Speicherfüllstand */
  gasEvent(ev = null) {
    if (!this.get('GAS')) return null;
    const heating = this.gasInfo().heating;
    ev ??= pick(GAS_EVENTS.filter((e) => !e.winter || heating));
    this.g.causes?.set(`Erdgas: ${ev.title}`);
    this.gasShock(ev.supply * rnd(0.7, 1.3), ev.title, ev.gap ?? 0);
    return ev;
  }

  /** Angebotsschock beim Gas (log. Größe, + = knapper/teurer); gap verschiebt den Speicherfüllstand; news = false: ohne eigene Meldung */
  gasShock(size, reason, gap = 0, news = true) {
    const g = this.g, s = this.get('GAS');
    if (!s) return;
    g.econ.revalue(() => {
      s.asset.supply = (s.asset.supply ?? 0) + size;
      // mit Speicherpflicht fallen Lücken kleiner aus
      // Messwert: der echte Füllstand gilt, fiktive Ereignisse wirken dann nur über das Angebot
      if (gap && !this.storageMeasured()) { const st = this.gasState(); st.gap = clamp(st.gap + gap * (gap < 0 && this.lawActive('gasstore') ? 0.6 : 1), -0.3, 0.2); }
    });
    g.econ.bumpVol(s, 2);
    const txt = reason ?? (size > 0 ? 'Gasmarkt: Lieferengpässe – Gaspreis steigt kräftig' : 'Gasmarkt: reichlich Angebot – Gaspreis gibt nach');
    if (!news) return;
    g.addNews({ id: `gas-${Date.now()}-${Math.floor(Math.random() * 1e4)}`, title: txt, source: 'Rohstoffmärkte', real: false, sentiment: 0, sectors: ['energy'], symbol: 'GAS', affected: ['GAS'], ts: Date.now() }, false);
    g.log('macro', txt);
  }

  /** Rendite der Staatsanleihe mit Laufzeit T (in %) beim aktuellen Stand */
  yieldAtT(T) { const x = this.g.econ.ctx(); return yieldAt(T, this.curveCtx({ ...x, rateEff: x.baseRate ?? x.rateEff })); }
  yieldAt5() { return this.yieldAtT(5); }

  /** Zinskurve für die Anzeige */
  curve() {
    const c = this.curveCtx(this.g.econ.ctx());
    const points = CURVE_POINTS.map((T) => ({ T, y: T === 0.25 ? this.g.macro.rate : yieldAt(T, c) }));
    const y2 = yieldAt(2, c), y10 = yieldAt(10, c);
    return {
      points, y2, y10, spread: y10 - y2, inverted: y10 < y2, foreignRate: this.foreignRate,
      riskPremium: c.risk, longNeutral: c.longNeutral,
    };
  }

  /**
   * Zinskurve für die Anzeige: 2 und 10 Jahre aus den Marktkursen der Staatsanleihen WIB2/WIB10 (dieselbe Rendite wie im
   * Kopf der Anleihe und in der Marktliste), die übrigen Laufzeiten aus dem Modell. curve() bleibt das reine Modell
   * (innerer Wert, Haushalt) – es reagiert sofort auf den Leitzins, die Marktrendite erst mit dem nächsten Abschluss.
   */
  curveView() {
    const c = this.curve();
    const mkt = (sym) => { const s = this.g.stocks.get(sym); const y = s && !s.delisted ? this.info(s).yield : null; return Number.isFinite(y) ? y : null; };
    const y2 = mkt('WIB2') ?? c.y2, y10 = mkt('WIB10') ?? c.y10;
    const points = c.points.map((p) => (p.T === 2 ? { ...p, y: y2 } : p.T === 10 ? { ...p, y: y10 } : p));
    return { ...c, points, y2, y10, spread: y10 - y2, inverted: y10 < y2, model: { y2: c.y2, y10: c.y10 } };
  }

  /** Kennzahlen je Instrument für Ticker/Detailansicht */
  info(s) {
    if (s.kind === 'etf') return this.g.etfs?.info(s) ?? { kind: 'etf' };
    if (s.kind === 'bond') {
      if (s.matDay && this.g.mktBonds) return this.g.mktBonds.info(s);   // feste Fälligkeit (mktbonds.js)
      const c = this.curveCtx(this.g.econ.ctx());
      const accrued = (s.coupon / 4) * clamp((this.g.day - (s.asset?.couponStart ?? this.g.day)) / this.cfg.quarterDays, 0, 1);
      // Rendite aus dem Marktkurs (Newton), nicht aus dem inneren Wert
      const clean = s.last - accrued;
      let y = yieldAt(s.maturity, c) + (s.issuer ? this.g.credit?.spread(s) ?? 0 : 0);
      for (let i = 0; i < 20; i++) {
        const p = bondPrice(s.coupon, s.maturity, y), d = (bondPrice(s.coupon, s.maturity, y + 0.01) - p) / 0.01;
        if (!d) break;
        y -= (p - clean) / d;
        if (Math.abs(p - clean) < 1e-9) break;   // konvergiert (meist nach 2–3 Schritten)
      }
      // Restlaufzeit bleibt konstant: Die Anleihe wird nie zu 100 € zurückgezahlt, der Weg des Kurses dorthin („Rendite“
      // bis zur Fälligkeit) kommt also nie an. Bei gleichen Zinsen verdient man die laufende Rendite Kupon ÷ Kurs.
      const dur = (bondPrice(s.coupon, s.maturity, y - 0.01) - bondPrice(s.coupon, s.maturity, y + 0.01)) / (0.02 * clean) * 100;
      return {
        kind: 'bond', maturity: s.maturity, coupon: s.coupon, yield: y, current: (s.coupon / clean) * 100, accrued, cleanPrice: clean, duration: dur,
        nextCouponIn: Math.max(0, this.cfg.quarterDays - (this.g.day - (s.asset?.couponStart ?? this.g.day))),
      };
    }
    return { kind: s.kind, base: BASE[s.symbol], ...(this.spot(s) ?? {}), changeFromStart: (s.last / BASE[s.symbol] - 1) * 100 };
  }

  /**
   * Spielstand von vor dem wandernden Niveau (asset.lvl fehlt): Der eingepreiste Saisonanteil von Erdgas und Weizen geht in das
   * Niveau über. Innerer Wert und Kurs bleiben beim Laden gleich. Liefert die Zahl umgestellter Werte.
   */
  migrateLevel() {
    let n = 0;
    for (const s of this.list()) {
      if (!LEVEL_KINDS.has(s.kind) || !s.asset || Number.isFinite(s.asset.lvl)) continue;
      s.asset.lvl = !s.seeded ? 0 : s.symbol === 'GAS' ? gasSeason(this.gasPhase()) : s.symbol === 'WEIZ' ? wheatSeason(this.wheat.phase()) : 0;
      n++;
    }
    return n;
  }

  /** Startkurse der Anleihen aus der Zinskurve und des Gases aus dem Speicher – nur beim allerersten Start
   *  bzw. wenn ein älterer Spielstand den Wert noch nicht kennt */
  seed() {
    for (const s of this.list()) {
      if ((s.kind !== 'bond' && s.symbol !== 'GAS' && s.symbol !== 'WEIZ') || s.seeded) continue;
      const v = Math.round(this.value(s, this.g.econ.ctx()) * 100) / 100;
      Object.assign(s, { fair: v, last: v, prevClose: v, close: v, open: v, high: v, low: v, refAuction: v, seeded: true });
    }
  }

  describeMove(s) { return `${s.name}: ${fmt(s.last)} €`; }
}
