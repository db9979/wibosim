// Ökonomie: Makromodell, Konjunkturdaten mit Konsens, Zentralbank mit Markterwartung,
// Preisprozess je Aktie (GARCH + Rückkehr zum Fundamentalwert × verborgener Fehlbewertung),
// Quartalszahlen/Dividenden und Wirkung von Nachrichten.
import { SECTORS, stepMacro, releaseMacro, councilVote, cbExpectation, nudgeMood, TREND_GDP, INFL_TARGET, cbPath, pathShift, equityDiscount, CB_HINT_TRUST, CB_HINT_FOLLOW } from './world.js';
import { initFundamentals, dailyFundamentals, updateAnalysts, stepAnalystError, fundamentalValue, streakLog, streakText, growthAccrual, migrateValuation, consensusSdDay, KV_VERSION } from './fundamentals.js';
import { initBalance } from './credit.js';
import { computeOutlook, stepMoodAvg } from './outlook.js';
import { startInstitutional } from './bots.js';
import { runScript } from './scenarios.js';
import { mentionsCrypto, mentionsGas } from './newsanalysis.js';
import { echoFactor } from './newsbudget.js';
import { rnd, gauss, clamp, fmt, fmtEps } from './util.js';

/** Ein Analysehaus revidiert sein Kursziel im Mittel alle so viele Handelstage (jedes für sich, Abschnitt 60) */
export const ANALYST_REVISE_DAYS = 40;
/** Anteil der Häuser, die am Tag der Quartalszahlen revidieren */
export const ANALYST_EARN_REVISE = 0.7;
/** Gewicht des inneren Werts im Anker der Analysten (Rest: aktueller Kurs) */
export const ANALYST_FV_WEIGHT = 0.2;
/** Anker der Kursziele: geometrisches Mittel aus innerem Wert und Kurs (Analysten kennen den Wert nur ungefähr) */
export const analystAnchor = (s) => (s.last > 0 && s.fv > 0 ? s.fv ** ANALYST_FV_WEIGHT * s.last ** (1 - ANALYST_FV_WEIGHT) : s.fv);

// Lieferketten: wer wen beliefert (Anteil, mit dem ein Schock beim Lieferanten bei den Abnehmern ankommt)
export const SUPPLY = {
  energy:   { industry: 0.5, auto: 0.3, consumer: 0.25, materials: 0.35, logistics: 0.2 },
  industry: { auto: 0.5, defense: 0.3, energy: 0.1, logistics: 0.15 },
  tech:     { auto: 0.3, industry: 0.25, banks: 0.1 },
  auto:     { industry: 0.3, consumer: 0.1 },
  banks:    { consumer: 0.15, industry: 0.15, auto: 0.1, realestate: 0.2 },
  defense:  { industry: 0.2 },
  pharma:   { health: 0.15 },
  consumer: { logistics: 0.2, media: 0.15 },
  // ab Version 0.25
  materials: { industry: 0.3, auto: 0.2, consumer: 0.1, pharma: 0.1 },
  logistics: { consumer: 0.15, industry: 0.1 },
  utilities: { realestate: 0.1, materials: 0.05 },
  telecom:  { media: 0.15, tech: 0.1 },
  media:    {},
  realestate: { banks: 0.1, utilities: 0.05 },
  health:   {},
};

const VOL_MIN = 0.4, VOL_MAX = 9;   // relative Varianz: 9 ≙ dreifache Volatilität
/** Volatilitätsschock (Faktor auf die relative Varianz), gedeckelt */

/**
 * Lagerbestand des Market Makers baut sich im Handel mit Halbwertszeit `mmInvHalfLifeDays` (Handelstage) Richtung null ab:
 * Er sichert ab bzw. gibt Bestand außerhalb des Orderbuchs weiter (docs/BALANCING.md, Abschnitt 62). Vorher blieb jeder
 * Bestand für immer stehen und mit ihm der Lagerabschlag der Quote-Mitte (bots.js mmSkew, bis 0,4 %). Kein Umsatz, kein
 * Kursimpuls: Nur der Lagerabschlag klingt mit ab (bei 0,5 Handelstagen höchstens rund 0,06 % je Handelsstunde).
 */
export function decayMmInv(s, dtDays, halfLifeDays) {
  const hl = Number(halfLifeDays);
  if (!s.mmInv || !(hl > 0) || !(dtDays > 0)) return;
  s.mmInv *= Math.exp((-Math.LN2 * dtDays) / hl);
  if (Math.abs(s.mmInv) < 0.5) s.mmInv = 0;
}

/**
 * Rückkehr zum inneren Wert × e^Fehlbewertung bei großem Abstand stärker (docs/BALANCING.md, Abschnitt 63): Je weiter der Kurs
 * aus Nachrichtenwirkung (nicht aus der Fehlbewertung `mis` – die steckt im Ziel) vom Ziel liegt, desto mehr Kapital setzt
 * auf die Rückkehr. Abstand x (log.) wirkt wie x · (1 + min(PULL_GAP_MAX − 1, (x / ref)²)), mit ref = 0,12: 5 % → ×1,2,
 * 10 % → ×1,7, 15 % → ×2,6, 20 % → ×3,8, ab 27 % → ×6. Vorher linear: Ein einseitiger Strom von Meldungen schob den Kurs bis
 * zum Gleichgewicht aus Druck und Rückkehr – im Dauerlauf mit nächtlichen Meldungsfluten über 30 % unter den inneren Wert.
 * ref = 0: linear (bisher).
 */
export const PULL_GAP_MAX = 6;
export function pullGap(x, ref) {
  if (!(ref > 0) || !Number.isFinite(x)) return x;
  return x * (1 + Math.min(PULL_GAP_MAX - 1, (x / ref) ** 2));
}

export function bumpVol(s, f) { s.hDay = clamp((s.hDay ?? 1) * f, VOL_MIN, VOL_MAX); }

// ---------------------------------------------------------------- Kursverlauf der Aktien (docs/BALANCING.md, Abschnitt 60)
// Grundrauschen je Takt aus Marktfaktor (Beta je Branche), Branchenfaktor und eigenem Anteil; Volatilität aus drei Teilen:
// Markt-Vola (log-OU, Halbwertszeit volMktHalfLifeDays, steigt nach fallenden Kursen: Leverage), eigene Vola (log-OU,
// volIdioHalfLifeDays) und dem kurzen Aufschlag hDay (Nachrichten, Zahlen; Halbwertszeit HDAY_HL_STOCK). Ein Anteil
// noisePermShare des Rauschens ist dauerhaft (fund.nLog im inneren Wert), nur der Rest läuft mit pullHalfLifeDays zurück.
// Im Handel verteilt sich die Varianz U-förmig über den Tag (intradayU): Eröffnung und Schluss lebhafter, Mittag ruhiger.
/** Marktbeta einer Aktie aus dem Konjunkturbeta der Branche (bzw. der Spielerfirma): Versorger ≈ 0,7, Automobil ≈ 1,2 */
export const stockBeta = (s) => clamp(0.55 + 0.45 * (s.sens?.gdp ?? SECTORS[s.sector]?.gdpSens ?? 1), 0.5, 1.3);
/** Gewicht der U-Form: Varianz je Handelsminute relativ zum Tagesmittel, x = Anteil der Sitzung (0 Eröffnung, 1 Schluss) */
const U_BASE = 0.7, U_OPEN = 2.4, U_OPEN_W = 30 / 510, U_CLOSE = 0.8, U_CLOSE_W = 25 / 510;
const U_NORM = U_BASE + U_OPEN * U_OPEN_W * (1 - Math.exp(-1 / U_OPEN_W)) + U_CLOSE * U_CLOSE_W * (1 - Math.exp(-1 / U_CLOSE_W));
export function intradayU(x) {
  if (!Number.isFinite(x)) return 1;
  const t = clamp(x, 0, 1);
  return (U_BASE + U_OPEN * Math.exp(-t / U_OPEN_W) + U_CLOSE * Math.exp(-(1 - t) / U_CLOSE_W)) / U_NORM;
}
/** Halbwertszeit des kurzen Vola-Aufschlags hDay bei Aktien (Handelstage): nach Zahlen und Meldungen bleibt es einige Tage unruhig */
const HDAY_HL_STOCK = 2;
/**
 * Grundrauschen der Aktien relativ zu volCore: Der dauerhafte Anteil (noisePermShare) wird nicht mehr zurückgeholt, und die
 * Vola-Cluster verteilen die Varianz ungleich – bei gleichem volCore lag die Jahresvola der Aktien so rund 15 % über dem Ziel
 * (Median 40 % statt 33–35 %, Index 24 % statt 18–20 %). Rohstoffe, Devisen und Anleihen behalten volCore unverändert.
 */
const STOCK_CORE_K = 0.86;
/** log-OU der Volatilität einen Schritt fortschreiben: Mittel −v/2 (E[e^x] = 1), Grenzen ±3 Standardabweichungen */
function stepLogVol(x, dt, hl, v, shock) {
  if (!(hl > 0) || !(v > 0)) return 0;
  const k = Math.LN2 / hl, mu = -v / 2, sdv = Math.sqrt(v);
  const x0 = Number.isFinite(x) ? x : mu;
  return clamp(x0 - k * (x0 - mu) * dt + Math.sqrt(2 * k * v * dt) * shock, mu - 3 * sdv, mu + 3 * sdv);
}

// ---------------------------------------------------------------- Quote-Basis (docs/BALANCING.md, Abschnitt 30)
// Der Market Maker quotiert um quoteFair(s) = fairer Kurs × e^qd. qd (log.) nimmt auf, was die Quote noch nicht
// nachvollzogen hat, und baut sich jeden Takt ab (stepQuotes):
//   – Modell-Drift (Rauschen, Rückkehr zum inneren Wert) wandert sofort in die Quote, solange sie in der laufenden Minute
//     höchstens quoteCapSigma × Minuten-Vola von ihrem Minutenstart abweicht; der Rest folgt in den nächsten Minuten.
//   – Nachrichten, Neubewertungen (shiftFair), Dividenden, Splits und der Market Impact echter Orders gehen unverändert durch.
//   – Nach einem Neustart oder einer Pause des Spieltakts läuft die Quote einige Minuten lang gleitend (Halbwertszeit
//     quoteGlideMin) auf den neuen Wert zu – auch bei Neubewertungen in dieser Zeit.
// Die Orders im Buch werden davon nicht berührt: ausgeführt wird zu den Preisen im Buch.
/** Pause des Spieltakts, ab der die Quoten gleitend nachziehen (ms) */
export const QUOTE_PAUSE_MS = 30_000;
/** so viele Halbwertszeiten lang gilt der gleitende Übergang nach Neustart/Pause */
export const QUOTE_GLIDE_SPAN = 4;

/** Phasen ohne fortlaufenden Handel, in denen Nachrichten die Eröffnungslücke aufbauen */
const GAP_PHASES = new Set(['closed', 'preopen', 'opening']);
/** größte Änderung von Stimmung und Branchenstimmung durch Meldungen je Schließzeit */
const CLOSED_MOOD_MAX = 0.35;
/** Anlageklassen, deren fairer Kurs bei geschlossener Börse neuen Daten sofort folgt (#trackFv, BALANCING.md 58) */
const FV_TRACK = new Set(['commodity', 'fx']);

