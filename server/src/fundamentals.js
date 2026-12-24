// Unternehmenszahlen & Bewertung: Quartalsberichte, Konsens, Dividenden, Analysten, Politikeffekte.
// Bewertung: Fundamentalwert = erwarteter Jahresgewinn × KGV (Wachstum, Zinsniveau über „Duration“)
//            × dauerhafte Politikeffekte × eingepreiste Erwartungen + aufgelaufene Dividende.
import { SECTORS, NEUTRAL_RATE, NEUTRAL_DISC, TREND_GDP, INFL_TARGET, equityDiscount } from './world.js';
import { equityPenalty } from './ratings.js';
import { gauss, clamp, r2, rnd, normCdf } from './util.js';
import { deriveRevenue, REV_VERSION, MARGIN_BY_SYMBOL } from './margins.js';

const FIRMS = ['Bergmann & Co.', 'Nordbank Research', 'Gipfelkapital', 'Hanse Securities', 'Talgrund Equity', 'Kesselstein Invest', 'Moorland Analytics', 'Uferstedt Capital'];
// langfristiges nominales Gewinnwachstum, auf das alle Firmen zulaufen. NPC-Firmen mit Strategie (npcstrat.js) laufen auf
// ihr eigenes Ziel f.gT zu (Strategie und Lebenszyklus, über alle Firmen auf diesen Wert zentriert).
export const G_STAR = 0.03;
const ERP = 0.06;       // Aktienrisikoprämie
// Konjunkturabhängiger Teil der Gewinne (Margen im Auf- und Abschwung) kehrt zum Normalniveau zurück: Anteil je Quartal.
// Ohne diese Rückkehr summierten sich Rezessions- und Kostendellen über viele Spieljahre dauerhaft auf (siehe docs/BALANCING.md).
const CYC_REVERT = 0.15;
// Gewinnwarnung: nur wenn das (schon feststehende) Quartal deutlich unter der Erwartung liegt; Chance je Tag der letzten drei Tage
const WARN_BELOW = -0.04, WARN_P = 0.5;
// Firmeneigene, dauerhafte Gewinnentwicklung zwischen den Zahlen (Marktanteile, Produkte, Kosten): die Analysten passen
// ihre Schätzungen täglich an – Zufallspfad ohne mittlere Drift, Streuung je Spieljahr. Ohne diesen Teil liefen alle Firmen
// über Jahre fast gleich (nach drei Spieljahren hatte kaum eine Aktie ihren Kurs verdoppelt oder halbiert); Splits,
// Herabstufungswellen einzelner Firmen und Insolvenzen kamen praktisch nicht vor (docs/BALANCING.md, Abschnitt 15).
// Standardwert; der Server nimmt cfg.fundIdioSd (in Tests 0, damit Zufallsabläufe vorhersagbar bleiben).
export const IDIO_SD = 0.15;
// Gewinnserie: ab STREAK_MIN Quartalen in Folge (Gewinn über Vorjahresquartal oder über dem Konsens) zahlt der Markt ein
// KGV-Aufgeld von STREAK_STEP je weiterem Quartal, höchstens STREAK_CAP. Reißt eine Serie, fällt das Aufgeld weg und es kommt
// ein Enttäuschungsabschlag dazu (je länger die Serie, desto größer), der über etwa anderthalb Quartale abklingt.
export const STREAK_MIN = 3;
const STREAK_STEP = 0.008, STREAK_CAP = 0.05, HIT_BASE = 0.01, HIT_STEP = 0.004, HIT_CAP = 0.05, HIT_MAX = 0.07;
const TAX = 0.25;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
/** Untergrenze der Gewinnerwartung je Aktie in €: Spielerfirmen 1 Cent (wie überall in firm*.js), sonst 0,1 Cent */
export const epsMin = (s) => (s?.firm ? 0.01 : 0.001);
// Gewicht des Buchwerts als Anker (log.): Banken werden stärker nach Buchwert bewertet
const BOOK_W = 0.12, BOOK_W_BANK = 0.25;

export function payoutOf(s) { return s.payout ?? SECTORS[s.sector].payout; }

// Ausschüttungspolitik nach Bonität: Firmen im Hochzinsbereich kürzen die Dividende und tilgen mit dem einbehaltenen
// Gewinn Schulden (credit.onEarnings); ab CCC+ (akute Not) keine Dividende. Index = Note (0 = AAA … 20 = C).
const PAYOUT_BY_NOTCH = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.85, 0.75, 0.65, 0.5, 0.4, 0.3, 0, 0, 0, 0, 0];
export function creditPayoutK(n) { return Number.isFinite(n) ? PAYOUT_BY_NOTCH[Math.max(0, Math.min(20, Math.round(n)))] ?? 0 : 1; }
/** tatsächliche Ausschüttungsquote: Branchenüblich × Kürzung nach Bonität */
export function payoutNow(s) {
  const p = payoutOf(s) * creditPayoutK(s.fund?.cr?.n);
  const k = s.strat?.payK;   // Strategie der NPC-Firma (npcstrat.js): mehr oder weniger Ausschüttung
  return Number.isFinite(k) && k !== 1 && !s.firm ? Math.min(0.95, p * k) : p;
}

/** Exponent der Zinsempfindlichkeit („Duration“) im KGV: ≈ −11 % je Prozentpunkt Diskontsatz bei mittlerem Wachstum */
export const DURATION_EXP = 0.6;
/**
 * Diskontsatz der Aktien (in %) aus dem Bewertungskontext: economy.ctx liefert discRate (0,3 × kurzer Zins mit eingepreistem
 * Zinspfad + 0,7 × 10-jährige Rendite + halber Länderrisikoaufschlag). Ohne discRate (Tests, Werkzeuge) gilt rateEff als
 * kurzer Zins bei neutraler Inflationserwartung.
 */
export function discOf(ctx) {
  if (Number.isFinite(ctx?.discRate)) return ctx.discRate;
  return equityDiscount(Number.isFinite(ctx?.rateEff) ? ctx.rateEff : NEUTRAL_RATE);
}

/**
 * KGV aus Sektor-Basis, Wachstum und Diskontsatz (Wachstumswerte reagieren stärker auf Zinsen). disc: Diskontsatz in %
 * (discOf); beim neutralen Diskontsatz NEUTRAL_DISC gilt das Sektor-KGV × Wachstumsprämie.
 * Ein dauerhafter Leitzinsschritt von 25 Bp. verschiebt den Diskontsatz um ≈ 14 Bp. (0,3 + 0,7 × 37 % über die Zinskurve)
 * → ≈ −1,5 % Wert; die 10-jährige Anleihe verliert dabei ≈ 0,8 % (docs/BALANCING.md, Abschnitt 59).
 */
export function valuationPe(s, disc) {
  const g = s.fund?.g ?? s.growth;
  const gl = clamp(0.3 * g + 0.021, 0, 0.045);
  const r0 = NEUTRAL_DISC / 100, r = Math.max(0, disc) / 100;
  const duration = ((r0 + ERP - gl) / (r + ERP - gl)) ** DURATION_EXP;
  return SECTORS[s.sector].pe * growthPrem(g) * duration;
}

/** Aufgelaufene, noch nicht ausgeschüttete Dividende (fällt am Ex-Tag aus dem Wert heraus) */
export function accruedDividend(s, day, quarterDays) {
  const f = s.fund;
  const next = Math.max(0, f.consensus) * payoutNow(s);
  return next * clamp((day - (f.divAccStart ?? day)) / quarterDays, 0, 1);
}

/**
 * Fundamentalwert. ctx: { rateEff, expect: {sector: Faktor}, day, quarterDays }
 * Wird NICHT an Spieler ausgeliefert – sichtbar sind nur Analystenziele (gestreut).
 */
export function fundamentalValue(s, ctx) {
  const f = s.fund;
  const core = coreValue(s, ctx) * (ctx.growthAccrual ? growthAccrual(f, ctx.day, ctx.quarterDays) : 1);
  // Spielerfirmen (firm.js): Glaubwürdigkeitsabschlag nach verfehlten optimistischen Prognosen (f.credLog, log.),
  // Risikoabschlag für offene Preisrisiken und schwankende Gewinne (f.riskLog, firmrisk.js); NPC-Firmen: vorübergehende
  // Reaktion auf eine geänderte Jahresprognose (f.gdLog, npcguide.js, klingt ab); Abschlag einer offenen Leerverkäufer-Studie
  // (f.srLog, npcshort.js: bis zur Auflösung eingepreist); Ausfallchance während der Verhandlung mit den Gläubigern (f.dsLog, npcdistress.js); NPC-Firmen kurz vor den Zahlen: ausgebliebene oder erfolgte
  // Gewinnwarnung (f.wLog, preEarningsLog, nur mit growthAccrual)
  // Ausgezahlte Sonderdividenden (f.payLog, agm.js): das Geld hat die Firma verlassen, der Wert sinkt dauerhaft um den Betrag
  // Dauerhafter Anteil von Ereignissen (f.evLog: Wahl, Konjunkturdaten, Konsumklima, Branchen- und Firmenmeldungen, klingt
  // über ein Spieljahr ab) und Umstellung der Bewertung älterer Spielstände (f.valLog, migrateValuation)
  // Kursverlauf (economy.js, Abschnitt 60): dauerhafter Teil des Kursrauschens (f.nLog) und die im Handel eingelaufenen
  // Schätzungsänderungen des Tages (f.rwLog, zur Vorbörse in den Konsens übernommen)
  const v = core * bookAnchor(s, core) * Math.exp(streakLog(f) - creditLog(f) - (f.credLog ?? 0) - (f.riskLog ?? 0) + (f.gdLog ?? 0) + (f.srLog ?? 0) + (f.dsLog ?? 0)
    + (f.payLog ?? 0) + (f.evLog ?? 0) + (f.valLog ?? 0) + (f.nLog ?? 0) + (f.rwLog ?? 0) + (ctx.growthAccrual ? f.wLog ?? 0 : 0));
  // Spielerfirmen mit Hauptbuch (firmacc.js, Stufe 2): Wertbrücke über die Nettofinanzposition – nur wertrelevante
  // Zahlungen seit der Umstellung (z. B. Kupon über dem Kreditzins) ändern den Wert 1 : 1 (docs/FIRMA-BUCHHALTUNG.md 4)
  const brg = s.firm && f.bs?.accV && f.bs.nfpBr ? f.bs.nfpBr / Math.max(1, s.shares) : 0;
  return Math.max(0.5, brg ? v + brg : v) + accruedDividend(s, ctx.day, ctx.quarterDays);
}

/** Version des Kursmodells in fund.kvV (economy.migratePriceModel, docs/BALANCING.md Abschnitt 60) */
export const KV_VERSION = 1;

/** Halbwertszeit des dauerhaften Ereignisanteils f.evLog (Handelstage): ein Spieljahr – innerhalb einer Saison praktisch fest */
export const EV_HALF_LIFE_DAYS = 252;

/**
 * Version der Bewertungsformel in fund.valV. Spielstände mit älterer Formel (Leitzins als Diskontsatz, neutraler Zins 2,5 %,
 * lineare Wachstumsprämie) bekommen beim Laden einmal f.valLog, sodass der innere Wert im Moment der Umstellung gleich bleibt
 * (kein Kurssprung, keine planbare Drift zum neuen Wert). Danach gelten Zins- und Wachstumswirkung nach der neuen Formel.
 */
export const VAL_VERSION = 2;
/** KGV nach der Formel vor Version 2 (nur für die Umstellung) */
export function legacyValuationPe(s, rateEff) {
  const g = s.fund?.g ?? s.growth;
  const gl = clamp(0.3 * g + 0.021, 0, 0.045);
  const r = Math.max(0, rateEff) / 100;
  return SECTORS[s.sector].pe * clamp(1 + (g - 0.05) * 2, 0.6, 1.8) * ((0.025 + ERP - gl) / (r + ERP - gl)) ** 0.35;
}
/**
 * Bewertung eines Spielstands aus älterer Version umstellen. old: { rateEff (Leitzins + nächste Sitzung + ½ Risiko), baseRate,
 * outlook (Faktor der Branche nach alter Formel) }, ctx: neuer Bewertungskontext. Liefert true, wenn umgestellt wurde.
 */