// ---------------------------------------------------------------- Dauerhafte Ereigniswirkung (docs/BALANCING.md, Abschnitt 59)
// Ereignisse verschieben den fairen Kurs sofort (shiftFair). Ohne dauerhaften Anteil zog die Rückkehr zum inneren Wert
// (pullHalfLifeDays) die ganze Wirkung binnen Wochen wieder heraus – „gegen die Meldung handeln“ war leicht im Plus. Jetzt
// geht ein Anteil zusätzlich in den inneren Wert (fund.evLog, klingt über ein Spieljahr ab); nur der Rest (die Überreaktion)
// läuft wie bisher zurück. Reine Marktstimmung (sent × 0,004 je Meldung) bleibt vorübergehend.
/** Branchen- und Themenmeldungen: dauerhafter Anteil; Meldung über die Firma selbst (n.symbol): NEWS_PERM_OWN */
export const NEWS_PERM = 0.5, NEWS_PERM_OWN = 0.6;
/** Konjunkturdaten und Frühindikatoren: dauerhafter Anteil und Wirkung je Standardabweichung der Überraschung × Konjunkturbeta */
export const MACRO_PERM = 0.5, MACRO_SURPRISE_K = 0.005, PMI_SURPRISE_K = 0.003;
/** Wahl: Wirkung je Einheit Überraschung bei der Wirtschaftsfreundlichkeit der Regierung und dauerhafter Anteil */
export const ELECTION_K = 0.04, ELECTION_PERM = 0.5;
/** Konsumklima: dauerhafter Anteil der Wirkung auf Konsum und Automobil */
export const CLIMATE_PERM = 0.5;

export class Economy {
  constructor(g) {
    this.g = g;
    this.cbExpect = null;     // { probs, mean, day } – Markterwartung für die nächste Sitzung
    this.cbAt = 0;            // Zeitpunkt der Zinsentscheidung (Sitzungstag, Mitte des Handels)
    this.lastDecision = null;
    this.cascades = [];       // ausstehende Lieferketten-Effekte
    this.outlook = null;      // Branchenausblick (outlook.js), wird beim Start still gesetzt und danach über revalue geändert
    this.outlookF = {};       // eingepreister Faktor je Branche
  }
  get cfg() { return this.g.cfg; }
  get macro() { return this.g.macro; }

  /**
   * Kontext für die Bewertung: Zinsniveau inkl. eingepreistem Zinspfad, eingepreiste Gesetze.
   *  – baseRate: kurzer Zins = Leitzins + gewichteter erwarteter Pfad über vier Sitzungen (world.pathShift); Zinsmarge der
   *    Banken, kurzes Ende der Zinskurve
   *  – nextRate: Leitzins + erwartete Änderung der nächsten Sitzung (Rohstoffe, Dollar und Krypto wie bisher)
   *  – discRate: Diskontsatz der Aktien = 0,3 × kurzer Zins + 0,7 × 10-jährige Rendite (ohne Risiko und Stimmung) + ½ Risiko
   *  – rateEff: kurzer Zins + ½ Risiko (bisherige Bedeutung, für Anzeigen und ältere Aufrufer)
   */
  ctx() {
    const ext = this.g.assets?.ext() ?? { oil: 0, usd: 0, risk: 0 };
    const rate = this.macro.rate;
    const next = rate + (this.cbExpect?.mean ?? 0);
    const short = rate + pathShift(this.cbExpect);
    const infl = (this.macro.published ?? this.macro).inflation;
    return {
      rateEff: short + ext.risk * 0.5, baseRate: short, nextRate: next, discRate: equityDiscount(short, infl) + ext.risk * 0.5,
      risk: ext.risk, oil: ext.oil, gas: ext.gas ?? 0, usd: ext.usd, wheat: ext.wheat ?? 0,
      expect: this.g.pol.expectFactors(), outlook: this.outlookF, energy: this.g.energy?.applied ?? null,
      day: this.g.day, quarterDays: this.cfg.quarterDays, growthAccrual: !!this.cfg.growthAccrual,
    };
  }

  /** Innerer Wert eines beliebigen Instruments (Aktie: Fundamentalwert, sonst Anleihe/Rohstoff/Devise) inkl. Unternehmensereignissen */
  valueOf(s, ctx) {
    const v = this.#rawValue(s, ctx);
    if (Number.isFinite(v)) return v;
    // zweite Schranke: Eine kaputte Zahl in den Daten einer Firma darf nicht in Kurs und Depots laufen – der letzte Wert gilt weiter
    this.g.faults?.report(`bewertung ${s.symbol}`, `innerer Wert ist keine Zahl (${v}) – der bisherige gilt weiter`);
    return [s.fv, s.fair, s.last].find((x) => Number.isFinite(x) && x > 0) ?? v;
  }