export function migrateValuation(s, old, ctx) {
  const f = s.fund;
  if (!f || f.valV >= VAL_VERSION) return false;
  const sec = SECTORS[s.sector];
  const k = (sec?.rateEps ?? 0) + levRateEps(s);
  const fo = Math.max(0.05, 1 + k * ((old.baseRate ?? old.rateEff) - 2.5)) * legacyValuationPe(s, old.rateEff) * (old.outlook ?? 1);
  const fn = Math.max(0.05, 1 + k * ((ctx.baseRate ?? ctx.rateEff) - NEUTRAL_RATE)) * valuationPe(s, discOf(ctx)) * (ctx.outlook?.[s.sector] ?? 1);
  if (fo > 0 && fn > 0) f.valLog = Math.round(((f.valLog ?? 0) + Math.log(fo / fn)) * 1e6) / 1e6;
  f.valV = VAL_VERSION;
  return true;
}

/**
 * Erwartete Wertänderung zum nächsten Quartalsbericht läuft zwischen den Zahlen in den Wert ein: Der Konsens gilt für das
 * nächste Quartal und rückt nach den Zahlen um das erwartete Wachstum (g/4) vor, gleichzeitig sinkt das Wachstum ein Stück
 * Richtung G_STAR und mit ihm das KGV. Ohne diesen Faktor sprang der Wert an jedem Zahlentag um die Summe aus beidem – eine
 * planbare Kurslücke (bei Wachstumswerten bis 5 %). Mit ihm wächst der Wert täglich ein Stück, am Zahlentag wirkt nur noch
 * die Überraschung (docs/BALANCING.md, Abschnitt 18). Einstellung `growthAccrual`.
 */
export function growthAccrual(f, day, quarterDays) {
  if (!Number.isFinite(f?.nextEarningsDay) || !Number.isFinite(day) || !(quarterDays > 0)) return 1;
  const left = clamp((f.nextEarningsDay - day) / quarterDays, 0, 1);
  const beat = Number.isFinite(f.beat) ? f.beat : 0;
  return left > 0 ? Math.exp(-(reportStep(f.g ?? 0, f.gT) + beat) * left) : 1;
}

/**
 * Erwartete log. Änderung des Konsens am nächsten Zahlentag über das Wachstum (reportStep) hinaus – nur aus öffentlich
 * bekannten Größen (Konjunktur, Inflation, Stimmung, Konjunkturteil f.cyc), ohne verborgene Schieflage (f.tilt).
 * Firmen übertreffen die Erwartung im Mittel (+0,5 % plus Konjunkturteil), der Ausblick greift das zu 30 % auf, die
 * Analysten rechnen mit der Rückkehr des Konjunkturteils (CYC_REVERT). Ohne diesen Anteil sprang der innere Wert am Zahlentag
 * im Mittel um +2 % und lag in den Tagen davor und danach gegen den Markt zurück, der in derselben Berichtswoche die
 * Sprünge der übrigen Firmen bekam (docs/BALANCING.md, Abschnitt 54). Läuft wie das Wachstum über growthAccrual ein
 * (f.beat, täglich in dailyFundamentals gesetzt; Spielerfirmen ausgenommen, ihr Konsens folgt der Prognose des Vorstands).
 */
export function expectedBeat(s, macro) {
  const f = s.fund;
  const sec = SECTORS[s.sector];
  if (!f || !sec || !macro) return 0;
  const drift = f.pre && Number.isFinite(f.pre.drift) ? f.pre.drift : quarterDrift(s, macro);
  const su = drift + 0.005;
  const infl = (macro.inflation ?? INFL_TARGET) - INFL_TARGET;
  const outlook = sec.gdpSens * ((macro.gdp ?? TREND_GDP) - TREND_GDP) * 0.005 + (sec.pricing - sec.cost) * infl * 0.003;
  const cyc = (f.cyc ?? 0) + 1.3 * drift + outlook;
  return clamp(1.3 * su + outlook - CYC_REVERT * cyc, -0.1, 0.1);
}

/** erwartete log. Wertänderung an einem Zahlentag ohne Überraschung: Gewinn rückt um g/4 vor, Wachstum und KGV sinken */
export function reportStep(g, gT = G_STAR) {
  const g1 = g - 0.1 * (g - (Number.isFinite(gT) ? gT : G_STAR));
  return clamp(Math.log(1 + g / 4) + Math.log(growthPrem(g1) / growthPrem(g)), -0.05, 0.1);
}

/**
 * Wachstumsprämie im KGV, konsistent zum Auslaufen des Wachstums (je Quartal 10 % der Lücke zu G_STAR): ln P(g) ist die
 * Summe aller künftigen Quartalsschritte ln(1 + g_n/4) − ln(1 + G_STAR/4) bis zum Gleichgewicht, in zweiter Ordnung
 * ln P = 2,48·d − 0,164·d² mit d = g − G_STAR (normiert auf P(5 %) = 1). Dann rückt der Wert ohne Überraschung bei allen
 * Wachstumsraten gleich schnell vor (≈ G_STAR je Jahr, reportStep): Das KGV sinkt genau so schnell, wie der Gewinn
 * schneller wächst. Vorher 1 + 2·(g − 5 %): Wachstumswerte hatten eine planbare Überrendite (40 % Wachstum ≈ +19 % je Jahr
 * gegenüber +3 % bei 3 % Wachstum; docs/BALANCING.md, Abschnitt 59).
 */
const premLog = (g) => { const d = g - G_STAR; return 2.48125 * d - 0.16447 * d * d; };
const PREM_LOG_REF = premLog(0.05);
export function growthPrem(g) { return clamp(Math.exp(premLog(Number.isFinite(g) ? g : 0.05) - PREM_LOG_REF), 0.5, 2.6); }

/**
 * Ertragswert ohne Buchwert-Anker, Gewinnserie und Bonitätsabschlag: erwarteter Jahresgewinn × KGV × Politik × Erwartungen ×
 * Rohstoffe/Dollar × Branchenausblick.
 */
export function coreValue(s, ctx) {
  const f = s.fund;
  const sec = SECTORS[s.sector];
  // Zinsmarge hängt am Leitzins (inkl. erwarteter Änderung), nicht am Risikoaufschlag der Staatsanleihen:
  // der Aufschlag erhöht nur den Diskontsatz (valuationPe) und belastet Halter von Staatsanleihen (sov).
  // Hoch verschuldete Firmen zahlen bei steigenden Zinsen mehr Zinsen (levRateEps): stärkerer Zinseffekt.
  const dr = (ctx.baseRate ?? ctx.rateEff) - NEUTRAL_RATE;
  const fwdEps = f.consensus * 4 * (1 + (sec.rateEps + levRateEps(s)) * dr);
  const policy = Math.exp((f.policy ?? []).reduce((a, p) => a + p.log, 0));
  const expect = ctx.expect?.[s.sector] ?? 1;
  // Öl, Gas und Dollar wirken auf die Gewinne (Kosten bzw. Exporterlöse), der Länderrisikoaufschlag auf Banken (Anleihebestände, Refinanzierung)
  const ext = Math.exp((sec.oil ?? 0) * (ctx.oil ?? 0) + (s.gasSens ?? sec.gas ?? 0) * (ctx.gas ?? 0) + (sec.fx ?? 0) * (ctx.usd ?? 0) + (sec.sov ?? 0) * Math.max(0, ctx.risk ?? 0)
    + (s.wheatSens ?? sec.wheat ?? 0) * (ctx.wheat ?? 0));   // Weizen: Lebensmittel-/Getreidekosten (wheat.js, begrenzt)
  const outlook = ctx.outlook?.[s.sector] ?? 1;
  // Energielage aus echten Strom- und Gasdaten (energy.js): log. Aufschlag je Wert, begrenzt und langsam eingepreist
  const energy = Math.exp(ctx.energy?.[s.symbol] ?? 0);
  return Math.max(0.5, fwdEps * valuationPe(s, discOf(ctx)) * policy * expect * ext * outlook * energy);
}

/**
 * Zusätzliche Gewinnwirkung je Prozentpunkt Zins durch Schulden: Ein Teil der Finanzschulden wird in absehbarer Zeit zu neuen
 * Zinsen refinanziert (Hälfte), nach Steuern, relativ zum Jahresgewinn. Netto-Kasse (Software) → kein Effekt.
 */
export function levRateEps(s) {
  const b = s.fund?.bs;
  const nd = b?.br ? effNd(b) : b?.nd;   // Spielerfirmen mit Hauptbuch: Nettoschulden mit Überleitung (firmacc.js)
  if (!b || b.bank || !(nd > 0)) return 0;
  const ni = Math.max(1e-9, s.fund.consensus * 4 * s.shares);
  return clamp((-0.5 * (1 - TAX) * nd * 0.01) / ni, -0.08, 0);
}

/**
 * Nettoschulden, Schulden und Kasse für Bewertung und Note. Spielerfirmen mit Hauptbuch (firmacc.js, Stufe 2) tragen in
 * b.br die Überleitung aus der Umstellung (alte minus Hauptbuch-Werte zum Umschaltzeitpunkt), damit Wert und Note beim
 * Umschalten nicht springen; ohne b.br (Computerfirmen) sind es die Bilanzwerte selbst.
 */
export function effNd(b) { return b.br ? b.nd + (b.br.debt ?? 0) - (b.br.cash ?? 0) : b.nd; }
export function effDebt(b) { return b.br ? b.debt + (b.br.debt ?? 0) : b.debt; }
export function effCash(b) { return b.br ? (b.cash ?? 0) + (b.br.cash ?? 0) : b.cash; }

/** Buchwert je Aktie (Eigenkapital / Aktien) */
export function bookPerShare(s) { const b = s.fund?.bs; return b && s.shares > 0 ? b.eq / s.shares : 0; }

/**
 * Buchwert als Anker: Der Wert wird mit begrenztem Gewicht zum „üblichen“ Kurs-Buchwert-Verhältnis des Unternehmens gezogen.
 * Das übliche KBV (pbRef) passt sich zu jedem Quartal langsam dem Ertragswert an – profitable, wachsende Firmen notieren
 * dauerhaft hoch über Buchwert; bricht der Gewinn ein, stützt das Eigenkapital eine Zeit lang.
 */
export function bookAnchor(s, core) {
  const b = s.fund?.bs;
  const bv = bookPerShare(s);
  if (!b?.pbRef || !(bv > 0) || !(core > 0)) return 1;
  const w = b.bank ? BOOK_W_BANK : BOOK_W;
  return Math.exp(w * clamp(Math.log((bv * b.pbRef) / core), -0.5, 0.5));
}

/** Übliches KBV nachführen (zu den Quartalszahlen) – beim ersten Mal ohne Sprung genau auf den Ertragswert */
export function updatePbRef(s, core) {
  const b = s.fund?.bs, bv = bookPerShare(s);
  if (!b || !(bv > 0) || !(core > 0)) return;
  const now = core / bv;
  b.pbRef = b.pbRef > 0 ? b.pbRef ** 0.8 * now ** 0.2 : now;
}

/** Bonitätsabschlag (log.) relativ zur Note, die beim Start schon im Kurs steckte */
export function creditLog(f) {
  const c = f?.cr;
  if (!c || c.n >= 21) return c ? equityPenalty(20) - equityPenalty(c.ref ?? 20) : 0;
  return equityPenalty(c.n) - equityPenalty(c.ref ?? c.n);
}

/** Gewinnserie: Länge der laufenden Serie (die längere der beiden) */
export function streakLen(f) { const st = f?.streak; return st ? Math.max(st.yoy ?? 0, st.beat ?? 0) : 0; }
/** KGV-Aufgeld der laufenden Serie (log.) */
export function streakPremium(f) { const n = streakLen(f); return n >= STREAK_MIN ? Math.min(STREAK_CAP, STREAK_STEP * (n - STREAK_MIN + 1)) : 0; }
/** Aufgeld minus Enttäuschungsabschlag (log.) */
export function streakLog(f) { return streakPremium(f) - (f?.streak?.hit ?? 0); }
/** Abschlag beim Reißen einer Serie der Länge n (log.) */
export function streakHit(n) { return n >= STREAK_MIN ? Math.min(HIT_CAP, HIT_BASE + HIT_STEP * n) : 0; }
/** Text für Anzeige und Kalender, z. B. „7 Quartale in Folge über Vorjahr“ (Serie zählt Gewinn je Aktie ggü. dem Vorjahresquartal, nicht ggü. dem Vorquartal – daher nicht „gesteigert“, das las sich wie eine Folge steigender Balken) */
export function streakText(f) {
  const st = f?.streak;
  if (!st) return '';
  if ((st.yoy ?? 0) >= 2 && st.yoy >= (st.beat ?? 0)) return `${st.yoy} Quartale in Folge über Vorjahr`;
  if ((st.beat ?? 0) >= 2) return `${st.beat} Quartale in Folge über den Erwartungen`;
  return '';
}