  #rawValue(s, ctx) {
    // Anleihen am kurzen Zins mit Pfad; Rohstoffe, Dollar und Krypto an der nächsten Sitzung (unverändert gegenüber früher)
    if (s.kind && s.kind !== 'stock') return this.g.assets.value(s, { ...ctx, rateEff: (s.kind === 'bond' ? ctx.baseRate : ctx.nextRate ?? ctx.baseRate) ?? ctx.rateEff });
    const v = fundamentalValue(s, ctx);
    let w = this.g.corp ? this.g.corp.adjust(s, v) : v;
    if (this.g.npcProd?.pending?.length) w = this.g.npcProd.adjust(s, w);   // angekündigte Produkttermine (npcproducts.js)
    return this.g.merger ? this.g.merger.adjust(s, w) : w;   // Fusion per Aktientausch (merger.js)
  }

  fv(s, ctx = this.ctx()) { return this.valueOf(s, ctx); }

  bumpVol(s, f) { bumpVol(s, f); }

  /** Alle Fundamentalwerte neu berechnen und Zielwerte für den Preisprozess cachen */
  refreshFv() {
    const ctx = this.ctx();
    for (const s of this.g.stocks.values()) s.fv = this.valueOf(s, ctx);
  }

  /**
   * Wert-Sprung durch neue Information (Zahlen, Zinsentscheid, Gesetz): fairer Wert springt um die Änderung
   * des Fundamentalwerts. Quotes des Market Makers werden bei spürbaren Sprüngen sofort gelöscht.
   */
  shiftFair(s, factor) {
    if (!Number.isFinite(factor) || factor <= 0 || s.delisted) return;
    s.fair *= factor;
    // gleitender Übergang nach Neustart/Pause: auch Neubewertungen laufen dann über einige Minuten in die Quote
    if (this.gliding(s)) s.qd = (s.qd ?? 0) - Math.log(factor);
    this.g.causes?.record(s, factor);
    if (Math.abs(factor - 1) > 0.005) {
      s.book.cancelAllOf(`bot:mm:${s.symbol}`);
      if (s.mmState) s.mmState.mid = 0;
    }
  }

  /** Neubewertung nach einer Änderung von Daten: nur die Differenz wirkt */
  revalue(fn) {
    const c0 = this.ctx();
    const before = new Map([...this.g.stocks.values()].map((s) => [s.symbol, this.valueOf(s, c0)]));
    fn();
    const ctx = this.ctx();
    for (const s of this.g.stocks.values()) {
      const after = this.valueOf(s, ctx);
      this.shiftFair(s, after / before.get(s.symbol));
      s.fv = after;
      if (s.fvRef) s.fvRef = after;   // schon eingepreist (#trackFv)
    }
  }

  /**
   * Ereignis mit dauerhaftem Anteil: fairer Kurs springt um impact (Anteil, z. B. 0,01 = +1 %), der Anteil perm davon geht
   * zusätzlich in den inneren Wert (fund.evLog) und läuft nicht über die Rückkehr zum inneren Wert zurück.
   * opts.closed: bei geschlossener Börse dämpfen und deckeln wie Meldungen (#closedNews); opts.full: ungedämpft, zählt aber
   * zum Deckel der Eröffnungslücke. Der Nachrichtendeckel gilt nur für Ursachen „Nachricht: …“ (opengap.js vergleicht ihn mit
   * diesen); Konjunkturdaten und Wahlergebnisse laufen wie jede andere Neubewertung ungedeckelt (closed: false).
   * Liefert die tatsächliche Wirkung (Anteil).
   */
  eventShift(s, impact, perm = 0, { closed = true, full = false } = {}) {
    if (!s || s.delisted || !Number.isFinite(impact) || !impact || impact <= -1) return 0;
    const x = closed ? this.#closedNews(s, impact, { full }) : impact;
    if (!x || x <= -1) return 0;
    this.shiftFair(s, 1 + x);
    this.addPermanent(s, perm * Math.log(1 + x));
    return x;
  }

  /** Dauerhaften Ereignisanteil (log.) in den inneren Wert einer Aktie buchen – der faire Kurs ist schon verschoben */
  addPermanent(s, lr) {
    if (!lr || !Number.isFinite(lr) || s?.kind !== 'stock' || !s.fund || s.delisted) return;
    s.fund.evLog = Math.round(clamp((s.fund.evLog ?? 0) + lr, -0.5, 0.5) * 1e6) / 1e6;
  }

  /** Konjunktur- oder Frühindikator-Überraschung z (in Standardabweichungen) als Gewinninformation je Aktie, Ursache label */
  #macroShift(z, k, label) {
    const g = this.g;
    const run = () => {
      for (const s of g.stocks.values()) {
        if (s.kind !== 'stock' || s.delisted) continue;
        this.eventShift(s, clamp(k * z * (SECTORS[s.sector]?.gdpSens ?? 1), -0.025, 0.025), MACRO_PERM, { closed: false });
      }
    };
    if (g.causes) g.causes.with(label, run); else run();
  }

  /** aktuelle annualisierte Volatilität (Aktien: kurzer Aufschlag × eigene Vola × Markt-Vola) */
  volNow(s) { return s.vol * Math.sqrt((s.hDay ?? 1) * (s.kind === 'stock' ? Math.exp(s.hx ?? 0) * this.volMkt() : 1)); }

  /** relative Varianz des Marktes (Markt-Vola, Mittel 1) */
  volMkt() { const x = this.macro?.volX; return Number.isFinite(x) ? Math.exp(x) : 1; }

  /**
   * Faktoren eines Takts ziehen (Markt, Branchen bei Bedarf) und die Markt-Vola fortschreiben: log-OU mit Halbwertszeit
   * volMktHalfLifeDays und Streuung volMktVar; ihr Rauschen ist mit dem Marktfaktor negativ korreliert (volLeverage) – fällt
   * der Markt, steigt die Vola (Leverage-Effekt, wie im Heston-Modell, unabhängig vom Takt). dt: Handelstage (Abend: gedämpft).
   * Eine Kopplung an die gesamte Marktbewegung (auch Nachrichten und Lücken) schaukelte sich auf: Deren Varianz ist nicht
   * an die Markt-Vola gebunden, die log. Varianz lief zwischen den Grenzen hin und her.
   */
  #drawFactors(dt) {
    const cfg = this.cfg, m = this.macro;
    const zm = gauss();
    this.fz = { m: zm, sec: {} };
    const lev = clamp(cfg.volLeverage ?? 0, 0, 0.95);
    m.volX = Math.round(stepLogVol(m.volX, dt, cfg.volMktHalfLifeDays, cfg.volMktVar ?? 0, -lev * zm + Math.sqrt(1 - lev * lev) * gauss()) * 1e6) / 1e6;
  }

  // ================================================================ Takt
  /** @param {number} dtMs echte Zeit seit dem letzten Takt @param {boolean} marketHours */
  step(dtMs, marketHours, after = null) {
    const g = this.g, cfg = this.cfg, m = this.macro;
    const dtDays = g.clock.dayFraction(dtMs);
    if (dtDays <= 0) return;
    // eingepreiste Meldungen bei Rohstoffen, Devisen und Anleihen klingen rund um die Uhr gleichmäßig ab (assets.js)
    g.assets.decayNews(dtMs);
    if (!marketHours) {
      // Börse zu: nur Krypto bewegt sich (langsamer – die Nacht ist lang). An handelsfreien Tagen (Wochenende, Feiertag)
      // noch langsamer (weekendCryptoPace): Drift und Rauschen von WiboCoin übers Wochenende gedämpft (BALANCING.md 30)
      const night = dtDays * (g.clock.turbo ? 1 : 0.35 * (g.clock.offDay?.() ? cfg.weekendCryptoPace ?? 1 : 1));
      const ctx = this.ctx();
      // Rohstoffe und Devisen: neue Daten der handelsfreien Zeit (Risikoaufschlag, Stimmung, Energielage …) gehen sofort in
      // den fairen Kurs – sie werden zur Eröffnungslücke, statt am nächsten Tag über die Rückkehr zum inneren Wert als
      // Tagestrend nachzulaufen (BALANCING.md 58)
      for (const s of g.stocks.values()) if (FV_TRACK.has(s.kind) && !s.allDay && !s.delisted) this.#trackFv(s, ctx);
      // Market Impact klingt dabei in echter Handelszeit ab (die Bots handeln nachts im selben Takt wie tagsüber; mit der
      // verlangsamten Nachtuhr stauten sich ihre Impulse auf ±5–7 % – WiboCoin sprang nachts im Halbstundentakt, BALANCING.md 18)
      const impRest = Math.exp((-Math.LN2 * (dtDays - night)) / cfg.impactHalfLifeDays);
      for (const s of g.stocks.values()) if (s.allDay) { g.assets.stepOne(s, night); this.#stepPrice(s, night, ctx); s.imp = (s.imp ?? 0) * impRest; }
      // Abend-/Wochenendhandel: alle anderen Werte bewegen sich gedämpft weiter (Nachrichten wirken ohnehin sofort).
      // Rohstoffe und Devisen am Wochenende nur mit weekendFxVol (Standard 0): dort bewegen nur Meldungen (gedeckelt,
      // closedNewsCap) die Quote, die eigentliche Neubewertung kommt als Eröffnungslücke am Montag (BALANCING.md 30)
      // Aktien am Wochenende mit weekendStockVol (Abschnitt 60): vorher bewegten sie sich samstags und sonntags je acht Stunden
      // wie im Abendhandel – die Montagslücke trug mehr als die halbe Tagesvarianz zusätzlich (real ×1,1–1,3 einer Werktagsnacht)
      if (after && cfg.eveningVol > 0) {
        const d = dtDays * cfg.eveningVol, wk = after === 'weekend';
        const dFx = wk ? d * (cfg.weekendFxVol ?? 1) : d, dSt = wk ? d * (cfg.weekendStockVol ?? 1) : d;
        this.uNow = 1;
        if (dSt > 0) this.#drawFactors(dSt);
        for (const s of g.stocks.values()) {
          if (s.allDay || s.kind === 'etf') continue;   // ETFs: indikativer NAV, unten (#etfInav)
          const dd = s.kind === 'commodity' || s.kind === 'fx' ? dFx : s.kind === 'stock' ? dSt : d;
          if (dd > 0) this.#stepPrice(s, dd, ctx, false);
        }
        this.fz = null;
      }
      // Indexfonds: der faire Kurs folgt auch bei geschlossener Börse dem indikativen NAV (Abendquote bzw. Indikation der
      // Bestandteile, etf.js inav) – sonst stünde der ETF nachts auf dem alten NAV und die Eröffnungsauktion des ETF träfe
      // die Lücke der Bestandteile erst später (Kauf zum alten Kurs). Ursache für „Warum bewegt sich der Kurs?“
      this.#etfInav(ctx, after && cfg.eveningVol > 0 ? dtDays * cfg.eveningVol : 0);
      // Turbo: der Handelstag (dayMs) umfasst auch Vorbörse und Abend – das erwartete Wachstum läuft dort ebenfalls ein
      if (g.clock.turbo && ctx.growthAccrual) for (const s of g.stocks.values()) if (!s.allDay) s.fair *= Math.exp(this.#growthStep(s, ctx) * dtDays);
      return;
    }
    g.assets.step(dtDays);
    m.ext = g.assets.ext();
    stepMacro(m, dtDays / cfg.daysPerYear, 2 / cfg.daysPerYear);
    const ctx = this.ctx();
    this.uNow = cfg.intradayU ? intradayU(this.sessionPos()) : 1;
    this.#drawFactors(dtDays);
    for (const s of g.stocks.values()) this.#stepPrice(s, dtDays, ctx);
    this.fz = null;
    if (this.cbAt && g.clock.now() >= this.cbAt) this.#decide();
  }


  /** Stand im fortlaufenden Handel: 0 = Eröffnung, 1 = Schluss (außerhalb: null) */
  sessionPos() {
    const st = this.g.phaseInfo ?? this.g.clock.state?.();
    if (!st || !(st.closeAt > st.openAt)) return null;
    return clamp((this.g.clock.now() - st.openAt) / (st.closeAt - st.openAt), 0, 1);
  }

  /** Gewicht der Handelsaktivität und Varianz zur aktuellen Tageszeit (U-Form, 1 außerhalb des Handels oder ohne intradayU) */
  intradayWeight() {
    if (!this.cfg.intradayU || this.g.market?.phase !== 'continuous') return 1;
    return intradayU(this.sessionPos());
  }

  /** ETFs außerhalb der Börsenzeit: fairer Kurs = indikativer NAV, die Verschiebung mit Ursache (causes.js) */
  #etfInav(ctx, dImp = 0) {
    const g = this.g, cfg = this.cfg;
    const impDecay = dImp > 0 ? Math.exp((-Math.LN2 * dImp) / cfg.impactHalfLifeDays) : 1;
    for (const s of g.stocks.values()) {
      if (s.kind !== 'etf' || s.delisted || !(s.fair > 0)) continue;
      s.imp = (s.imp ?? 0) * impDecay;   // Abend-/Wochenendhandel: Market Impact klingt gedämpft ab (wie bei den Aktien)
      const v = this.valueOf(s, ctx);
      if (!(v > 0) || Math.abs(v / s.fair - 1) < 1e-9) continue;
      const f = v / s.fair;
      s.fv = v;
      g.causes?.with('Indikativer NAV: Bestandteile außerbörslich neu bewertet', () => g.causes.record(s, f));
      s.fair = v;
    }
  }

  /**
   * Fairen Kurs bei geschlossener Börse um die Änderung des inneren Werts seit dem letzten Takt verschieben (Bezug fvRef,
   * nicht gespeichert: nach einem Neustart beginnt die Verfolgung ohne Sprung). Im Handel folgt der Kurs dem inneren Wert
   * wie bisher über die Rückkehr (pullDays); revalue und #stepPrice halten fvRef aktuell.
   */
  #trackFv(s, ctx) {
    const v = this.valueOf(s, ctx);
    if (!(v > 0) || !Number.isFinite(v)) return;
    const ref = s.fvRef;
    s.fvRef = v; s.fv = v;
    if (!(ref > 0)) return;
    const lr = Math.log(v / ref);
    if (Math.abs(lr) < 1e-7) return;
    if (Math.abs(lr) < 0.001 || !this.g.causes?.with) this.shiftFair(s, v / ref);
    else this.g.causes.with('Rohstoffe & Devisen: Marktlage (Börse geschlossen)', () => this.shiftFair(s, v / ref));
  }

  /** Läuft für s gerade der gleitende Übergang nach Neustart/Pause? */
  gliding(s) { return s.glideUntil > 0 && this.g.clock.now() < s.glideUntil; }

  /** Neustart oder Pause des Spieltakts: Quoten aller Werte ziehen einige Minuten lang gleitend nach (quoteGlideMin) */
  startGlide() {
    const min = this.cfg.quoteGlideMin ?? 0;
    if (!(min > 0)) return 0;
    const until = this.g.clock.now() + QUOTE_GLIDE_SPAN * min * 60_000;
    let n = 0;
    for (const s of this.g.stocks.values()) if (!s.delisted) { s.glideUntil = until; n++; }
    return n;
  }

  /** Minuten-Vola eines Werts (Anteil): eingestellte Vola × aktueller Varianzaufschlag, je Handelsminute */
  minuteSigma(s) { return this.volNow(s) * Math.sqrt(this.g.clock.dayFraction(60_000) / this.cfg.daysPerYear); }

  /**
   * Quote-Basis nachziehen (jeden Takt, game.tick): qd baut sich ab – im gleitenden Übergang mit Halbwertszeit
   * quoteGlideMin, sonst so weit, wie die Minutenkerze es zulässt (je Minute höchstens ±quoteCapSigma × Minuten-Vola
   * Modellbewegung gegenüber dem Minutenstart). Zur Eröffnungsauktion gilt der volle Wert (Eröffnungslücke).
   */
  stepQuotes(dtMs) {
    const g = this.g, cfg = this.cfg, now = g.clock.now();
    const k = cfg.quoteCapSigma ?? 0, glideMs = (cfg.quoteGlideMin ?? 0) * 60_000;
    const minute = Math.floor(now / 60_000);
    const opening = g.market.phase === 'opening';
    for (const s of g.stocks.values()) {
      if (!s.qd) { s.qp = 0; continue; }
      if (s.delisted || (opening && !s.allDay) || !Number.isFinite(s.qd)) { s.qd = 0; s.qp = 0; continue; }
      if (glideMs > 0 && this.gliding(s)) {
        s.qd *= Math.exp((-Math.LN2 * Math.max(0, dtMs)) / glideMs);
        s.qp = 0;
      } else if (k > 0) {
        if (s.qMin !== minute) { s.qMin = minute; s.qp = 0; }
        const cap = k * this.minuteSigma(s) * Math.max(1, dtMs / 60_000);   // grobe Takte (Vorjahres-Simulation): je Minute des Takts
        const p = s.qp ?? 0, next = clamp(p - s.qd, -cap, cap);
        s.qd += next - p;
        s.qp = next;
      } else s.qd = 0;
      if (Math.abs(s.qd) < 1e-9) s.qd = 0;
    }
  }

  /** Wachstum des inneren Werts je Handelstag aus dem erwarteten Gewinnwachstum (log., fundamentals.growthAccrual) */
  #growthStep(s, ctx) {
    if (s.kind !== 'stock' || !s.fund || s.delisted) return 0;
    return Math.log(growthAccrual(s.fund, ctx.day + 1, ctx.quarterDays) / growthAccrual(s.fund, ctx.day, ctx.quarterDays));
  }

  /** Preisprozess des „fairen“ Kurses eines Instruments über dtDays Handelstage (grow: Handelszeit, Wachstum läuft ein) */
  #stepPrice(s, dtDays, ctx, grow = true) {
    if (s.delisted) return;                  // von der Börse genommen: Kurs eingefroren
    const cfg = this.cfg;
    decayMmInv(s, dtDays, cfg.mmInvHalfLifeDays);
    const misK = (Math.LN2 / (cfg.misHalfLifeDays ?? 15)) * dtDays;
    const impDecay = Math.exp((-Math.LN2 * dtDays) / cfg.impactHalfLifeDays);
    if (s.kind === 'etf') {
      // Indexfonds: der faire Kurs ist der NAV des Korbs (etf.js) – ohne eigenes Rauschen; Market Impact klingt ab
      s.fv = this.valueOf(s, ctx);
      if (s.fv > 0) s.fair = s.fv;
      s.imp = (s.imp ?? 0) * impDecay;
      return;
    }
    if (s.kind === 'stock') { this.#stepStock(s, dtDays, ctx, grow, misK, impDecay); return; }
    {
      // Anleihen, Rohstoffe, Devisen, Krypto: relative Varianz im Log-Raum kehrt mit Halbwertszeit 1 Handelstag zu 1 zurück,
      // Sprünge, Nachrichten und Zahlen treiben sie nach oben; dazu fette Ränder
      const L = (s.vol ** 2 * dtDays) / 252;
      let z = gauss();
      if (Math.random() < 0.2 * dtDays) { z *= rnd(2.5, 4); bumpVol(s, 1.4); }
      const x = Math.log(s.hDay ?? 1) * Math.exp(-Math.LN2 * dtDays) + 0.25 * Math.sqrt(dtDays) * gauss();
      s.hDay = clamp(Math.exp(x), VOL_MIN, VOL_MAX);
      // volCore: Anteil des Grundrauschens an der eingestellten Volatilität (Echtzeit-Kalender 0,58, siehe settings.js)
      const eps = Math.sqrt(s.hDay * L) * (cfg.volCore ?? 1) * z;
      // verborgene Fehlbewertung (Ornstein-Uhlenbeck) – niemand kennt sie genau
      s.mis = (s.mis ?? 0) * (1 - misK) + (s.misSd ?? cfg.misSd) * Math.sqrt(2 * misK) * gauss();
      if (s.kind !== 'bond') this.g.assets.noise(s, eps, s.hDay * L * (cfg.volCore ?? 1) ** 2);   // dauerhafter Teil des Rauschens (BALANCING.md 68)
      s.fv = this.valueOf(s, ctx);
      if (FV_TRACK.has(s.kind)) s.fvRef = s.fv;   // Bezug für #trackFv
      const target = s.fv * Math.exp(s.mis);
      const pull = ((Math.LN2 / (s.pullDays ?? cfg.pullHalfLifeDays)) * dtDays) * Math.log(target / s.fair);
      const step = pull - 0.5 * s.hDay * L + eps;
      s.fair *= Math.exp(step);
      // Modell-Drift erst über die Quote-Basis (stepQuotes): je Minute höchstens quoteCapSigma × Minuten-Vola
      if (cfg.quoteCapSigma > 0 || this.gliding(s)) s.qd = (s.qd ?? 0) - step;
      s.imp = (s.imp ?? 0) * impDecay;
    }
  }

  /**
   * Preisprozess einer Aktie (docs/BALANCING.md, Abschnitt 60). Grundrauschen z = Beta·√ρm·Zm + √ρs·Zs + Rest·ε aus den
   * Faktoren des Takts (#drawFactors), Varianz = Ziel-Vola² × hDay (kurzer Aufschlag) × eigene Vola × Markt-Vola, im Handel
   * nach der Tageszeit gewichtet (uNow). Der Anteil noisePermShare des Rauschens geht zugleich in den inneren Wert
   * (fund.nLog) und bleibt; die Schätzungsänderungen der Analysten (fundIdioSd) laufen im Handel je Takt ein (fund.rwLog,
   * zur Vorbörse in den Konsens übernommen) statt als Sprung um 08:00. Zurück zum inneren Wert × e^Fehlbewertung läuft nur
   * der vorübergehende Rest.
   */
  #stepStock(s, dtDays, ctx, grow, misK, impDecay) {
    const cfg = this.cfg, m = this.macro, f = s.fund;
    const fz = this.fz;
    const dtN = dtDays * (grow ? this.uNow ?? 1 : 1);   // Varianzzeit (U-Form im Handel)
    const L = (s.vol ** 2 * dtN) / 252;
    // Faktoren: Markt (Beta je Branche) und Branche, Rest eigenes Rauschen; Varianz von z bleibt 1
    const rm = clamp(cfg.mktFactorRho ?? 0, 0, 0.45), rs = clamp(cfg.sectorFactorRho ?? 0, 0, 0.3);
    const wm = fz ? stockBeta(s) * Math.sqrt(rm) : 0, ws = fz ? Math.sqrt(rs) : 0;
    const zs = ws > 0 ? (fz.sec[s.sector] ??= gauss()) : 0;
    const z = wm * (fz?.m ?? 0) + ws * zs + Math.sqrt(Math.max(0, 1 - wm * wm - ws * ws)) * gauss();
    // kurzer Aufschlag (Nachrichten, Zahlen, Zinsentscheid) klingt mit Halbwertszeit HDAY_HL_STOCK Handelstagen ab
    s.hDay = clamp(Math.exp(Math.log(s.hDay ?? 1) * Math.exp((-Math.LN2 * dtDays) / HDAY_HL_STOCK)), VOL_MIN, VOL_MAX);
    // eigene Vola: log-OU, steigt nach eigenen Kursrückgängen (Leverage, halb so stark wie beim Markt)
    const lev = clamp((cfg.volLeverage ?? 0) * 0.5, 0, 0.95);
    s.hx = stepLogVol(s.hx, dtDays, cfg.volIdioHalfLifeDays, cfg.volIdioVar ?? 0, -lev * z + Math.sqrt(1 - lev * lev) * gauss());
    const H = s.hDay * Math.exp(s.hx) * this.volMkt();
    const core = (cfg.volCore ?? 1) * STOCK_CORE_K;
    const v2 = H * L * core * core;
    const eps = Math.sqrt(v2) * z;
    // dauerhafter Teil des Rauschens und Schätzungsänderungen der Analysten (beide auch im inneren Wert)
    let perm = 0;
    if (f) {
      const phi = clamp(cfg.noisePermShare ?? 0, 0, 1);
      if (phi > 0) f.nLog = (f.nLog ?? 0) + phi * eps - 0.5 * phi * phi * v2;
      if (grow && cfg.intradayConsensus) {
        const sdC = consensusSdDay(s, cfg.quarterDays, cfg.fundIdioSd);
        // in unruhigen Phasen (H) kommen auch mehr Neuigkeiten zu den Gewinnen – die Vola-Cluster gelten für beide Teile
        if (sdC > 0) { const vc = sdC * sdC * dtN * H; perm = Math.sqrt(vc) * gauss() - 0.5 * vc; f.rwLog = (f.rwLog ?? 0) + perm; }
      }
    }
    // verborgene Fehlbewertung (Ornstein-Uhlenbeck) – niemand kennt sie genau
    s.mis = (s.mis ?? 0) * (1 - misK) + (s.misSd ?? cfg.misSd) * Math.sqrt(2 * misK) * gauss();
    s.fv = this.valueOf(s, ctx);
    const target = s.fv * Math.exp(s.mis);
    const pull = ((Math.LN2 / (s.pullDays ?? cfg.pullHalfLifeDays)) * dtDays) * pullGap(Math.log(target / s.fair), cfg.pullGapRef);
    // Erwartetes Gewinnwachstum (fundamentals.growthAccrual): der innere Wert wächst je Handelstag um diesen Schritt, der faire
    // Kurs während der Handelszeit gleichmäßig mit – sonst liefe er mit der Halbwertszeit der Rückkehr hinterher
    const gAcc = grow && ctx.growthAccrual ? this.#growthStep(s, ctx) * dtDays : 0;
    const drift = (((m.sectorMood[s.sector] ?? 0) * 0.8 + m.sentiment * 0.4) * dtDays) / 252 + gAcc;
    const step = drift + pull - 0.5 * v2 + eps + perm;
    s.fair *= Math.exp(step);
    // Modell-Drift erst über die Quote-Basis (stepQuotes): je Minute höchstens quoteCapSigma × Minuten-Vola
    if (cfg.quoteCapSigma > 0 || this.gliding(s)) s.qd = (s.qd ?? 0) - step;
    s.imp = (s.imp ?? 0) * impDecay;
  }

  // ================================================================ Handelstag
  /** Vorbörse eines neuen Handelstags: Zahlen, Dividenden, Konjunkturdaten, Zentralbank-Termine */
  newDay() {
    const g = this.g, cfg = this.cfg;
    for (const s of g.stocks.values()) if (s.kind === 'stock') this.#runFundamentals(s);
    try { g.npcStrat?.newDay(); } catch (e) { console.warn('[strategie]', e.message); }   // fällige Strategiewirkungen, Unsicherheitsphase (npcstrat.js)
    try { g.pAct?.newDay(); } catch (e) { console.warn('[kampagne]', e.message); }       // Aktionärskampagnen der Spieler (playeractivist.js)
    g.assets.newDay();
    g.corp?.newDay();
    this.#runCascades();
    // eigene Ursache für Konjunkturdaten und Zinserwartung (sonst liefe deren Neubewertung unter der letzten Lieferkette)
    g.causes?.set('Konjunkturdaten & Zinserwartung');
    try { runScript(g); } catch (e) { console.warn('[szenario]', e.message); }
    if (g.day % cfg.macroEveryDays === 0) this.#release();
    else if (cfg.macroEveryDays >= 2 && g.day % cfg.macroEveryDays === Math.floor(cfg.macroEveryDays / 2)) this.#indicators();
    const untilCb = cfg.cbEveryDays - (g.day % cfg.cbEveryDays);
    if (untilCb === cfg.cbEveryDays) {
      // Sitzungstag: Entscheidung zur Mitte des Handelstags
      const st = g.clock.state();
      this.cbAt = st.openAt + (st.closeAt - st.openAt) * (g.clock.turbo ? 0.5 : 0.6);
    } else if (untilCb === 1) this.#forwardGuidance();
    if (!this.cbExpect || this.cbExpect.forDay < g.day) this.#expect();
    stepMoodAvg(this.macro);
    this.updateOutlook();
    this.refreshFv();
    // Analysten: jedes Haus revidiert für sich (im Mittel alle ANALYST_REVISE_DAYS Handelstage, nach den Zahlen meist sofort)
    // und verankert sein Ziel überwiegend am Kurs. Früher kam jeden Tag ein frisches Ziel aus dem inneren Wert – „Kursziel mit
    // Abschlag kaufen“ war damit fast risikolos (docs/BALANCING.md Abschnitte 14 und 60).
    for (const s of g.stocks.values()) {
      if (s.kind !== 'stock' || s.delisted) continue;
      stepAnalystError(s.fund);
      const before = s.fund.analysts?.ratings ?? null;
      const p = s.fund.quarters?.at(-1)?.day === g.day ? ANALYST_EARN_REVISE : 1 / ANALYST_REVISE_DAYS;
      if (updateAnalysts(s, analystAnchor(s), { p }) && before) { try { g.mktai?.analysts(s, before); } catch (e) { console.warn('[märkte/ki] analysten', e.message); } }   // Begründung zu Hoch-/Abstufungen (mktai.js)
    }
  }

  // ================================================================ Lieferketten
  /** Schock bei einem Lieferanten kommt mit Verzögerung gedämpft bei den Abnehmern an (impact: Kursfaktor − 1) */
  cascade(sector, impact, cause) {
    if (!Number.isFinite(impact) || Math.abs(impact) < 0.002) return;
    for (const [dst, w] of Object.entries(SUPPLY[sector] ?? {})) {
      this.cascades.push({ from: sector, sector: dst, impact: impact * w, day: this.g.day + (w >= 0.3 ? 1 : 2), cause: cause ?? SECTORS[sector].name });
    }
    if (this.cascades.length > 60) this.cascades.splice(0, this.cascades.length - 60);
  }

  #runCascades() {
    const g = this.g;
    const due = this.cascades.filter((c) => c.day <= g.day);
    if (!due.length) return;
    this.cascades = this.cascades.filter((c) => c.day > g.day);
    const bySector = {};
    for (const c of due) {
      const b = (bySector[c.sector] ??= { impact: 0, causes: new Set(), from: new Set() });
      b.impact += c.impact; b.causes.add(c.cause); b.from.add(c.from);
    }
    for (const [sec, b] of Object.entries(bySector)) {
      g.causes?.set(`Lieferkette: ${[...b.causes].join(', ')}`);
      const imp = clamp(b.impact, -0.06, 0.06);
      const affected = [];
      for (const s of g.stocks.values()) {
        if (s.sector !== sec || s.kind !== 'stock' || s.delisted) continue;
        const x = this.#closedNews(s, imp, { full: true });   // zum Tagesbeginn: zählt zum Deckel der Eröffnungslücke
        if (x) this.shiftFair(s, 1 + x);
        bumpVol(s, 1 + Math.abs(imp) * 20); affected.push(s.symbol);
      }
      this.macro.sectorMood[sec] = clamp(this.macro.sectorMood[sec] + imp * 5, -1, 1);
      if (Math.abs(imp) >= 0.004) {
        const fromTxt = [...b.from].map((x) => SECTORS[x].name).join(', ');
        const title = imp < 0
          ? `Lieferketten: Engpässe bei ${fromTxt} (${[...b.causes].join(', ')}) belasten ${SECTORS[sec].name}`
          : `Lieferketten: Rückenwind von ${fromTxt} (${[...b.causes].join(', ')}) stützt ${SECTORS[sec].name}`;
        g.addNews({ id: `chain-${Date.now()}-${sec}`, title, source: 'Wirtschaftsredaktion', real: false, sentiment: clamp(imp * 15, -1, 1), sectors: [sec], affected, ts: Date.now() }, false);
      }
    }
  }

  // ================================================================ Frühindikatoren
  /** Einkaufsmanagerindex und Geschäftsklima – laufen der Konjunktur voraus */
  #indicators() {
    const g = this.g, m = this.macro;
    const ahead = m.gdp + ((m.gdpEq ?? m.gdp) - m.gdp) * 0.5;
    const ind = (m.indicators ??= { pmi: 50, climate: 100, history: [] });
    const prev = { pmi: ind.pmi, climate: ind.climate };
    const pmi = +(50 + 3.2 * (ahead - TREND_GDP) + 2 * m.sentiment + gauss() * 0.8).toFixed(1);
    const climate = +(100 + 4 * (ahead - TREND_GDP) + 3 * m.sentiment + gauss() * 1).toFixed(1);
    const consensus = { pmi: +(prev.pmi + (pmi - prev.pmi) * 0.5 + gauss() * 0.4).toFixed(1), climate: +(prev.climate + (climate - prev.climate) * 0.5 + gauss() * 0.5).toFixed(1) };
    const surprise = { pmi: +(pmi - consensus.pmi).toFixed(1), climate: +(climate - consensus.climate).toFixed(1) };
    Object.assign(ind, { pmi, climate, consensus, surprise, ts: Date.now(), day: g.day });
    ind.history.push({ ts: Date.now(), day: g.day, pmi, climate });
    if (ind.history.length > 60) ind.history.shift();
    const su = surprise.pmi / 2 + surprise.climate / 3;
    m.sentiment = nudgeMood(m.sentiment, su * 0.1);
    // Überraschung der Frühindikatoren (su ≈ 1 je Standardabweichung) als Gewinninformation, zur Hälfte dauerhaft
    if (Math.abs(su) >= 0.25) this.#macroShift(clamp(su, -4, 4), PMI_SURPRISE_K, `Frühindikatoren: ${su > 0 ? 'besser' : 'schlechter'} als erwartet`);
    for (const [k, sec] of Object.entries(SECTORS)) m.sectorMood[k] = clamp(m.sectorMood[k] + su * sec.gdpSens * 0.05, -1, 1);
    const p = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const txt = `Frühindikatoren: Einkaufsmanagerindex ${p(pmi)} (erw. ${p(consensus.pmi)}, ${pmi >= 50 ? 'Expansion' : 'Schrumpfung'}), Wiborien-Klimaindex ${p(climate)} (erw. ${p(consensus.climate)})`;
    g.addNews({ id: `pmi-${Date.now()}`, title: txt, source: 'Verband der Einkaufsmanager · Institut für Wirtschaftsforschung Wiborien', real: false, sentiment: clamp(su * 0.3, -1, 1), sectors: [], ts: Date.now() }, false);
    g.log('macro', txt);
  }

  /** nächster Sitzungstag (Handelstag-Nummer) */
  nextCbDay() {
    const e = this.cfg.cbEveryDays;
    const d = this.g.day;
    return d % e === 0 && this.cbAt && this.g.clock.now() < this.cbAt ? d : d + (e - (d % e));
  }

  #expect(hint) {
    this.revalue(() => this.#setExpect(hint));
  }

  /**
   * Markterwartung setzen (ohne Neubewertung – Aufrufer preisen über revalue ein): nächste Sitzung aus dem Monte-Carlo der
   * öffentlichen Daten, nach einem Zinssignal zu CB_HINT_TRUST in Richtung des Signals; dazu der erwartete Pfad über vier
   * Sitzungen (world.cbPath). Vorher war nur die nächste Sitzung eingepreist: Ein Zinszyklus lief Schritt für Schritt
   * vorhersehbar in die Kurse (docs/BALANCING.md, Abschnitt 59).
   */
  #setExpect(hint) {
    // ohne Angabe: ein Zinssignal für dieselbe Sitzung bleibt gültig (Konjunkturdaten am Sitzungstag löschen es nicht)
    const forDay = this.nextCbDay();
    if (hint === undefined) hint = this.cbExpect?.forDay === forDay && Number.isFinite(this.cbExpect?.hint) ? this.cbExpect.hint : null;
    const e = cbExpectation(this.macro);
    if (hint !== null) {
      // Forward Guidance: Erwartung verschiebt sich deutlich in Richtung des Signals
      for (const k of Object.keys(e.probs)) e.probs[k] *= 1 - CB_HINT_TRUST;
      e.probs[hint] = (e.probs[hint] ?? 0) + CB_HINT_TRUST;
      e.mean = Object.entries(e.probs).reduce((a, [k, v]) => a + Number(k) * v, 0);
    }
    this.cbExpect = { ...e, path: cbPath(this.macro, e.mean), forDay, hint };
  }

  #forwardGuidance() {
    this.g.causes?.set('Zinssignal der Zentralbank');
    const hint = councilVote(this.macro, { useTrue: true, noise: 0.15 }).decision;
    const word = hint > 0 ? 'eine Zinsanhebung' : hint < 0 ? 'eine Zinssenkung' : 'eine Zinspause';
    this.#expect(hint);
    const txt = `Notenbank-Präsidentin deutet für die morgige Sitzung ${word} an`;
    this.g.addNews({ id: `fg-${Date.now()}`, title: txt, source: 'Zentralbank', real: false, sentiment: 0, sectors: [], ts: Date.now() }, false);
    this.g.log('policy', txt);
  }

  #decide() {
    const g = this.g, m = this.macro;
    g.causes?.set('Zinsentscheid der Zentralbank');
    this.cbAt = 0;
    const { decision, votes } = this.councilDecision();
    const expected = this.cbExpect?.mean ?? 0;
    const surprise = decision - expected;
    // Neuer Leitzins und gleich die Erwartung für die folgenden Sitzungen (Pfad ab dem neuen Zins) in einem Schritt: Ein
    // erwarteter Entscheid bewegt die Kurse kaum, eine Überraschung um sich selbst und die geänderte Pfaderwartung
    this.revalue(() => {
      m.rate = Math.max(0, +(m.rate + decision).toFixed(2));
      this.#setExpect(null);
    });
    if (Math.abs(surprise) > 0.1) for (const s of g.stocks.values()) bumpVol(s, 1.8);
    m.sentiment = nudgeMood(m.sentiment, -surprise * 0.5);
    this.updateOutlook('Zinsentscheid');
    // Meldungstext mit deutschem Dezimalkomma (Offline-Texte und Sprachmodell zitieren die Überschrift wörtlich)
    const rateT = m.rate.toFixed(2).replace('.', ',');
    const verb = decision === 0 ? `belässt den Leitzins bei ${rateT} %` : `${decision > 0 ? 'erhöht' : 'senkt'} den Leitzins um ${Math.abs(decision * 100)} Bp. auf ${rateT} %`;
    const exp = Math.abs(surprise) < 0.05 ? 'wie erwartet' : `Markt hatte ${expected >= 0 ? '+' : ''}${Math.round(expected * 100)} Bp. erwartet – ${surprise > 0 ? 'falkenhafte' : 'taubenhafte'} Überraschung`;
    const txt = `Zentralbank ${verb} (${exp}; Rat ${votes.map((v) => (v > 0 ? '+' : v < 0 ? '−' : '0')).join('')})`;
    this.lastDecision = { ts: Date.now(), decision, expected, votes, rate: m.rate };
    const cbNews = { id: `cb-${Date.now()}`, title: txt, source: 'Zentralbank', real: false, sentiment: 0, sectors: [], ts: Date.now() };
    try { g.mktai?.cbDecision({ decision, expected, votes, rate: m.rate, news: cbNews }); } catch (e) { console.warn('[märkte/ki] zentralbank', e.message); }   // Pressekonferenz und Protokoll (mktai.js), nur Text
    g.addNews(cbNews, false);
    g.log('policy', txt);
  }

  /**
   * Entscheid des Rats: Mit CB_HINT_FOLLOW folgt er dem Zinssignal vom Vortag (die Lage ändert sich über Nacht kaum),
   * sonst entscheidet er frei nach der Taylor-Regel. Vorher wich jeder achte Entscheid vom Signal ab, 17 % der Entscheide
   * überraschten um mehr als 10 Bp. (real nach einem Signal am Vortag unter 5 %). Die Stimmen werden beim Folgen gemeinsam
   * verschoben, sodass der Median dem Entscheid entspricht.
   */
  councilDecision() {
    const m = this.macro, e = this.cbExpect;
    const cv = councilVote(m);
    const hint = e && Number.isFinite(e.hint) && e.forDay === this.g.day ? e.hint : null;
    if (hint === null || cv.decision === hint || Math.random() >= CB_HINT_FOLLOW) return cv;
    const shift = hint - cv.decision;
    const votes = cv.votes.map((v) => Math.max(-0.5, Math.min(0.5, v + shift))).sort((a, b) => a - b);
    return { decision: votes[3], votes };
  }

  #release() {
    const g = this.g, m = this.macro;
    // Neue Daten und neue Zinserwartung in einem Schritt einpreisen: die veröffentlichte Inflation verschiebt die
    // Inflationserwartung der Zinskurve und damit Anleihen und den Diskontsatz der Aktien, das BIP die Kreditaufschläge
    let r = null;
    this.revalue(() => { r = releaseMacro(m); this.#setExpect(); });
    const su = r.surprise;
    // Überraschungen bewegen Stimmung und Sektoren; Inflation über Zinserwartung
    m.sentiment = nudgeMood(m.sentiment, su.gdp * 0.3 - su.unemployment * 0.3 - Math.max(0, su.inflation) * 0.2);
    for (const [k, sec] of Object.entries(SECTORS)) m.sectorMood[k] = clamp(m.sectorMood[k] + su.gdp * sec.gdpSens * 0.15, -1, 1);
    // Wachstums- und Arbeitsmarktüberraschung als Gewinninformation: ≈ 0,5 % je Standardabweichung × Konjunkturbeta, zur
    // Hälfte dauerhaft (MACRO_PERM); vorher bewegten Konjunkturdaten die Aktien nur über Stimmung und Zinserwartung
    const z = clamp((su.gdp ?? 0) / 0.2 - 0.5 * (su.unemployment ?? 0) / 0.1, -4, 4);
    if (Math.abs(z) >= 0.25) this.#macroShift(z, MACRO_SURPRISE_K, `Konjunkturdaten: Wachstum ${z > 0 ? 'besser' : 'schlechter'} als erwartet`);
    const p = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const txt = `Konjunkturdaten: Inflation ${p(r.inflation)} % (erw. ${p(r.consensus.inflation)}), Wachstum ${p(r.gdp)} % (erw. ${p(r.consensus.gdp)}), Arbeitslosigkeit ${p(r.unemployment)} % (erw. ${p(r.consensus.unemployment)})`;
    g.addNews({ id: `macro-${Date.now()}`, title: txt, source: 'Statistikamt', real: false, sentiment: clamp(su.gdp - su.unemployment, -1, 1) * 0.5, sectors: [], ts: Date.now() }, false);
    g.log('macro', txt);
  }

  #runFundamentals(s) {
    if (s.delisted) return;                  // keine Zahlen, Dividenden oder Ratings mehr
    const g = this.g;
    g.causes?.set('Quartalszahlen & Unternehmensdaten');
    const before = this.valueOf(s, this.ctx());
    const sl0 = streakLog(s.fund);
    let earned = null, earnNews0 = null;
    for (const ev of dailyFundamentals(s, g.day, this.macro, this.cfg.quarterDays, this.cfg.fundIdioSd, { intraday: !!this.cfg.intradayConsensus })) {
      if (ev.kind === 'earnings') {
        const q = ev.quarter;
        earned = ev;
        bumpVol(s, 3);
        if (Math.abs(q.surprise) > 0.08) this.cascade(s.sector, q.surprise * 0.12, `Zahlen ${s.symbol}`);
        g.credit?.onEarnings(s, ev, this.ctx());
        if (s.firm) g.firm?.onEarnings(s, ev);   // Spielerfirma (firm.js): Vorstandsentscheidungen, Prognose, Glaubwürdigkeit
        const st = ev.broke ? ` · Gewinnserie nach ${ev.broke.n} Quartalen gerissen` : streakText(s.fund) && ev.streak >= 3 ? ` · ${streakText(s.fund)}` : '';
        const title = `${s.name}: Gewinn je Aktie ${fmtEps(q.eps)} € – Erwartung ${fmtEps(q.est)} € ${q.surprise >= 0 ? 'übertroffen' : 'verfehlt'} (${q.surprise >= 0 ? '+' : ''}${(q.surprise * 100).toFixed(1).replace('.', ',')} %), Ausblick ${ev.guidance >= 0.01 ? 'angehoben' : ev.guidance <= -0.01 ? 'gesenkt' : 'bestätigt'}${ev.dividend > 0 ? ` · Dividende ${fmt(ev.dividend)} €` : ''}${st}`;
        const earnNews = { id: `earn-${Date.now()}-${s.symbol}`, title, source: 'Unternehmensmeldung', real: false, sentiment: clamp(q.surprise * 4, -1, 1), sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() };
        earnNews0 = earnNews;
        // Auszug der Telefonkonferenz (mktai.js), nur Text – entfällt, wenn die Firma ihre eigene Konferenz hält (npccall.js)
        if (s.firm || !g.npcCall?.takes(s)) { try { g.mktai?.earnings(s, ev, earnNews); } catch (e) { console.warn('[märkte/ki] telefonkonferenz', e.message); } }
        g.addNews(earnNews, false);
        // Firmenchronik: deutliche Überraschungen, gerissene Serien und Dividendenänderungen
        if (Math.abs(q.surprise) >= 0.05 || ev.broke) g.chronicle?.add?.(s.symbol, { kind: 'earnings', title: `Quartalszahlen ${q.label}: Erwartung ${q.surprise >= 0 ? 'übertroffen' : 'verfehlt'} (${q.surprise >= 0 ? '+' : ''}${(q.surprise * 100).toFixed(1).replace('.', ',')} %)`, text: `Gewinn je Aktie ${fmtEps(q.eps)} € (Erwartung ${fmtEps(q.est)} €)${st}`, data: { eps: q.eps, surprise: q.surprise } });
        const prevDiv = s.fund.lastDividend ?? 0, div = ev.dividend ?? 0;
        if (prevDiv > 0 && div <= 0) g.chronicle?.add?.(s.symbol, { kind: 'dividend', title: 'Dividende ausgesetzt', text: `Zuletzt ${fmt(prevDiv)} € je Aktie` });
        else if (prevDiv <= 0 && div > 0) g.chronicle?.add?.(s.symbol, { kind: 'dividend', title: `Dividende wieder aufgenommen: ${fmt(div)} € je Aktie` });
        else if (prevDiv > 0 && Math.abs(div / prevDiv - 1) >= 0.15) g.chronicle?.add?.(s.symbol, { kind: 'dividend', title: `Dividende ${div > prevDiv ? 'erhöht' : 'gesenkt'}: ${fmt(div)} € je Aktie (${div > prevDiv ? '+' : '−'}${Math.round(Math.abs(div / prevDiv - 1) * 100)} %)`, text: `Zuvor ${fmt(prevDiv)} € je Aktie` });
      } else if (ev.kind === 'warning') {
        bumpVol(s, 2.5);
        this.cascade(s.sector, -ev.cut * 0.2, `Gewinnwarnung ${s.symbol}`);
        startInstitutional(s, 'sell', 1.2);
        const wn = { id: `warn-${Date.now()}-${s.symbol}`, title: `Gewinnwarnung: ${s.name} senkt Prognose um ${(ev.cut * 100).toFixed(0)} %`, source: 'Unternehmensmeldung', real: false, sentiment: -0.8, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() };
        g.addNews(wn, false);
        // Ad-hoc-Mitteilung der Firma (firmpress.js): neue und alte Konsensschätzung, Zeit bis zu den Zahlen – nur Text
        g.firmPress?.release(s, { kind: 'warning', level: 'adhoc', newsId: wn.id, facts: { expChangePct: -Math.round(ev.cut * 100), eps: s.fund.consensus, oldEps: Math.round((s.fund.consensus / (1 - ev.cut)) * 100) / 100, daysToEarnings: Math.max(1, (s.fund.nextEarningsDay ?? g.day + 1) - g.day) } });
        g.chronicle?.add?.(s.symbol, { kind: 'warning', title: `Gewinnwarnung: Prognose um ${(ev.cut * 100).toFixed(0)} % gesenkt` });
      } else if (ev.kind === 'exdiv') {
        g.ex.exDividend(s, ev.amount);
        if (s.firm) g.firm?.onDividend(s, ev.amount);   // Gründerbeteiligungen erhalten ihren Anteil (firm.js)
      }
    }
    // Nur die Änderung des Fundamentalwerts wirkt (kein doppelter Sprung, kein planbarer Nachlauf).
    // Die Dividende selbst ist bereits über den Abschlag verrechnet.
    const after = this.valueOf(s, this.ctx());
    // Ex-Tag: der Abschlag ist bereits gebucht – nur übrige Änderungen (z. B. Politikeffekte) wirken
    const move = s.fund.divAccStart === g.day ? (after + (s.fund.lastDividend ?? 0)) / before : after / before;
    // Gewinnserie (Aufgeld, Enttäuschungsabschlag) als eigene Ursache buchen, der Rest zählt zu den Zahlen
    const sMove = Math.exp(streakLog(s.fund) - sl0);
    const rest = move / sMove;
    if (Math.abs(rest - 1) > 1e-4) this.shiftFair(s, rest);
    if (Math.abs(sMove - 1) > 1e-4) {
      const lbl = earned?.broke ? `Gewinnserie gerissen (nach ${earned.broke.n} Quartalen)` : earned ? `Gewinnserie: ${streakText(s.fund) || 'Aufgeld'}` : 'Gewinnserie: Enttäuschung klingt ab';
      g.causes ? g.causes.with(lbl, () => this.shiftFair(s, sMove)) : this.shiftFair(s, sMove);
    }
    if (Math.abs(move - 1) > 0.02) startInstitutional(s, move > 1 ? 'buy' : 'sell', clamp(Math.abs(move - 1) * 25, 0.5, 3));
    s.fv = after;
    if (earned) g.credit?.review(s, 'Quartalszahlen');
    // NPC-Firmen: Vorstand, Lebenszyklus und Strategie nach den Zahlen (npcstrat.js)
    if (earned && !s.firm) { try { g.npcStrat?.onEarnings(s, earned); } catch (e) { console.warn('[strategie]', e.message); } }
    // NPC-Firmen: Jahresprognose bestätigen, anheben oder senken, Glaubwürdigkeit des Vorstands (npcguide.js)
    if (earned && !s.firm) { try { g.npcGuide?.onEarnings(s, earned); } catch (e) { console.warn('[prognose]', e.message); } }
    // NPC-Firmen: Leerverkäufer-Studie auflösen (npcshort.js), danach die Telefonkonferenz mit allen Fakten (npccall.js, nur Text)
    if (earned && !s.firm) { try { g.npcShort?.onEarnings(s, earned); } catch (e) { console.warn('[leerverkaeufer]', e.message); } }
    if (earned && !s.firm) g.npcCall?.onEarnings(s, earned, earnNews0);
  }

  // ================================================================ Branchenausblick
  /** Eingaben für den Ausblick aus dem Spielzustand */
  #outlookInput() {
    const g = this.g, m = this.macro;
    const policy = {};
    for (const [k, v] of Object.entries(g.pol?.expectFactors() ?? {})) policy[k] = (policy[k] ?? 0) + Math.log(v);
    // in den letzten zwei Quartalen in Kraft getretene Gesetze geben Rückenwind bzw. Gegenwind
    for (const r of Object.values(g.pol?.inForce ?? {})) {
      if (!(g.day - (r.day ?? 0) <= this.cfg.quarterDays * 2 && g.day >= (r.day ?? 0))) continue;
      for (const [k, v] of Object.entries(r.effects ?? {})) policy[k] = (policy[k] ?? 0) + v;
    }
    const normal = {};
    for (const k of Object.keys(SECTORS)) {
      const xs = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && s.sector === k).map((s) => s.fund?.g ?? s.growth);
      normal[k] = xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0.03;
    }
    m.moodAvg ??= { ...m.sectorMood };
    return { macro: m, rateEff: m.rate + pathShift(this.cbExpect), ext: m.ext ?? g.assets?.ext() ?? {}, policy, normal };
  }

  /**
   * Spielstand aus älterer Version (fund.valV < VAL_VERSION): Bewertung einmal umstellen, ohne den inneren Wert zu ändern
   * (fundamentals.migrateValuation). Nach initOutlook, vor dem ersten refreshFv aufrufen. Liefert die Zahl umgestellter Aktien.
   */
  migrateValuation() {
    const m = this.macro, ctx = this.ctx();
    const base = m.rate + (this.cbExpect?.mean ?? 0);
    const oldOut = computeOutlook({ ...this.#outlookInput(), rateEff: base, neutral: 2.5 });
    let n = 0;
    for (const s of this.g.stocks.values()) {
      if (s.kind !== 'stock' || !s.fund) continue;
      if (migrateValuation(s, { rateEff: base + (ctx.risk ?? 0) * 0.5, baseRate: base, outlook: oldOut[s.sector]?.factor ?? 1 }, ctx)) n++;
    }
    return n;
  }

  /**
   * Spielstand aus der Zeit vor dem neuen Kursmodell (fund.kvV < KV_VERSION, Abschnitt 60): Die Fehlbewertung war größer
   * (Streuung 8 %, Halbwertszeit 45 Tage) und hätte sich nach dem Update über Monate planbar abgebaut. Sie wandert in den
   * dauerhaften Teil (fund.nLog): Ziel des Preisprozesses und fairer Kurs bleiben gleich – kein Kurssprung, keine Drift.
   * Liefert die Zahl umgestellter Aktien.
   */
  migratePriceModel() {
    let n = 0;
    for (const s of this.g.stocks.values()) {
      const f = s.fund;
      if (s.kind !== 'stock' || !f || f.kvV >= KV_VERSION) continue;
      if (Number.isFinite(s.mis) && s.mis) f.nLog = Math.round(((f.nLog ?? 0) + s.mis) * 1e6) / 1e6;
      s.mis = 0;
      f.kvV = KV_VERSION;
      n++;
    }
    return n;
  }

  /** Ausblick still setzen (Start, Laden eines Spielstands): kein Kurssprung, der innere Wert enthält ihn sofort */
  initOutlook() {
    this.outlook = computeOutlook(this.#outlookInput());
    for (const [k, o] of Object.entries(this.outlook)) this.outlookF[k] = o.factor;
  }

  /** Ausblick neu bestimmen; Änderungen werden je Branche über revalue eingepreist und als Ursache gebucht */
  updateOutlook(trigger = null) {
    const prev = this.outlook;
    const next = computeOutlook(this.#outlookInput());
    for (const [k, o] of Object.entries(next)) {
      o.prev = prev?.[k]?.total ?? o.total;
      o.day = this.g.day;
      const f0 = this.outlookF[k] ?? 1;
      if (Math.abs(o.factor / f0 - 1) < 2e-4) { o.factor = f0; continue; }
      const why = o.reasons.filter((r) => r.priced)[0]?.label ?? trigger ?? 'Konjunktur';
      this.g.causes?.set(`Branchenausblick ${o.name}: ${o.factor > f0 ? 'besser' : 'schwächer'} (${why})`);
      this.revalue(() => { this.outlookF[k] = o.factor; });
    }
    this.outlook = next;
  }

  /** Öffentliche Sicht: Ausblick je Branche */
  outlookView() {
    if (!this.outlook) return null;
    return Object.values(this.outlook).map((o) => ({ sector: o.sector, name: o.name, normal: o.normal, total: o.total, priced: o.priced, change: o.total - (o.prev ?? o.total), reasons: o.reasons }));
  }

  // ================================================================ Nachrichten
  /**
   * Nachrichten bei geschlossener Börse (Abend, Nacht, Wochenende): Meldungen laufen rund um die Uhr ein, die Rückkehr zum
   * inneren Wert läuft aber nur im Handel. Über ein Wochenende stapelten sich so die Stimmungsschocks von gut zwei Tagen ohne
   * Gegenbewegung (Live-Server: alle Indizes −5 % am Samstag). Deshalb wirkt eine Meldung bei geschlossener Börse nur mit
   * `closedNewsImpact`, und die Summe aller Nachrichtensprünge eines Werts seit Handelsschluss ist auf ±`closedNewsCap` begrenzt
   * (log.). Werte, die rund um die Uhr handeln (Krypto), sind ausgenommen. docs/BALANCING.md, Abschnitt 21.
   * Seit 0.90 (offex.js, Abschnitt 23) bewegt das den Kurs nicht mehr: Ohne Handel bleibt er stehen, die Wirkung zeigt die
   * vorbörsliche Indikation (und die Quote im Abend-/Wochenendhandel). Dämpfung und Deckel begrenzen damit die
   * Eröffnungslücke, die allein aus Meldungen der handelsfreien Zeit entsteht; Meldungen der Vorbörse wirken voll.
   * Seit 0.114.1: Ein Gesamtdeckel (`openGapNewsCap`) gilt für das ganze Fenster vom Handelsschluss bis zur Eröffnung, auch
   * für die Vorbörse und für Lieferketten-Folgen zum Tagesbeginn (Live-Server: alle Indizes −10 % an einem Montag).
   */
  #closedNews(s, impact, { full = false } = {}) {
    const g = this.g, cfg = this.cfg, ph = g.market.phase;
    if (!impact || s.allDay || !GAP_PHASES.has(ph)) return impact;
    // full: Wirkung, die nicht aus einer Meldung der handelsfreien Zeit stammt (Lieferketten zum Tagesbeginn, Meldungen der
    // Vorbörse): ungedämpft, zählt aber zum Gesamtdeckel der Eröffnungslücke (openGapNewsCap)
    const closed = ph === 'closed' && !full;
    if (closed) impact *= cfg.closedNewsImpact ?? 0.5;
    const capC = cfg.closedNewsCap ?? 0.03, capT = cfg.openGapNewsCap ?? 0.06;
    // ein Fenster je Schließzeit: vom letzten Handelsschluss bis zur Eröffnungsauktion (Abend, Nacht, Wochenende, Vorbörse)
    const key = g.market.lastCloseAt || 0;
    if (s.closedNews?.key !== key) s.closedNews = { key, sum: 0, closed: 0 };
    const b = s.closedNews;
    let eff = Math.log(1 + impact);
    if (closed && capC > 0) eff = clamp(b.closed + eff, -capC, capC) - b.closed;
    if (capT > 0) eff = clamp(b.sum + eff, -capT, capT) - b.sum;
    b.sum += eff;
    if (closed) b.closed += eff;
    return Math.exp(eff) - 1;
  }

  /**
   * Nachricht einpreisen. Die Auswertung (Regelwerk oder Sprachmodell) liefert Stimmung, Branchen, Themen und Stärke.
   *  – Stimmung: kleiner Impuls auf alle Aktien, größerer auf die betroffenen Branchen (Branchen-Sonderwirkung beachtet)
   *  – Themen: wirken direkt auf Öl, Gas, Gold, Dollar und Anleihen sowie auf die Branchen, die daran hängen
   *  – Stärke und Neuheit (Folgemeldungen derselben Geschichte wirken schwächer) skalieren alles
   *  – echte Meldungen: Gewicht der Quelle und Wirkungsbudget (game.addNews → newsbudget.js: a.damp je Kanal)
   * opts.record: Objekt, das die Wirkung je Wertpapier aufnimmt (erste Meldung einer Geschichte)
   * opts.cap: Wirkung der ersten Meldung je Wertpapier – eine Folgemeldung bewegt nur diese Werte, höchstens so stark und in
   *   derselben Richtung (opts.reframed: Gegenrichtung erlaubt, höchstens halb so stark)
   */
  newsImpact(n, { record = null, cap = null, reframed = false } = {}) {
    const g = this.g, k = this.cfg.newsImpact;
    const a = n.analysis ?? {};
    const echo = a.followUp ? (a.echo ? echoFactor(a.echo) : 0.3) : 1;
    const weight = n.real && Number.isFinite(n.weight) ? clamp(n.weight, 0.3, 1) : 1;
    const scale = k * (0.5 + 0.5 * (a.strength ?? 0.6)) * echo * weight;
    if (!scale) return [];
    const topics = a.topics ?? {};
    const damp = a.damp ?? null;
    // Börsenstimmung und Branchen nach dem Wirkungsbudget (ohne Budget: unverändert)
    const sent = (n.sentiment ?? 0) * (damp?.mood ?? 1);
    const secV = (sec) => (a.sectorImpact?.[sec] ?? n.sentiment ?? 0) * (damp?.sectors?.[sec] ?? damp?.mood ?? 1);
    const affected = new Set();
    // Deckel einer Folgemeldung (siehe opts.cap)
    const capped = (sym, imp) => {
      if (!cap || !imp) return imp;
      const o = cap[sym] ?? 0;
      if (!o) return 0;
      if (Math.sign(o) === Math.sign(imp)) return Math.sign(imp) * Math.min(Math.abs(imp), Math.abs(o));
      return reframed ? Math.sign(imp) * Math.min(Math.abs(imp), Math.abs(o) * 0.5) : 0;
    };
    const sectorEff = {};    // zusätzliche Branchenwirkung aus Themen (log. Größe)
    const addSec = (sec, v) => { sectorEff[sec] = (sectorEff[sec] ?? 0) + v; };
    // Krypto direkt nur bei echtem Krypto-Bezug in der Überschrift (auch wenn ein Sprachmodell einem Marktbericht „crypto“ zuschreibt)
    const cryptoStory = n.symbol === 'WIBC' || mentionsCrypto(n.title);
    // Gas: ein Sprachmodell, das einer Meldung ohne Gas-/Energiebezug in der Überschrift ein Gas-Thema zuschreibt, wirkt nur halb
    const gasK = a.by === 'llm' && !mentionsGas(n.title) ? 0.5 : 1;
    const t = (x) => (x === 'crypto' && !cryptoStory ? 0 : x === 'gas' ? (topics.gas ?? 0) * gasK : topics[x] ?? 0) * (damp?.topics?.[x] ?? 1);
    // Themen → Branchen (klein, wirkt zusätzlich zur Stimmung)
    if (t('oil')) { addSec('energy', 0.012 * t('oil')); addSec('auto', -0.006 * t('oil')); addSec('industry', -0.004 * t('oil')); addSec('consumer', -0.003 * t('oil')); }
    // teures Gas: Versorger profitieren, energieintensive Industrie und Verbraucher leiden (Firmenunterschiede über den inneren Wert)
    if (t('gas')) { addSec('energy', 0.008 * t('gas')); addSec('industry', -0.005 * t('gas')); addSec('consumer', -0.003 * t('gas')); addSec('auto', -0.002 * t('gas')); }
    if (t('rates')) { addSec('banks', 0.006 * t('rates')); addSec('tech', -0.008 * t('rates')); addSec('consumer', -0.003 * t('rates')); }
    if (t('inflation')) { addSec('consumer', -0.005 * t('inflation')); addSec('tech', -0.003 * t('inflation')); }
    if (t('risk')) { addSec('defense', 0.012 * t('risk')); addSec('energy', 0.004 * t('risk')); }
    if (t('tariffs')) { addSec('industry', -0.008 * t('tariffs')); addSec('auto', -0.008 * t('tariffs')); }
    if (t('usd')) { addSec('industry', 0.003 * t('usd')); addSec('auto', 0.002 * t('usd')); }
    // gestörte Lieferketten: Industrie, Autobauer und Handel leiden, Technik (Bauteile) etwas
    if (t('supply')) { addSec('industry', -0.007 * t('supply')); addSec('auto', -0.008 * t('supply')); addSec('consumer', -0.004 * t('supply')); addSec('tech', -0.003 * t('supply')); }
    // neue Branchen (ab 0.25): Treibstoff für Logistik, Gas als Rohstoff der Chemie, Zinsen für Immobilien und Versorger
    if (t('oil')) { addSec('logistics', -0.008 * t('oil')); addSec('materials', -0.003 * t('oil')); }
    if (t('gas')) { addSec('materials', -0.007 * t('gas')); addSec('utilities', 0.002 * t('gas')); }
    if (t('rates')) { addSec('realestate', -0.012 * t('rates')); addSec('utilities', -0.005 * t('rates')); addSec('telecom', -0.003 * t('rates')); }
    if (t('inflation')) addSec('realestate', 0.002 * t('inflation'));
    if (t('tariffs')) { addSec('logistics', -0.006 * t('tariffs')); addSec('materials', -0.005 * t('tariffs')); }
    if (t('supply')) { addSec('logistics', 0.003 * t('supply')); addSec('materials', -0.003 * t('supply')); }
    if (t('usd')) addSec('materials', 0.002 * t('usd'));

    const newsVolK = clamp(Math.sqrt(this.volMkt()), 0.5, 2);
    for (const s of g.stocks.values()) {
      if (s.kind !== 'stock' || s.delisted) continue;
      const mkt = sent * 0.004;
      // Branchen-, Themen- und Firmenteil: Information über die Gewinne, zum Teil dauerhaft (NEWS_PERM)
      const spec = (n.sectors.includes(s.sector) ? secV(s.sector) * rnd(0.004, 0.012) : 0) + (sectorEff[s.sector] ?? 0);
      // in unruhigen Märkten (Markt-Vola über dem Mittel) reagieren Aktien stärker auf Meldungen, in ruhigen schwächer (Abschnitt 60)
      const raw = (mkt + spec) * scale * newsVolK;
      const impact = capped(s.symbol, this.#closedNews(s, raw));
      if (record && impact) record[s.symbol] = impact;
      if (!impact) continue;
      this.shiftFair(s, 1 + impact);
      if (spec && raw) this.addPermanent(s, (n.symbol === s.symbol ? NEWS_PERM_OWN : NEWS_PERM) * Math.log(1 + clamp(spec * scale * (impact / raw), -0.5, 0.5)));
      // Vola-Aufschlag nur aus dem Teil, der diese Aktie (Branche, Thema, Firma) betrifft: Der Stimmungsanteil (sent × 0,004)
      // trifft jede Meldung alle Aktien – bei 25 Meldungen je Tag hielt allein er hDay dauerhaft bei 4–5 (doppelte Vola, mehr
      // Unterbrechungen; BALANCING.md 63). Die Unruhe des Gesamtmarkts trägt die Markt-Vola (volX).
      const own = raw ? impact * (spec * scale * newsVolK) / raw : 0;
      bumpVol(s, 1 + Math.min(1, own * own * 1500));
      if (Math.abs(impact) > 0.005) affected.add(s.symbol);
      if (Math.abs(impact) > 0.015 && Math.random() < 0.5) startInstitutional(s, impact > 0 ? 'buy' : 'sell', Math.abs(impact) * 40);
    }

    // Themen → weitere Anlageklassen. Rohstoffe, Devisen und Anleihen: Die Meldung verschiebt den inneren Wert (klingt über
    // rund zwei Wochen ab, je Tag und insgesamt begrenzt – assets.newsRoom/addNews, BALANCING.md 58), Krypto nur den Marktpreis;
    // Öl und Gas bei großen Meldungen zusätzlich dauerhaft über das Angebot
    const inst = (sym, v, show = true) => {
      const s = g.stocks.get(sym);
      const imp = s ? capped(sym, this.#closedNews(s, g.assets.newsRoom(s, v * scale))) : 0;
      if (!s || Math.abs(imp) < 0.0005) return;
      g.assets.addNews(s, imp);
      if (record) record[sym] = (record[sym] ?? 0) + imp;
      this.shiftFair(s, 1 + imp);
      bumpVol(s, 1 + Math.min(1.5, imp * imp * 2000));
      if (show) affected.add(sym);
      if (Math.abs(imp) > 0.012 && Math.random() < 0.5) startInstitutional(s, imp > 0 ? 'buy' : 'sell', Math.abs(imp) * 30);
    };
    // Öl und Gas hängen nur schwach aneinander
    inst('OEL', 0.04 * t('oil') + 0.006 * t('gas') + 0.012 * t('risk') + 0.006 * t('growth') + 0.006 * t('supply'));
    inst('GAS', 0.05 * t('gas') + 0.01 * t('oil') + 0.008 * t('risk'));
    inst('GOLD', 0.02 * t('gold') + 0.015 * t('risk') + 0.008 * t('inflation') - 0.006 * t('rates'));
    inst('USD', 0.012 * t('usd') + 0.004 * t('risk') + 0.002 * t('tariffs'));
    // Anleihen: höhere Zinsen/Inflation drücken den Kurs, Krisen treiben Anleger in sichere Staatsanleihen
    inst('WIB10', -0.008 * t('rates') - 0.006 * t('inflation') + 0.004 * t('risk') - 0.002 * t('growth'));
    inst('WIB2', -0.0025 * t('rates') - 0.0015 * t('inflation') + 0.001 * t('risk'));
    // Unternehmensanleihen: Zinsen wie Staatsanleihen gleicher Laufzeit, Krisenangst weitet die Risikoaufschläge (Hochzins stärker)
    for (const b of g.stocks.values()) {
      if (b.kind !== 'bond' || !b.issuer || b.delisted) continue;
      const hy = (g.stocks.get(b.issuer)?.fund?.cr?.n ?? 8) > 9;
      const own = n.symbol === b.issuer ? sent * (hy ? 0.012 : 0.004) : 0;
      inst(b.symbol, (-0.0009 * t('rates') - 0.0006 * t('inflation')) * b.maturity - (hy ? 0.01 : 0.003) * t('risk') + (hy ? 0.003 : 0.001) * sent + own);
    }
    // Krypto: eigenes Thema treibt den Hype (eine echte Bitcoin-Meldung bewegt den fiktiven WiboCoin um wenige Prozent,
    // höchstens ±6 %; die großen Sprünge bleiben den Krypto-Ereignissen vorbehalten), dazu schwach Börsenstimmung und Zinsen
    const wibc = g.stocks.get('WIBC');
    if (wibc && t('crypto')) {
      const h = capped('WIBC', clamp(0.05 * t('crypto') * scale / Math.max(0.001, k), -0.06, 0.06));
      if (h) { g.assets.hype(wibc, h); affected.add('WIBC'); if (record) record.WIBC = (record.WIBC ?? 0) + h; }
    }
    // reine Rohstoffmeldungen (Öl, Gas) sagen nichts über den Krypto-Risikoappetit
    const commodityOnly = Object.keys(topics).length > 0 && Object.keys(topics).every((x) => x === 'oil' || x === 'gas');
    // sonst nur der allgemeine Risikoappetit (wenige Promille): an der Meldung erscheint WIBC nur bei Krypto-Bezug oder
    // deutlichem Zins-/Krisenthema – nicht bei jeder Meldung mit Stimmung (z. B. Wasserstoff, Gas und Konjunktur)
    inst('WIBC', (commodityOnly ? 0 : 0.006 * sent) - 0.01 * t('rates') - 0.004 * t('risk'), cryptoStory || Math.abs(t('rates')) >= 0.5 || Math.abs(t('risk')) >= 0.5);
    if (Math.abs(t('oil')) >= 0.6 && (a.strength ?? 0) >= 0.6 && !a.followUp) this.#shiftSupply(g.stocks.get('OEL'), 0.015 * t('oil') * k);
    if (Math.abs(t('gas')) >= 0.6 && (a.strength ?? 0) >= 0.6 && !a.followUp) this.#shiftSupply(g.stocks.get('GAS'), 0.02 * t('gas') * k);
    // Börse zu: Stimmung und Branchenstimmung bewegen sich nur gedämpft – sie klingen ohne Handel nicht ab (world.js) und liefen
    // über ein Wochenende voller Meldungen sonst bis an den Anschlag (±1)
    const moodK = g.market.phase === 'closed' ? this.cfg.closedNewsImpact ?? 0.5 : 1;

    for (const sec of n.sectors) {
      const v = secV(sec);
      this.macro.sectorMood[sec] = clamp(this.macro.sectorMood[sec] + v * 0.15 * moodK * Math.min(1, scale), -1, 1);
      if (Math.abs(v) >= 0.8 && !a.followUp) this.cascade(sec, v * 0.008 * k * moodK, SECTORS[sec].name);
    }
    for (const [sec, v] of Object.entries(sectorEff)) if (!n.sectors.includes(sec)) this.macro.sectorMood[sec] = clamp(this.macro.sectorMood[sec] + v * 8 * moodK * Math.min(1, scale), -1, 1);
    this.macro.sentiment = nudgeMood(this.macro.sentiment, sent * 0.1 * moodK * Math.min(1, scale));
    // Krisenangst wirkt kurz auf den Risikoappetit der Märkte (klingt über die Stimmung wieder ab)
    if (t('risk') > 0) this.macro.sentiment = nudgeMood(this.macro.sentiment, -0.05 * t('risk') * moodK * Math.min(1, scale));
    if (moodK < 1) this.#clampClosedMood();
    return [...affected];
  }

  /**
   * Börse zu: Stimmung und Branchenstimmung dürfen sich je Schließzeit höchstens um CLOSED_MOOD_MAX gegenüber dem Stand
   * beim Handelsschluss bewegen – ohne Handel klingen sie nicht ab, ein Wochenende voller Krisenmeldungen trieb sie sonst auf ±1
   */
  #clampClosedMood() {
    const m = this.macro, key = this.g.market.lastCloseAt || 0;
    if (m.closedBase?.key !== key) m.closedBase = { key, sentiment: m.sentiment, sectors: { ...m.sectorMood } };
    const b = m.closedBase, lim = (v, v0) => clamp(v, (v0 ?? 0) - CLOSED_MOOD_MAX, (v0 ?? 0) + CLOSED_MOOD_MAX);
    m.sentiment = lim(m.sentiment, b.sentiment);
    for (const k of Object.keys(m.sectorMood)) m.sectorMood[k] = clamp(lim(m.sectorMood[k], b.sectors[k]), -1, 1);
  }

  /**
   * Angebot eines Rohstoffs dauerhaft verschieben (große Öl-/Gasmeldung). Ohne fortlaufenden Handel zählt die Neubewertung
   * zum Deckel der Eröffnungslücke (#closedNews): Das Angebot verschiebt sich nur so weit, wie der Deckel Kursbewegung zulässt.
   */
  #shiftSupply(s, d) {
    if (!s?.asset || !d) return;
    const add = (x) => { s.asset.supply = (s.asset.supply ?? 0) + x; };
    // eigene Ursache: die Neubewertung trifft alle Werte über den Rohstoffpreis (Zerlegung der Eröffnungslücke, opengap.js)
    const revalue = (fn) => (this.g.causes ? this.g.causes.with(`Rohstoffe: Angebot ${{ OEL: 'Rohöl', GAS: 'Erdgas' }[s.symbol] ?? s.name} verschoben`, () => this.revalue(fn)) : this.revalue(fn));
    if (s.allDay || !GAP_PHASES.has(this.g.market.phase)) { revalue(() => add(d)); return; }
    const v0 = this.valueOf(s, this.ctx());
    add(d);
    const v1 = this.valueOf(s, this.ctx());
    add(-d);
    if (!(v0 > 0 && v1 > 0) || v1 === v0) return;
    const want = Math.log(v1 / v0), got = Math.log(1 + this.#closedNews(s, v1 / v0 - 1));
    const f = clamp(got / want, 0, 1);
    if (f > 0) revalue(() => add(d * f));
  }

  /** Öffentliche Makrosicht: veröffentlichte Daten, nicht die „wahren“ Werte */
  publicMacro() {
    const m = this.macro;
    const pub = m.published ?? m;
    return {
      rate: m.rate, inflation: pub.inflation, gdp: pub.gdp, unemployment: pub.unemployment,
      consensus: pub.consensus ?? null, surprise: pub.surprise ?? null, releasedAt: pub.ts ?? null,
      sentiment: m.sentiment, sectorMood: m.sectorMood, outlook: this.outlookView(),
      cb: this.cbExpect ? { probs: this.cbExpect.probs, mean: this.cbExpect.mean, day: this.cbExpect.forDay, hint: this.cbExpect.hint } : null,
      cbAt: this.cbAt || null, lastDecision: this.lastDecision,
      history: m.history.slice(-30),
      targets: { inflation: INFL_TARGET, gdp: TREND_GDP },
      indicators: m.indicators ? { pmi: m.indicators.pmi, climate: m.indicators.climate, consensus: m.indicators.consensus, surprise: m.indicators.surprise, ts: m.indicators.ts, history: m.indicators.history.slice(-30) } : null,
      curve: this.g.assets?.curveView() ?? null,   // 2/10 J. aus den Marktkursen der Staatsanleihen (assets.js)
      gas: this.g.assets?.gasInfo(30) ?? null,
    };
  }

  init(s, idx) {
    const f = initFundamentals(s, idx, this.g.day);
    initBalance(s, f);
    return f;
  }
}