/** Serien nach einem Quartalsbericht fortschreiben; liefert die gerissene Serie (oder null) */
function updateStreak(f, q) {
  const st = (f.streak ??= { yoy: 0, beat: 0, hit: 0 });
  const yAgo = f.quarters.length >= 5 ? f.quarters.at(-5) : null;
  const grew = !!yAgo && q.eps > 0 && q.eps > yAgo.eps;
  // Spielerfirmen: eine bewusst vorsichtige Prognose (q.under = Abweichung von der wahren Erwartung) erzeugt keine Serie
  const beat = Math.min(q.surprise, q.under ?? q.surprise) > 0.002;
  let broke = null;
  if (grew) st.yoy++;
  else { if (st.yoy >= STREAK_MIN) broke = { kind: 'yoy', n: st.yoy, hit: streakHit(st.yoy) }; st.yoy = 0; }
  if (beat) st.beat++;
  else {
    if (st.beat >= STREAK_MIN && (!broke || streakHit(st.beat) > broke.hit)) broke = { kind: 'beat', n: st.beat, hit: streakHit(st.beat) };
    st.beat = 0;
  }
  if (broke) { st.hit = Math.min(HIT_MAX, (st.hit ?? 0) + broke.hit); st.last = { ...broke, day: q.day }; }
  return broke;
}

/** Startwerte: vier Quartale Historie passend zum Startkurs. */
export function initFundamentals(s, idx, day) {
  const annualEps = s.price / (SECTORS[s.sector].pe * growthPrem(s.growth));
  const q = annualEps / 4;
  const quarters = [];
  const lastDividend = r2(q * payoutOf(s));
  for (let i = 4; i >= 1; i--) {
    const eps = (q / (1 + s.growth) ** (i / 4)) * (1 + gauss() * 0.03);
    const est = eps * (1 - gauss() * 0.03);
    const label = `Q-${i}`;
    // Umsatz aus Erwartung und branchentypischer Marge (margins.js, ohne Zufall); Dividende je Aktie wie ausgeschüttet –
    // das letzte Vorlaufquartal trägt genau die zuletzt gezahlte Dividende
    quarters.push({ label, eps: r4(eps), est: r4(est), surprise: eps / est - 1, revenue: deriveRevenue(s, est, eps, label), dps: i === 1 ? lastDividend : r2(Math.max(0, eps) * payoutOf(s)), day: 0 });
  }
  return {
    quarters, g: s.growth, revV: REV_VERSION, ...(MARGIN_BY_SYMBOL[s.symbol] ? { revM: MARGIN_BY_SYMBOL[s.symbol] } : {}), valV: VAL_VERSION, kvV: KV_VERSION,
    consensus: r4(q * (1 + s.growth / 4)),
    nextEarningsDay: day + 2 + (idx % 5),          // Berichtssaison: Firmen gestaffelt über eine Woche
    exDivDay: null, pendingDividend: 0, lastDividend, divAccStart: day,
    cyc: 0,                                          // konjunkturbedingte Abweichung des Gewinns vom Normalniveau (log)
    pre: null,                                       // kurz vor den Zahlen feststehendes Quartalsergebnis (für Gewinnwarnungen)
    policy: [],                                      // [{log, startDay, days, bill}] dauerhafte Politikeffekte
    analysts: null, warningIssued: false,
  };
}

/** Ergebnis des laufenden Quartals relativ zur Erwartung: Zufall + Konjunkturteil (drift) */
function drawQuarter(s, macro) {
  const drift = quarterDrift(s, macro);
  // verborgene Schieflage (npcshort.js: zutreffende Leerverkäufer-Studie): die nächsten Quartale enttäuschen um tilt.v
  const tilt = Number.isFinite(s.fund?.tilt?.v) ? s.fund.tilt.v : 0;
  // Schwankungsbudget der Lieferkette (firmsc.js, docs/LIEFERKETTE.md 2.7): Spielerfirmen mit aktivem Einkauf – die
  // Abweichungen der Lieferkette ersetzen diesen Anteil der Streuung. Nur die Höhe des Zugs ändert sich, nicht die Zahl.
  const sv = s.fund?.scVar;
  const k = Number.isFinite(sv) && sv > 0 ? Math.sqrt(1 - Math.min(0.6, sv)) : 1;
  return { surprise: clamp(gauss() * 0.04 * k + drift + 0.005 + tilt, -0.4, 0.4), drift, cutF: 1 };
}

/**
 * Lage kurz vor den Zahlen (log.), solange das Quartal im Unternehmen feststeht (f.pre): Der Markt weiß, dass ein deutlich
 * verfehltes Quartal oft vorab gewarnt wird. Bleibt die Warnung aus, ist das gute Nachricht (Erwartung der Überraschung unter
 * der Bedingung „keine Warnung nach k Prüftagen“); nach einer Warnung ist das Quartal grob bekannt (die Senkung nimmt im Mittel
 * 1/1,19 der Abweichung vorweg). Ohne diesen Teil fiel der Kurs in den Tagen vor den Zahlen gegen den Markt (nur schlechte
 * Nachrichten kamen vorab) und holte das am Zahlentag im Mittel wieder auf – planbar für „vor den Zahlen kaufen, wenn keine
 * Warnung kam“ (docs/BALANCING.md, Abschnitt 54). Am Zahlentag fällt der Teil weg, es wirkt nur noch die echte Überraschung.
 */
export function preEarningsLog(s) {
  const f = s.fund, pre = f?.pre;
  if (!pre || s.firm) return 0;
  const mu = (Number.isFinite(pre.drift) ? pre.drift : 0) + 0.005, sd = 0.04;
  if (f.warningIssued) {
    const c = clamp(1 - (pre.cutF ?? 1), 0, 0.3);
    const su = Math.min(WARN_BELOW, -1.19 * c);
    return clamp(Math.log((1 + su) / (1 - c)) + 0.3 * su - 1.3 * mu, -0.1, 0.1);
  }
  const z = (WARN_BELOW - mu) / sd, P = normCdf(z);
  const q = P * (1 - (1 - WARN_P) ** (pre.k ?? 0));
  if (!(P > 1e-9) || !(q > 0)) return 0;
  const low = mu - (sd * Math.exp((-z * z) / 2)) / Math.sqrt(2 * Math.PI) / P;   // Erwartung, wenn deutlich verfehlt
  const m = (mu - q * low) / (1 - q);
  return clamp(1.3 * (m - mu), -0.1, 0.1);
}

/** Konjunkturteil der Abweichung eines Quartals von der Erwartung (öffentliche Lage: Wachstum, Inflation, Stimmung, Rezession) */
function quarterDrift(s, macro) {
  const sec = SECTORS[s.sector];
  const infl = macro.inflation - INFL_TARGET;
  // s.sens: eigene Empfindlichkeiten einer Spielerfirma (firm.js: Preisstrategie, Nachbarbranche) statt der Branchenwerte
  const sn = s.sens;
  return (sn?.gdp ?? sec.gdpSens) * (macro.gdp - TREND_GDP) * 0.02 + (sn?.pc ?? (sec.pricing - sec.cost)) * infl * 0.01
    + (macro.sectorMood?.[s.sector] ?? 0) * 0.04 + (macro.regime === 'recession' ? recessionHit(s) : 0);
}

/** Rezessionsabschlag auf das Quartal (log.) je Konjunkturbeta der Branche bzw. der Spielerfirma */
export const RECESSION_PER_BETA = 0.045;
/**
 * Gewinnwirkung einer Rezession je Quartal (log., negativ): Konjunkturbeta × (0,85 + 0,15 × Verschuldungsfaktor). Zykliker
 * (Auto, Chemie, Industrie, Technik) verlieren ≈ 6–7 % je Quartal, Defensive (Versorger, Pharma, Gesundheit, Verteidigung,
 * Telekom) ≈ 1–2 %. Vorher −6 % × Verschuldungsfaktor für alle Branchen – hoch verschuldete Versorger und Immobilien traf die
 * Rezession stärker als Technologie (docs/BALANCING.md, Abschnitt 59). s.sens.rec: Abschwächung einer Spielerfirma (firm.js).
 */
export function recessionHit(s) {
  const sec = SECTORS[s.sector];
  const beta = s.sens?.gdp ?? sec?.gdpSens ?? 1;
  return -RECESSION_PER_BETA * Math.max(0, beta) * (0.85 + 0.15 * recessionLev(s)) * (s.sens?.rec ?? 1);
}

/** Hoch verschuldete Firmen trifft eine Rezession härter (Mittel über alle Firmen ≈ 1) */
export function recessionLev(s) {
  const b = s.fund?.bs;
  if (!b || b.bank) return 1;
  const e = (b.ebitdaQ ?? []).reduce((a, x) => a + x, 0);
  const L = e > 0 ? (b.br ? effNd(b) : b.nd) / e : 6;
  return clamp(0.7 + 0.2 * L, 0.6, 1.6);
}

/**
 * Bezeichnung des nächsten Quartals aus dem letzten („Q4/2“ → „Q1/3“; Vorlaufquartale „Q-1“ → „Q1/1“).
 * Früher aus der Länge der (auf 12 begrenzten) Liste abgeleitet – dadurch wiederholte sich ab dem 12. Quartal „Q1/4“.
 */
export function nextQuarterLabel(quarters) {
  const m = /^Q([1-4])\/(\d+)$/.exec(quarters?.at(-1)?.label ?? '');
  if (!m) { const n = (quarters ?? []).filter((q) => /^Q[1-4]\//.test(q.label ?? '')).length; return `Q${(n % 4) + 1}/${Math.floor(n / 4) + 1}`; }
  const q = Number(m[1]), y = Number(m[2]);
  return q === 4 ? `Q1/${y + 1}` : `Q${q + 1}/${y}`;
}

/**
 * Angekündigte, noch nicht ausgeschüttete Dividende streichen (Zahlungsausfall, Sanierung): auch am Quartalseintrag,
 * damit das Porträt keine Ausschüttung zeigt, die nie gezahlt wurde.
 */
export function cancelPendingDividend(f) {
  const q = f.quarters?.at(-1);
  if (q && f.pendingDividend > 0 && f.exDivDay !== null && f.exDivDay !== undefined && Number.isFinite(q.dps)) q.dps = 0;
  f.pendingDividend = 0; f.exDivDay = null;
}

export function epsTTM(f) { return f.quarters.slice(-4).reduce((a, q) => a + q.eps, 0); }

// Analysten (docs/BALANCING.md, Abschnitt 60). Jedes der acht Häuser revidiert für sich: im Mittel alle ANALYST_REVISE_DAYS
// Handelstage (economy.js) und meist nach den Quartalszahlen, dazwischen bleibt sein Ziel stehen (Trägheit). Ein neues Ziel
// kommt aus dem Anker (economy.analystAnchor: überwiegend der aktuelle Kurs, etwas innerer Wert – Analysten laufen dem Kurs
// nach), dem Hausstil, einem allen Häusern gemeinsamen Irrtum je Aktie (fund.anErr, klingt mit ANALYST_ERR_HL ab) und der
// eigenen Streuung; es lehnt sich zu ANALYST_HERD an das Mittel der übrigen Häuser an (Herdenverhalten). Kursziele liegen im
// Mittel ANALYST_OPTIMISM über dem Anker. Vorher revidierten alle acht Häuser gleichzeitig mit 7 % Streuung um denselben
// Anker – ihr Mittel verriet die Fehlbewertung (Long-Short nach Kurszielabstand: Sharpe 2–4 vor Kosten).
/** eigene Streuung eines Hauses je Revision (log.) */
export const ANALYST_DISP = 0.09;
/** Anteil, mit dem sich ein neues Ziel am bisherigen Mittel der übrigen Häuser orientiert */
export const ANALYST_HERD = 0.35;
/** mittlerer Aufschlag der Kursziele auf den Anker (Analysten sind im Schnitt optimistisch) */
export const ANALYST_OPTIMISM = 0.05;
/** gemeinsamer Irrtum aller Häuser je Aktie: Streuung (log.) und Halbwertszeit in Handelstagen */
export const ANALYST_ERR_SD = 0.05, ANALYST_ERR_HL = 60;

/** Streuung der täglichen Schätzungsänderung (log.): fundIdioSd je Spieljahr, nach einem Vorstandswechsel mehr (npcstrat.js) */
export function consensusSdDay(s, quarterDays, idioSd = IDIO_SD) {
  return ((idioSd ?? IDIO_SD) * (s.strat?.uncK ?? 1)) / Math.sqrt(4 * Math.max(1, quarterDays ?? 63));
}

/** Gemeinsamen Irrtum der Analysten je Aktie um days Handelstage fortschreiben (Ornstein-Uhlenbeck) */
export function stepAnalystError(f, days = 1) {
  if (!f) return;
  const a = Math.exp((-Math.LN2 * days) / ANALYST_ERR_HL);
  f.anErr = Math.round(((f.anErr ?? 0) * a + ANALYST_ERR_SD * Math.sqrt(1 - a * a) * gauss()) * 1e6) / 1e6;
}

/**
 * Analystenurteile (8 Häuser mit eigener Hausmeinung und Streuung). Es wird nur die Spanne veröffentlicht.
 * anchor: Anker des Kursziels (economy.analystAnchor), p: Wahrscheinlichkeit, dass ein Haus jetzt revidiert (1 = alle; ohne
 * bisherige Urteile revidieren alle). Liefert true, wenn sich mindestens ein Urteil geändert hat (sonst bleibt
 * s.fund.analysts dasselbe Objekt).
 */
export function updateAnalysts(s, anchor, { p = 1 } = {}) {
  const f = s.fund;
  const prev = Array.isArray(f.analysts?.ratings) && f.analysts.ratings.length === FIRMS.length ? f.analysts.ratings : null;
  const disp = ANALYST_DISP * (s.strat?.uncK ?? 1);   // nach einem Vorstandswechsel sind sich die Analysten uneiniger (npcstrat.js)
  const base = Math.log(Math.max(0.01, anchor) * (1 + (f.g ?? 0.05) * 0.5) * (1 + ANALYST_OPTIMISM)) + (f.anErr ?? 0);
  const logs = prev ? prev.map((r) => Math.log(Math.max(0.01, r.target))) : null;
  let changed = false;
  const ratings = FIRMS.map((firm, i) => {
    if (prev && !(p >= 1) && Math.random() >= p) return prev[i];
    const bias = (((i * 37) % 11) - 5) / 100;
    let lt = base + bias + gauss() * disp;
    if (logs) {
      const others = logs.filter((_, j) => j !== i);
      lt = (1 - ANALYST_HERD) * lt + ANALYST_HERD * (others.reduce((a, x) => a + x, 0) / others.length);
    }
    const target = r2(Math.exp(lt));
    const view = target / s.last - 1;
    const rating = view > 0.1 ? 'Kaufen' : view < -0.05 ? 'Verkaufen' : 'Halten';
    changed = true;
    return { firm, rating, target };
  });
  if (!changed) return false;
  const t = ratings.map((r) => r.target).sort((a, b) => a - b);
  const count = (r) => ratings.filter((x) => x.rating === r).length;
  f.analysts = {
    buy: count('Kaufen'), hold: count('Halten'), sell: count('Verkaufen'),
    target: r2((t[3] + t[4]) / 2), low: t[0], high: t[t.length - 1], ratings,
  };
  return true;
}

/** Dauerhafte Wirkung eines beschlossenen Gesetzes: sofort im Wert, schrittweise in den Gewinnschätzungen */
export function addPolicyEffect(s, effect, startDay, days, bill) {
  if (!effect) return;
  s.fund.policy.push({ log: Math.log(1 + effect), startDay, days: Math.max(1, days), bill });
}

/**
 * Wird zu Beginn jedes Handelstags (Vorbörse) aufgerufen. Liefert Ereignisse für die Engine:
 * { kind: 'earnings'|'warning'|'exdiv', ... }
 */
export function dailyFundamentals(s, day, macro, quarterDays, idioSd = IDIO_SD, { intraday = false } = {}) {
  const f = s.fund;
  const out = [];
  const sec = SECTORS[s.sector];

  // Politikeffekte wandern schrittweise in den Konsens (Wert bleibt dabei unverändert)
  for (const p of f.policy) {
    if (day < p.startDay) continue;
    const part = p.log / Math.max(1, p.days - (day - p.startDay));
    f.consensus = r4(f.consensus * Math.exp(part));
    p.log -= part;
  }
  f.policy = f.policy.filter((p) => Math.abs(p.log) > 1e-4);
  // Schätzungsänderungen (ohne Rundung auf Cent, sonst gingen kleine Schritte bei kleinen Gewinnen verloren)
  // Unsicherheitsphase nach einem Vorstandswechsel (npcstrat.js): Schätzungen schwanken stärker
  // intraday (börsennotierte Aktien, economy.js): Die Änderungen sind während des Handels je Takt in f.rwLog eingelaufen und
  // wandern jetzt in den Konsens – der innere Wert bleibt dabei gleich. Vorher kam die ganze Tagesdosis um 08:00 als
  // Eröffnungslücke (docs/BALANCING.md, Abschnitt 60).
  if (f.rwLog) { f.consensus = r4(f.consensus * Math.exp(f.rwLog)); delete f.rwLog; }
  if (!intraday) {
    const sdDay = consensusSdDay(s, quarterDays, idioSd);
    if (sdDay > 0) f.consensus = r4(f.consensus * Math.exp(sdDay * gauss() - (sdDay * sdDay) / 2));
  }
  // dauerhafter Ereignisanteil klingt sehr langsam ab (EV_HALF_LIFE_DAYS)
  if (f.evLog) { f.evLog *= Math.exp(-Math.LN2 / EV_HALF_LIFE_DAYS); if (Math.abs(f.evLog) < 1e-5) delete f.evLog; }
  // Enttäuschungsabschlag nach einer gerissenen Gewinnserie klingt ab (Halbwertszeit anderthalb Quartale)
  if (f.streak?.hit) {
    f.streak.hit *= Math.exp(-Math.LN2 / (1.5 * quarterDays));
    if (f.streak.hit < 1e-4) f.streak.hit = 0;
  }

  // Ex-Dividende am Tag nach den Zahlen
  if (f.exDivDay === day && f.pendingDividend > 0) {
    out.push({ kind: 'exdiv', amount: f.pendingDividend });
    f.lastDividend = f.pendingDividend;
    f.pendingDividend = 0;
    f.exDivDay = null;
    f.divAccStart = day;
  }

  // Das Quartal steht kurz vor den Zahlen im Unternehmen fest (Konjunktur, Inflation, Stimmung treiben die Abweichung).
  // Eine Gewinnwarnung nimmt einen Teil dieser Abweichung vorweg – sie ist Information über das Quartal, kein zusätzlicher Verlust.
  // (Früher kam die Warnung obendrauf: der Konsens sank, die Zahlen streuten danach wie immer um den gesenkten Konsens –
  //  über viele Spieljahre kostete das den Index rund 8 % je Spieljahr.)
  const daysLeft = f.nextEarningsDay - day;
  if (!f.pre && daysLeft <= 3) f.pre = drawQuarter(s, macro);
  // Spielerfirmen warnen nicht automatisch: Die Gewinnwarnung ist Pflicht des Vorstands (Ad-hoc-Meldung, firmgov.js)
  if (f.pre && !s.firm && !f.warningIssued && daysLeft > 0 && f.pre.surprise <= WARN_BELOW && Math.random() < WARN_P) {
    const cut = clamp(-f.pre.surprise * rnd(0.7, 1), 0.04, 0.3);
    f.consensus = r4(f.consensus * (1 - cut));
    f.pre.cutF = (f.pre.cutF ?? 1) * (1 - cut);
    f.warningIssued = true;
    out.push({ kind: 'warning', cut });
  }
  // ein weiterer Prüftag ohne Warnung (für preEarningsLog)
  if (f.pre && !s.firm && !f.warningIssued && daysLeft > 0) f.pre.k = (f.pre.k ?? 0) + 1;

  // Quartalszahlen
  if (day >= f.nextEarningsDay) {
    const pre = f.pre ?? drawQuarter(s, macro);
    f.pre = null;
    const infl = macro.inflation - INFL_TARGET;
    // Erwartung vor einer etwaigen Warnung: daran bemisst sich das Ergebnis; gemeldet wird die Überraschung ggü. dem aktuellen Konsens
    const est = f.consensus;
    // Spielerfirmen (firm.js): f.gbias = Abstand des Konsens von der wahren Erwartung durch die Prognose des Vorstands.
    // Das Ergebnis bemisst sich an der wahren Erwartung, die Überraschung am (verzerrten) Konsens.
    const gb = f.gbias ?? 0;
    // Sonderaufwand (npcstrat.js: Umbau, Kassensturz): angekündigt, also in der Erwartung des Quartals enthalten; der
    // Konsens danach rechnet mit dem bereinigten Gewinn weiter (einmalig, kein dauerhafter Rückgang)
    const chg = f.charge < 0 ? Math.max(-0.9, f.charge) : 0;
    if (f.charge !== undefined) delete f.charge;
    const eps0 = (est / (1 + gb) / (pre.cutF ?? 1)) * (1 + pre.surprise);
    const eps = r4(eps0 * (1 + chg));   // vier Stellen: auf Cent gerundet kippten bei Kursen um 1 € ganze Quartale
    const surprise = est > 0 ? eps / (est * (1 + chg)) - 1 : 0;
    // Umsatz: erwarteter Gewinn / Marge (Branche, Firma, Jahreszeit, Konjunktur und Energie). Das Rauschen nutzt den
    // gauss()-Wert, der schon immer an dieser Stelle gezogen wurde – die Zufallsfolge und damit Gewinne und Kurse bleiben gleich.
    const label = nextQuarterLabel(f.quarters);
    const revenue = deriveRevenue(s, est / (1 + gb) / (pre.cutF ?? 1), eps, label, { noise: gauss(), macro });
    const q = { label, eps, est: chg ? r4(est * (1 + chg)) : est, surprise, revenue, day };
    if (gb) q.under = pre.surprise;
    if (chg) q.charge = r4(chg);
    f.quarters.push(q);
    const broke = updateStreak(f, q);
    if (f.quarters.length > 12) f.quarters.shift();
    f.g = f.g - 0.1 * (f.g - (Number.isFinite(f.gT) ? f.gT : G_STAR));   // Wachstum läuft langfristig zurück (wie reportStep)
    const outlook = sec.gdpSens * (macro.gdp - TREND_GDP) * 0.005 + (sec.pricing - sec.cost) * infl * 0.003;
    const noise = gauss() * 0.025;
    const guidance = clamp(noise + pre.surprise * 0.3, -0.1, 0.1);
    // Konjunkturteil (log) fortschreiben: Abstand zum Pfad ohne Konjunktureinfluss (Überraschung, Nachhall in der Prognose,
    // Ausblick). Analysten erwarten, dass sich davon CYC_REVERT je Quartal zurückbildet.
    const base = (est / (1 + gb) / (pre.cutF ?? 1)) * (1 + pre.surprise - pre.drift) * (1 + f.g / 4 + clamp(noise + (pre.surprise - pre.drift) * 0.3, -0.1, 0.1));
    const full = (chg ? eps0 : eps) * (1 + f.g / 4 + guidance + outlook);
    const cyc = (f.cyc ?? 0) + (base > 0 && full > 0 ? Math.log(full / base) : 0);
    f.cyc = cyc * (1 - CYC_REVERT);
    f.consensus = r4(Math.max(epsMin(s), full * Math.exp(-CYC_REVERT * cyc)));
    if (gb) f.gbias = 0;   // neuer Konsens aus dem echten Ergebnis; firm.js setzt die Prognose danach wieder auf
    f.nextEarningsDay = day + quarterDays;
    f.warningIssued = false;
    const div = r2(Math.max(0, eps) * payoutNow(s));
    q.dps = div;                                                       // tatsächlich erklärte Dividende je Aktie (Porträt)
    if (div > 0) { f.pendingDividend = div; f.exDivDay = day + 1; }
    if (f.tilt) { f.tilt.q = (Number(f.tilt.q) || 1) - 1; if (f.tilt.q <= 0) delete f.tilt; }   // Schieflage gilt je Quartal (npcshort.js)
    out.push({ kind: 'earnings', quarter: q, guidance, dividend: div, broke, streak: streakLen(f) });
  }
  // erwarteter Sprung am nächsten Zahlentag, läuft über growthAccrual vorher ein (nur Computerfirmen)
  if (!s.firm) {
    f.beat = r4(expectedBeat(s, macro));
    const w = preEarningsLog(s);
    if (w) f.wLog = r4(w); else delete f.wLog;
  }
  return out;
}
