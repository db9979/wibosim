// Laufzeit-Einstellungen mit Schema (Typ, Grenzen, Einheit, Gruppe).
// Defaults kommen aus ENV bzw. dem Echtzeit-Kalender; Änderungen im Admin-Menü
// werden validiert und atomar in DATA_DIR/settings.json gespeichert.
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_FEEDS, LEGACY_FEEDS } from './news.js';
import { FEED_CATALOG, FEED_CATEGORIES, RECOMMENDED_FEEDS, CUSTOM_WEIGHT, FEED_REGIONS, cleanFeedRegions } from './feeds.js';
import { BATTLE_MODES } from './battles.js';
import { BOT_ACTIONS } from './botguard.js';
import { styleSchema } from './kistyle.js';
import { unlSchema, unlMigrate } from './unlschema.js';

export const DATA_DIR = process.env.DATA_DIR ?? path.resolve('data');
const FILE = path.join(DATA_DIR, 'settings.json');

/**
 * Zeitmodi. Gespielt wird nur noch „Echtzeit“ (realtime: 252 Handelstage je Spieljahr, Quartal 63 Handelstage, Saison 91
 * Kalendertage). Turbo (schnelle Uhr) und Hybrid (verdichteter Kalender) sind nur noch interne Zeitraffer für Tests und
 * Messskripte (smoke, soak, firmsim, balance*): Sie gelten nur mit NODE_ENV=test oder der Entwickler-Variable
 * WIBO_DEV_CLOCK=1. Im Betrieb wird TIME_MODE ignoriert (mit Hinweis im Log). Hybrid bleibt als interner Preset, weil die
 * Messreihen in docs/BALANCING.md (Abschnitte 14–21) darauf beruhen und die Tests der Kalender- und Saisonlogik mit
 * einem Spieljahr ≠ 252 Handelstagen rechnen.
 */
export const TIME_PRESETS = {
  realtime: { tickMs: 2000, candleMs: 60_000, daysPerYear: 252, quarterDays: 63, cbEveryDays: 30, macroEveryDays: 21, billVoteMin: 2880, seasonDays: 91, volAuctionSec: 120, impactHalfLifeDays: 0.005, pullHalfLifeDays: 20, misHalfLifeDays: 100, misSd: 0.04, volCore: 0.58, battleInviteMin: 1440 },
  hybrid:   { tickMs: 2000, candleMs: 60_000, daysPerYear: 84,  quarterDays: 21, cbEveryDays: 10, macroEveryDays: 5,  billVoteMin: 1440, seasonDays: 28, volAuctionSec: 120, impactHalfLifeDays: 0.005, pullHalfLifeDays: 10, misHalfLifeDays: 15, misSd: 0.08, volCore: 1, battleInviteMin: 1440 },
  turbo:    { tickMs: 1000, candleMs: 10_000, daysPerYear: 32,  quarterDays: 8,  cbEveryDays: 4,  macroEveryDays: 2,  billVoteMin: 5,    seasonDays: 20, volAuctionSec: 60,  impactHalfLifeDays: 0.1,  pullHalfLifeDays: 10, misHalfLifeDays: 15, misSd: 0.08, volCore: 1, battleInviteMin: 1440 },
};
/** Bezeichnungen (Log, Admin-Diagnose); Spieler sehen keinen Zeitmodus mehr */
export const TIME_MODES = { realtime: 'Echtzeit', hybrid: 'Hybrid (intern)', turbo: 'Turbo (intern)' };
/** der einzige Spielmodus im Betrieb */
export const PLAY_MODE = 'realtime';
/** schnelle bzw. verdichtete Uhr erlaubt: Tests (NODE_ENV=test) oder Entwickler-Variable WIBO_DEV_CLOCK=1 */
export const DEV_CLOCK = process.env.NODE_ENV === 'test' || process.env.WIBO_DEV_CLOCK === '1';
const WANT = process.env.TIME_MODE;
if (WANT && WANT !== PLAY_MODE && !DEV_CLOCK) console.warn(`[einstellungen] TIME_MODE=${WANT} wird ignoriert: Gespielt wird nur in Echtzeit (schnelle Uhr nur mit NODE_ENV=test oder WIBO_DEV_CLOCK=1)`);
const MODE = DEV_CLOCK && TIME_PRESETS[WANT] ? WANT : PLAY_MODE;
const P = TIME_PRESETS[MODE];

const num = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? Number(process.env[k]) : d);
/** Kalendergrößen (Spieljahr, Quartal, Saison, Tageslänge): Umgebungsvariablen nur mit der Entwickler-Uhr */
const devNum = (k, d) => (DEV_CLOCK ? num(k, d) : d);

/**
 * Schema: [default, {group, label, unit?, min?, max?, enum?}]
 * Gruppen erscheinen im Admin-Menü als eigene Kästen.
 */
const GAME_SCHEMA = {
  // internal: nicht im Admin-Menü, im Betrieb fest (Echtzeit); nur Tests und Messskripte stellen sie um
  timeMode:        [MODE, { group: 'Zeit', label: 'Zeitmodus (intern)', enum: TIME_MODES, internal: true }],
  timezone:        [process.env.TZ_GAME ?? 'Europe/Berlin', { group: 'Zeit', label: 'Zeitzone der Börse' }],
  preOpenTime:     ['08:00', { group: 'Zeit', label: 'Vorbörse (neuer Handelstag, Zahlen)', unit: 'Uhrzeit', pattern: /^\d{2}:\d{2}$/ }],
  openTime:        ['09:00', { group: 'Zeit', label: 'Eröffnungsauktion', unit: 'Uhrzeit', pattern: /^\d{2}:\d{2}$/ }],
  closeTime:       ['17:30', { group: 'Zeit', label: 'Schlussauktion', unit: 'Uhrzeit', pattern: /^\d{2}:\d{2}$/ }],
  closeAuctionMin: [5, { group: 'Zeit', label: 'Dauer Schlussauktion', unit: 'min', min: 1, max: 30 }],
  eveningTrading:  [process.env.EVENING !== 'off', { group: 'Abend & Wochenende', label: 'Abendhandel nach Börsenschluss (Market Maker)' }],
  eveningEnd:      ['22:00', { group: 'Abend & Wochenende', label: 'Abendhandel bis', unit: 'Uhrzeit', pattern: /^\d{2}:\d{2}$/ }],
  weekendTrading:  [process.env.EVENING !== 'off', { group: 'Abend & Wochenende', label: 'Wochenendhandel (Sa/So und Feiertage, Market Maker)' }],
  weekendStart:    ['10:00', { group: 'Abend & Wochenende', label: 'Wochenendhandel ab', unit: 'Uhrzeit', pattern: /^\d{2}:\d{2}$/ }],
  weekendEnd:      ['18:00', { group: 'Abend & Wochenende', label: 'Wochenendhandel bis', unit: 'Uhrzeit', pattern: /^\d{2}:\d{2}$/ }],
  turboEvening:    [num('TURBO_EVENING', process.env.NODE_ENV === 'test' ? 0 : 0.15), { group: 'Abend & Wochenende', label: 'Interne schnelle Uhr: Anteil des Tages für den Abendhandel', unit: 'Anteil', min: 0, max: 0.4, internal: true }],
  eveningSpread:   [0.004, { group: 'Abend & Wochenende', label: 'Halber Spread des Market Makers (Grundwert)', unit: 'Anteil', min: 0.0005, max: 0.05 }],
  eveningMaxOrder: [25_000, { group: 'Abend & Wochenende', label: 'Höchstbetrag je Order im Abendhandel', unit: '€', min: 100, max: 10_000_000 }],
  closedNewsImpact: [process.env.NODE_ENV === 'test' ? 1 : 0.5, { group: 'Abend & Wochenende', label: 'Nachrichtenwirkung bei geschlossener Börse (Abend, Nacht, Wochenende; Krypto ausgenommen)', unit: 'Anteil', min: 0, max: 1 }],
  closedNewsCap:   [process.env.NODE_ENV === 'test' ? 0 : 0.03, { group: 'Abend & Wochenende', label: 'Höchstens so viel Kursbewegung je Wert durch Nachrichten zwischen Handelsschluss und nächster Eröffnung (log.; 0 = ohne Deckel)', unit: 'Anteil', min: 0, max: 0.5 }],
  openGapNewsCap:  [process.env.NODE_ENV === 'test' ? 0 : 0.06, { group: 'Abend & Wochenende', label: 'Gesamtdeckel der Eröffnungslücke aus Nachrichten je Wert: Schließzeit, Vorbörse und Lieferketten zum Tagesbeginn zusammen (log.; 0 = ohne Deckel)', unit: 'Anteil', min: 0, max: 0.5 }],
  openGapWarnPct:  [5, { group: 'Abend & Wochenende', label: 'Hinweis an die Spielleitung, wenn der WIBO-10 mehr als so viel über oder unter dem Vortagesschluss eröffnet – mit Zerlegung nach Ursachen und den stärksten Meldungen; Spieler sehen ein Marktereignis (0 = aus)', unit: '%', min: 0, max: 50 }],
  eveningVol:      [0.3, { group: 'Abend & Wochenende', label: 'Kursbewegung abends (Anteil der Tagesvolatilität)', unit: 'Anteil', min: 0, max: 1 }],
  weekendFxVol:    [process.env.NODE_ENV === 'test' ? 1 : 0, { group: 'Abend & Wochenende', label: 'Rohstoffe und Devisen am Wochenende: Modellbewegung im Verhältnis zum Abendhandel (0 = nur Nachrichten, Neubewertung zur Eröffnung am Montag)', unit: 'Anteil', min: 0, max: 1 }],
  quoteCapSigma:   [process.env.NODE_ENV === 'test' ? 0 : 6, { group: 'Markt', label: 'Minutenkerze: Modellbewegung der Market-Maker-Quote je Minute höchstens so viele Minuten-Volatilitäten (Nachrichten und echte Orders ausgenommen; 0 = ohne Grenze)', unit: '×', min: 0, max: 50 }],
  quoteGlideMin:   [process.env.NODE_ENV === 'test' ? 0 : 3, { group: 'Markt', label: 'Nach Neustart oder Pause des Spieltakts: Quoten laufen gleitend auf den neuen Wert zu (Halbwertszeit; 0 = sofort)', unit: 'min', min: 0, max: 30 }],
  tickMs:          [num('TICK_MS', P.tickMs), { group: 'Zeit', label: 'Spieltakt (Handelszeit)', unit: 'ms', min: 250, max: 10_000 }],
  tickClosedMs:    [num('TICK_CLOSED_MS', 10_000), { group: 'Zeit', label: 'Spieltakt (Börse geschlossen)', unit: 'ms', min: 1000, max: 60_000 }],
  dayMs:           [devNum('DAY_MS', 15 * 60_000), { group: 'Zeit', label: 'Länge eines Handelstags (nur interne schnelle Uhr)', unit: 'ms', min: 60_000, max: 86_400_000, internal: true }],
  candleMs:        [num('CANDLE_MS', P.candleMs), { group: 'Zeit', label: 'Kerzenlänge im Chart', unit: 'ms', min: 1000, max: 3_600_000 }],
  daysPerYear:     [devNum('DAYS_PER_YEAR', P.daysPerYear), { group: 'Zeit', label: 'Handelstage pro Spieljahr (Makro/Bilanzen)', unit: 'Tage', min: 8, max: 252, internal: true }],
  quarterDays:     [devNum('QUARTER_DAYS', P.quarterDays), { group: 'Zeit', label: 'Handelstage pro Quartal (Berichtssaison)', unit: 'Tage', min: 2, max: 63, internal: true }],
  cbEveryDays:     [num('CB_EVERY_DAYS', P.cbEveryDays), { group: 'Zeit', label: 'Zentralbanksitzung alle', unit: 'Handelstage', min: 1, max: 60 }],
  macroEveryDays:  [num('MACRO_EVERY_DAYS', P.macroEveryDays), { group: 'Zeit', label: 'Konjunkturdaten alle', unit: 'Handelstage', min: 1, max: 30 }],
  billVoteMin:     [num('BILL_VOTE_MIN', P.billVoteMin), { group: 'Politik', label: 'Abstimmungsdauer je Vorlage', unit: 'min', min: 1, max: 10_080 }],
  seasonDays:      [devNum('SEASON_DAYS', P.seasonDays), { group: 'Spieler & Saison', label: 'Saisonlänge (Kalendertage)', unit: 'Tage', min: 1, max: 365, internal: true }],
  battleInviteMin: [P.battleInviteMin, { group: 'Spieler & Saison', label: 'Gültigkeit von Battle-Einladungen', unit: 'min', min: 5, max: 10_080 }],
  // Markt & Preisbildung
  startCash:       [num('START_CASH', 100_000), { group: 'Spieler & Saison', label: 'Startkapital', unit: '€', min: 1000, max: 100_000_000 }],
  newsImpact:      [num('NEWS_IMPACT', 1), { group: 'Markt', label: 'Wirkung von Nachrichten', unit: '×', min: 0, max: 5 }],
  newsBudget:      [process.env.NEWS_BUDGET !== 'off', { group: 'Markt', label: 'Wirkungsbudget für echte Nachrichten (dieselbe Geschichte aus vielen Quellen wirkt nur einmal voll, je Thema sättigend)' }],
  newsShowPerHour: [num('NEWS_SHOW_PER_HOUR', 20), { group: 'Markt', label: 'Echte Meldungen: höchstens so viele je Stunde in der Liste (darüber nur noch Meldungen mit deutlicher Wirkung; die Kurswirkung bleibt)', unit: 'je Std.', min: 0, max: 200 }],
  newsToneDays:    [14, { group: 'Markt', label: 'Grundton echter Nachrichten wird eingepreist: Ein Dauerton (viel mehr schlechte als gute Meldungen) wirkt nach einer vollen Budgetgrenze je Kanal gedämpft; Halbwertszeit des Gedächtnisses (0 = aus)', unit: 'Tage', min: 0, max: 60 }],
  pullGapRef:      [0.12, { group: 'Markt', label: 'Aktien: Rückkehr zum inneren Wert wird bei großem Abstand (aus Nachrichten, nicht aus der Fehlbewertung) stärker – bei diesem Abstand doppelt so schnell, höchstens 6-fach; 0 = gleich schnell', unit: 'Anteil', min: 0, max: 1 }],
  pullHalfLifeDays:[P.pullHalfLifeDays, { group: 'Markt', label: 'Halbwertszeit Rückkehr zum Fundamentalwert', unit: 'Handelstage', min: 1, max: 120 }],
  fundIdioSd:           [process.env.NODE_ENV === 'test' ? 0 : 0.15, { group: 'Markt', label: 'Firmeneigene Gewinnentwicklung: Streuung der Schätzungsänderungen je Spieljahr (Zufallspfad; mehr Gewinner und Verlierer, Splits und Insolvenzen)', unit: 'Anteil', min: 0, max: 0.5 }],
  growthAccrual:   [process.env.NODE_ENV !== 'test', { group: 'Markt', label: 'Erwartetes Gewinnwachstum fließt zwischen den Quartalszahlen täglich in den Wert ein (keine planbare Kurslücke am Zahlentag)' }],
  // Echtzeit (Abschnitt 60): kleinere, langsamere Fehlbewertung – mit 8 % und 45 Tagen Halbwertszeit war die Rückkehr zum
  // inneren Wert über die Kursziele der Analysten planbar ausnutzbar (Long-Short-Sharpe 2–4 vor Kosten)
  misSd:           [P.misSd, { group: 'Markt', label: 'Streuung der Fehlbewertung', unit: 'Anteil', min: 0, max: 0.5 }],
  // Kalibriert wurde die Kursbewegung im Hybrid-Kalender (Spieljahr 84 Tage): Dort trug das Grundrauschen (je 252 Tage gerechnet)
  // nur etwa 0,6 der Jahresvola, den Rest die Fehlbewertung mit 15 Tagen Halbwertszeit. Im Echtzeit-Kalender (252 Tage) lag die
  // Ist-Vola so beim 1,6- bis 1,9-Fachen des Ziels (BALANCING.md 22). Beide Werte bilden die Hybrid-Kalibrierung auf das
  // dreimal längere Spieljahr ab: Halbwertszeit ×3, Grundrauschen × √(84/252).
  misHalfLifeDays: [P.misHalfLifeDays, { group: 'Markt', label: 'Fehlbewertung: Halbwertszeit der Rückkehr', unit: 'Handelstage', min: 3, max: 120 }],
  volCore:         [P.volCore, { group: 'Markt', label: 'Grundrauschen der Kurse (Anteil der eingestellten Volatilität; den Rest liefern Fehlbewertung, Nachrichten und Zahlen)', unit: 'Anteil', min: 0.2, max: 1.5 }],
  // Kursverlauf der Aktien (economy.js #stepStock, docs/BALANCING.md Abschnitt 60)
  noisePermShare:  [0.9, { group: 'Markt', label: 'Aktien: dauerhafter Anteil des Kursrauschens (geht in den inneren Wert; der Rest läuft zum inneren Wert zurück)', unit: 'Anteil', min: 0, max: 1 }],
  mktFactorRho:    [0.4, { group: 'Markt', label: 'Aktien: Anteil des Marktfaktors am Kursrauschen (bei Beta 1; Gleichlauf aller Aktien)', unit: 'Anteil', min: 0, max: 0.45 }],
  sectorFactorRho: [0.12, { group: 'Markt', label: 'Aktien: Anteil des Branchenfaktors am Kursrauschen', unit: 'Anteil', min: 0, max: 0.3 }],
  volMktHalfLifeDays: [30, { group: 'Markt', label: 'Aktien: Markt-Volatilität kehrt mit dieser Halbwertszeit zum Mittel zurück (Volatilitäts-Cluster)', unit: 'Handelstage', min: 1, max: 500 }],
  volMktVar:       [0.4, { group: 'Markt', label: 'Aktien: Schwankung der Markt-Volatilität (Varianz der log. Varianz; 0 = konstant)', unit: 'Anteil', min: 0, max: 1.5 }],
  volIdioHalfLifeDays: [20, { group: 'Markt', label: 'Aktien: eigene Volatilität kehrt mit dieser Halbwertszeit zum Mittel zurück', unit: 'Handelstage', min: 1, max: 500 }],
  volIdioVar:      [0.25, { group: 'Markt', label: 'Aktien: Schwankung der eigenen Volatilität (Varianz der log. Varianz; 0 = konstant)', unit: 'Anteil', min: 0, max: 1.5 }],
  volLeverage:     [0.7, { group: 'Markt', label: 'Aktien: fallende Kurse erhöhen die Volatilität (Korrelation mit dem Marktfaktor; eigene Vola halb so stark)', unit: 'Anteil', min: 0, max: 0.95 }],
  intradayU:       [true, { group: 'Markt', label: 'Aktien: Schwankung und Umsatz U-förmig über den Handelstag (Eröffnung und Schluss lebhafter, Mittag ruhiger)' }],
  intradayConsensus: [true, { group: 'Markt', label: 'Schätzungsänderungen der Analysten laufen während des Handels ein (statt als Sprung zur Vorbörse)' }],
  weekendStockVol: [process.env.NODE_ENV === 'test' ? 1 : 0.15, { group: 'Abend & Wochenende', label: 'Aktien am Wochenende: Modellbewegung im Verhältnis zum Abendhandel (Nachrichten wirken unabhängig davon)', unit: 'Anteil', min: 0, max: 1 }],
  botImpactScale:  [process.env.NODE_ENV === 'test' ? 1 : 0.1, { group: 'Markt', label: 'Kursimpuls der Bot-Orders im Verhältnis zu Spielerorders (abklingend; Krypto ausgenommen)', unit: '×', min: 0, max: 1 }],
  mmInvHalfLifeDays: [0.5, { group: 'Markt', label: 'Lagerbestand des Market Makers baut sich mit dieser Halbwertszeit ab (Absicherung außerhalb des Orderbuchs; 0 = nie)', unit: 'Handelstage', min: 0, max: 20 }],
  impactHalfLifeDays: [P.impactHalfLifeDays, { group: 'Markt', label: 'Abklingen des Market Impact', unit: 'Handelstage', min: 0.005, max: 2 }],
  impactPerDepth:  [0.01, { group: 'Markt', label: 'Kursimpuls je Markttiefe-Einheit', unit: 'Anteil', min: 0, max: 0.1 }],
  // Dauerhafter Kursimpuls großer Spieleraufträge (exchange.js #permImpact, BALANCING.md Abschnitt „Geld und Kosten“)
  playerPermImpact: [true, { group: 'Markt', label: 'Spieleraufträge: ein Teil des Kursimpulses ist dauerhaft (Wurzelgesetz über den ganzen Auftrag); Bots unverändert' }],
  impactPermShare: [0.4, { group: 'Markt', label: 'Dauerhafter Anteil des Kursimpulses bei einem Auftrag in Höhe der Markttiefe', unit: 'Anteil', min: 0, max: 0.9 }],
  impactPermMax:   [0.02, { group: 'Markt', label: 'Dauerhafter Kursimpuls: höchstens je Auftrag', unit: 'Anteil', min: 0, max: 0.2 }],
  impactPermDayCap: [0.03, { group: 'Markt', label: 'Dauerhafter Kursimpuls: höchstens je Wert und Handelstag (alle Spieler zusammen)', unit: 'Anteil', min: 0, max: 0.3 }],
  impactMetaHalfLifeDays: [0.5, { group: 'Markt', label: 'Dauerhafter Kursimpuls: Ausführungen derselben Person zählen als ein Auftrag (Abklingen)', unit: 'Handelstage', min: 0.01, max: 5 }],
  // Panik-/FOMO-Bots (bots.js): handelten im echten 2-s-Takt in jedem Takt, bis der Impulsdeckel erreicht war
  panicDayDepth:   [process.env.NODE_ENV === 'test' ? 0 : 1, { group: 'Markt', label: 'Panik- und FOMO-Händler: höchstens so viel Ordervolumen je Wert und Handelstag (Vielfaches der Markttiefe; 0 = ohne Grenze)', unit: '×', min: 0, max: 20 }],
  smallCapImpact:  [process.env.NODE_ENV === 'test' ? 0 : 0.5, { group: 'Markt', label: 'Nebenwerte: Dämpfung des Kursimpulses (Exponent auf die Liquidität; 0 = volle Wirkung der dünnen Markttiefe, 1 = wie ein Standardwert)', unit: 'Exponent', min: 0, max: 1 }],
  derivDepthMult:  [5, { group: 'Markt', label: 'Hebelprodukte: Emissionsvolumen je Basiswert und Spieler (Vielfaches der Markttiefe)', unit: '×', min: 0.5, max: 50 }],
  derivSettleMin:  [30, { group: 'Markt', label: 'Optionsscheine: Barausgleich zum Durchschnittskurs (Mittel der Minutenkurse) der letzten Handelsminuten samt Schlussauktion (0 = Schlusskurs)', unit: 'min', min: 0, max: 240 }],
  derivSelfWindow: [3, { group: 'Markt', label: 'Hebelprodukte: Schutzfrist nach eigenem Handel im Basiswert (Vielfaches des Abklingens des Market Impact; 0 = aus)', unit: '×', min: 0, max: 20 }],
  // Ereignisaufschlag (derivatives.js, BALANCING.md Abschnitt 40): bekannte Termine als Kurssprung in der Volatilität
  derivEventOn:    [true, { group: 'Markt', label: 'Hebelprodukte: Ereignisaufschlag vor Zahlen, Hauptversammlung, Ex-Tag, Parlamentsabstimmung und Zinsentscheid (Vola-Crush danach)' }],
  derivEventEarn:  [6, { group: 'Markt', label: 'Hebelprodukte: erwarteter Kurssprung an Zahlentagen (Standardabweichung)', unit: '%', min: 0, max: 20 }],
  derivEventMult:  [1.2, { group: 'Markt', label: 'Hebelprodukte: Aufschlag des Emittenten auf den erwarteten Ereignissprung (1 = fair, darüber zahlen Käufer drauf)', unit: '×', min: 0.5, max: 3 }],
  derivEventTurboDays: [1, { group: 'Markt', label: 'Hebelprodukte: Turbos – Lückenaufschlag im Briefkurs für Termine bis so viele Handelstage voraus (0 = aus)', unit: 'Handelstage', min: 0, max: 5 }],
  staticCorridor:  [0.08, { group: 'Markt', label: 'Statischer Preiskorridor (ggü. letzter Auktion)', unit: 'Anteil', min: 0.01, max: 0.5 }],
  dynamicCorridor: [0.03, { group: 'Markt', label: 'Dynamischer Preiskorridor (ggü. letztem Trade)', unit: 'Anteil', min: 0.005, max: 0.3 }],
  corridorVolRef:  [process.env.NODE_ENV === 'test' ? 0 : 0.2, { group: 'Markt', label: 'Preiskorridore nach Volatilität: Bei dieser Jahresvola gelten die eingestellten Korridore, ruhigere Werte (Anleihen, Devisen) bekommen engere (bis halb so weit), Werte in einer unruhigen Phase (mehr als doppelte Grundvola) weitere (bis doppelt so weit); nie enger als die doppelte Spanne des Marktmachers plus Preisschutz; 0 = für alle gleich (nur Krypto weiter)', unit: 'Anteil', min: 0, max: 2 }],
  volAuctionSec:   [P.volAuctionSec, { group: 'Markt', label: 'Dauer Volatilitätsunterbrechung (Auktion)', unit: 's', min: 10, max: 1800 }],
  marketHaltPct:   [num('MARKET_HALT_PCT', 0.07), { group: 'Markt', label: 'Marktweite Unterbrechung ab Indexminus', unit: 'Anteil', min: 0.01, max: 0.5 }],
  // Marktanalyse „Warum bewegt sich der Markt?“ (marketwhy.js): Ampel nach Erklärbarkeit, Konzentration je Konto
  mwIndexPct:      [3, { group: 'Markt', label: 'Marktanalyse: Leitindex-Bewegung, ab der die Ampel die Erklärbarkeit bewertet (darunter: ruhiger Markt)', unit: '%', min: 0.5, max: 20 }],
  mwExplainedPct:  [50, { group: 'Markt', label: 'Marktanalyse: Ampel gelb, wenn weniger als so viel der Bewegung durch erfasste Ereignisse erklärt ist', unit: '%', min: 5, max: 95 }],
  mwRedPct:        [10, { group: 'Markt', label: 'Marktanalyse: Ampel rot, wenn sich eine Aktie um mehr als so viel ohne jedes erfasste Ereignis bewegt (Fehler- oder Manipulationsverdacht)', unit: '%', min: 2, max: 50 }],
  mwStockPct:      [5, { group: 'Markt', label: 'Marktanalyse: einzelne Aktie gelb ab dieser Bewegung, wenn sie zu wenig erklärt ist', unit: '%', min: 1, max: 30 }],
  mwConcPct:       [35, { group: 'Markt', label: 'Marktanalyse: Konzentration markieren, wenn ein Konto mehr als so viel des Kauf- oder Verkaufsvolumens eines Werts stellt', unit: '%', min: 10, max: 100 }],
  mwConcMinEur:    [20_000, { group: 'Markt', label: 'Marktanalyse: Konzentration erst ab diesem Tagesumsatz des Werts prüfen', unit: '€', min: 0, max: 100_000_000 }],
  mwEverySec:      [20, { group: 'Markt', label: 'Marktanalyse: höchstens so oft neu berechnen', unit: 's', min: 5, max: 600 }],
  // Gebühren & Orders
  feeRate:         [num('FEE_RATE', 0.0005), { group: 'Gebühren & Orders', label: 'Taker-Gebühr', unit: 'Anteil', min: 0, max: 0.01 }],
  makerFeeRate:    [0.0004, { group: 'Gebühren & Orders', label: 'Maker-Gebühr (Limit im Buch)', unit: 'Anteil', min: -0.001, max: 0.01 }],
  fixedFee:        [0.9, { group: 'Gebühren & Orders', label: 'Fixentgelt je Order', unit: '€', min: 0, max: 50 }],
  turnoverFree:    [10, { group: 'Gebühren & Orders', label: 'Umsatzzuschlag: erst ab diesem Vielfachen des Depotwerts am Handelstag (0 = aus)', unit: '×', min: 0, max: 1000 }],
  turnoverFee:     [0.0002, { group: 'Gebühren & Orders', label: 'Umsatzzuschlag auf den Umsatz darüber', unit: 'Anteil', min: 0, max: 0.01 }],
  cancelFee:       [0.1, { group: 'Gebühren & Orders', label: 'Entgelt je übermäßigem Storno', unit: '€', min: 0, max: 10 }],
  maxOpenOrders:   [100, { group: 'Gebühren & Orders', label: 'Max. offene Orders je Depot', unit: 'Stück', min: 5, max: 1000 }],
  maxCondOrders:   [50, { group: 'Gebühren & Orders', label: 'Max. bedingte Orders je Spieler', unit: 'Stück', min: 1, max: 500 }],
  // Steuern (tax.js): Einschalten wirkt ab der nächsten Saison, Ausschalten sofort
  taxEnabled:      [process.env.TAX !== 'off', { group: 'Steuern', label: 'Abgeltungsteuer auf Kursgewinne, Dividenden und Zinsen (Einschalten wirkt ab der nächsten Saison)' }],
  taxRate:         [0.25, { group: 'Steuern', label: 'Abgeltungsteuersatz (zzgl. 5,5 % Solidaritätszuschlag darauf)', unit: 'Anteil', min: 0, max: 0.5 }],
  taxAllowance:    [1000, { group: 'Steuern', label: 'Sparerpauschbetrag je Saison (Steuerjahr)', unit: '€', min: 0, max: 1_000_000 }],
  // Beteiligungen (holdings.js)
  holdingsEnabled: [true, { group: 'Beteiligungen', label: 'Meldeschwellen 3–75 %: Stimmrechtsmitteilungen veröffentlichen' }],
  mandatoryOffer:  [true, { group: 'Beteiligungen', label: 'Pflichtangebot ab 30 % (mit Finanzierungsnachweis)' }],
  // Leerverkauf
  shortingEnabled: [true, { group: 'Leerverkauf & Margin', label: 'Leerverkäufe erlaubt' }],
  initialMargin:   [num('INITIAL_MARGIN', 0.5), { group: 'Leerverkauf & Margin', label: 'Initial Margin', unit: 'Anteil', min: 0.1, max: 2 }],
  maintMargin:     [num('MAINT_MARGIN', 0.3), { group: 'Leerverkauf & Margin', label: 'Maintenance Margin', unit: 'Anteil', min: 0.05, max: 1 }],
  borrowBase:      [num('BORROW_RATE', 0.01), { group: 'Leerverkauf & Margin', label: 'Basis-Leihgebühr p. a.', unit: 'Anteil', min: 0, max: 1 }],
  lendNotional:    [3_000_000, { group: 'Leerverkauf & Margin', label: 'Leihpool je Aktie (Basis)', unit: '€', min: 10_000, max: 1e9 }],
  recallsEnabled:  [true, { group: 'Leerverkauf & Margin', label: 'Wertpapier-Rückrufe' }],
  // Zinsen auf dem Verrechnungskonto (interest.js, BALANCING.md Abschnitt „Geld und Kosten“)
  interestEnabled: [true, { group: 'Zinsen', label: 'Zinsen auf dem Verrechnungskonto: Guthabenzins, Zinsgutschrift auf Leerverkaufserlöse, Sollzins' }],
  cashRateSpread:  [0.75, { group: 'Zinsen', label: 'Guthabenzins: Abschlag zum Leitzins (nie unter 0 %)', unit: 'Pp.', min: 0, max: 5 }],
  shortRebateSpread: [0.25, { group: 'Zinsen', label: 'Zinsgutschrift auf Leerverkaufserlöse: Abschlag zum Leitzins (Leihgebühr wird getrennt belastet)', unit: 'Pp.', min: 0, max: 5 }],
  debitRateSpread: [4, { group: 'Zinsen', label: 'Sollzins auf negatives freies Guthaben: Aufschlag auf den Leitzins', unit: 'Pp.', min: 0, max: 20 }],
  interestBookDays: [5, { group: 'Zinsen', label: 'Zinsen gutschreiben bzw. belasten alle … Handelstage (und immer zum Saisonende)', unit: 'Handelstage', min: 1, max: 63 }],
  // Aufsicht
  regulatorEnabled:[true, { group: 'Börsenaufsicht', label: 'Börsenaufsicht aktiv' }],
  botDetect:       [process.env.BOT_DETECT !== 'off', { group: 'Bot-Erkennung', label: 'Bot- und Skript-Erkennung für Spielerkonten' }],
  botAction:       [process.env.BOT_ACTION ?? 'pruefen', { group: 'Bot-Erkennung', label: 'Maßnahme bei Verdacht', enum: BOT_ACTIONS }],
  botThreshold:    [60, { group: 'Bot-Erkennung', label: 'Schwelle für Verdacht (Hälfte = auffällig)', unit: 'Punkte', min: 10, max: 100 }],
  botBurst:        [5, { group: 'Bot-Erkennung', label: 'Tempo-Signal ab', unit: 'Befehle/Sekunde', min: 2, max: 50 }],
  botPerMin:       [45, { group: 'Bot-Erkennung', label: 'Dauer-Signal ab', unit: 'Befehle/Minute', min: 5, max: 600 }],
  botSlowPerMin:   [6, { group: 'Bot-Erkennung', label: 'Maßnahme „Bremsen“: erlaubte Aktionen', unit: 'pro Minute', min: 1, max: 60 }],
  // KI-Agenten (MCP-Schnittstelle /mcp, mcp.js): Zugang nur mit persönlichem Schlüssel aus dem Profil
  mcpEnabled:      [process.env.MCP !== 'off', { group: 'KI-Agenten (MCP)', label: 'KI-Agenten dürfen per MCP-Schnittstelle (/mcp) mit persönlichem Schlüssel lesen' }],
  mcpTrade:        [process.env.MCP_TRADE !== 'off', { group: 'KI-Agenten (MCP)', label: 'Handeln über MCP erlaubt (Schlüssel mit „Lesen + Handeln“)' }],
  mcpRateLimit:    [num('MCP_RATE_LIMIT', 60), { group: 'KI-Agenten (MCP)', label: 'Aufrufe je Schlüssel', unit: 'pro Minute', min: 5, max: 1000 }],
  mcpOrderLimit:   [num('MCP_ORDER_LIMIT', 10), { group: 'KI-Agenten (MCP)', label: 'Orders und Streichungen je Schlüssel', unit: 'pro Minute', min: 1, max: 120 }],
  mcpOrigins:      [process.env.MCP_ORIGINS ? process.env.MCP_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean) : [], { group: 'KI-Agenten (MCP)', label: 'Erlaubte Browser-Origins für /mcp (CORS; leer = nur Programme und Kommandozeile, z. B. https://inspector.example)', list: true, url: true, maxItems: 20 }],
  // Kalender-Abo (calfeed.js, routes/calfeed.js): Termine als iCal-Adresse für Kalender-Apps
  calFeed:         [process.env.CAL_FEED !== 'off', { group: 'Kalender-Abo', label: 'Spieler dürfen die Termine als Kalender abonnieren (iCal-Adresse /cal/…, nur lesbar)' }],
  // reMarkable (remarkable/service.js, routes/remarkable.js): Morgenausgabe, Wochenplan und weitere Unterlagen als PDF bzw. EPUB über die reMarkable-Cloud
  remarkable:      [process.env.REMARKABLE !== 'off', { group: 'reMarkable', label: 'Spieler dürfen ihr reMarkable koppeln (PDF-Ausgaben über die reMarkable-Cloud, inoffizielle Schnittstelle; braucht WIBOSIM_SECRET_KEY)' }],
  remarkableDailyMax: [num('REMARKABLE_DAILY_MAX', 6), { group: 'reMarkable', label: 'Höchstens so viele Sendungen je Spieler und Tag (alle Unterlagen, auch auf Knopfdruck; ohne Testversand)', unit: 'Sendungen', min: 1, max: 50 }],
  fineRate:        [num('FINE_RATE', 0.02), { group: 'Börsenaufsicht', label: 'Bußgeld je Verstoß (ab 2.)', unit: 'Anteil Depot', min: 0, max: 0.5 }],
  // Politik
  quorum:          [3, { group: 'Politik', label: 'Quorum: Mindestzahl Spielerstimmen', unit: 'Stimmen', min: 1, max: 1000 }],
  playerWeight:    [0.4, { group: 'Politik', label: 'Max. Gewicht der Spielerstimmen (Parlament: stetig n/(n+ref), ohne Quorum-Stufe)', unit: 'Anteil', min: 0, max: 1 }],
  polRepriceMin:   [15, { group: 'Politik', label: 'Neubewertung nach Spielerstimmen gebündelt, höchstens alle', unit: 'Handelsminuten', min: 0, max: 240 }],
  polPreVoteMin:   [30, { group: 'Politik', label: 'Aufsicht: Handel in betroffenen Werten so kurz vor der eigenen Stimme lässt die Stimme ruhen (0 = aus)', unit: 'Handelsminuten', min: 0, max: 240 }],
  secretPhasePct:  [0.1, { group: 'Politik', label: 'Verdeckte Schlussphase', unit: 'Anteil der Abstimmungszeit', min: 0, max: 0.5 }],
  inForceDays:     [2, { group: 'Politik', label: 'Inkrafttreten nach', unit: 'Handelstage', min: 0, max: 30 }],
  billCosigners:   [3, { group: 'Politik', label: 'Spielervorlagen: nötige Unterstützer (inkl. Antragsteller)', unit: 'Spieler', min: 1, max: 100 }],
  // Wirtschaft & Szenarien
  corporateEvents: [true, { group: 'Wirtschaft & Szenarien', label: 'Unternehmensereignisse (Kapitalerhöhung, Rückkauf, Übernahme, Studien)' }],
  scenario:        ['normal', { group: 'Wirtschaft & Szenarien', label: 'Szenario für die nächste Saison', enum: { normal: 'Normale Saison', zufall: 'Zufällig', zinswende: 'Zinswende', kiblase: 'KI-Blase', energiekrise: 'Energiekrise', rezession: 'Rezession', schuldenkrise: 'Schuldenkrise' } }],
  // Unternehmen: Strategie & Vorstand (npcstrat.js, BALANCING.md Abschnitt 42) – nur NPC-Firmen, nicht Spielerfirmen
  npcStrat:        [true, { group: 'Unternehmen: Strategie & Vorstand', label: 'Strategie, Vorstand und Lebenszyklus der NPC-Firmen (Hauptschalter)' }],
  npcStratScale:   [1, { group: 'Unternehmen: Strategie & Vorstand', label: 'Stärke der Strategiewirkungen (Wachstumsziel, Ausschüttung, Verschuldungsziel, Gewinnpfad)', unit: '×', min: 0, max: 2 }],
  npcStratCooldownQ: [3, { group: 'Unternehmen: Strategie & Vorstand', label: 'Strategie frühestens wieder wechseln nach (außer Hauptversammlung und neuer Vorstand)', unit: 'Quartale', min: 1, max: 12 }],
  npcCeoRandomQ:   [1, { group: 'Unternehmen: Strategie & Vorstand', label: 'Vorstandswechsel ohne besonderen Anlass: Chance je Quartal', unit: '%', min: 0, max: 10 }],
  npcCeoTenureY:   [8, { group: 'Unternehmen: Strategie & Vorstand', label: 'Amtszeit, ab der ein Vorstandswechsel wahrscheinlicher wird', unit: 'Spieljahre', min: 2, max: 20 }],
  npcCeoUncertQ:   [1.5, { group: 'Unternehmen: Strategie & Vorstand', label: 'Unsicherheitsphase nach einem Vorstandswechsel (stärkere Schwankung, breitere Analystenspanne)', unit: 'Quartale', min: 0, max: 4 }],
  npcCeoUncertVol: [1.25, { group: 'Unternehmen: Strategie & Vorstand', label: 'Schwankung in der Unsicherheitsphase: Aufschlag je Handelstag', unit: '×', min: 1, max: 2 }],
  npcPhaseMinQ:    [3, { group: 'Unternehmen: Strategie & Vorstand', label: 'Lebenszyklus: frühestens nächste Phase nach', unit: 'Quartale', min: 1, max: 12 }],
  npcDeclineUmbauQ: [1, { group: 'Unternehmen: Strategie & Vorstand', label: 'Lebenszyklus: Im Niedergang kann der Vorstand schon so lange nach dem letzten Strategiewechsel zum Umbau greifen (statt erst nach der Sperrfrist)', unit: 'Quartale', min: 0.25, max: 12 }],
  npcRenewMinQ:    [1, { group: 'Unternehmen: Strategie & Vorstand', label: 'Lebenszyklus: Erneuerung (nach Umbau oder neuem Vorstand) frühestens nach so vielen Quartalen im Niedergang bzw. in der reifen Phase (höchstens die halbe Mindestdauer; eine Prüfung genügt)', unit: 'Quartale', min: 0.25, max: 12 }],
  npcStratBlocPct: [2, { group: 'Unternehmen: Strategie & Vorstand', label: 'Verweigerte Entlastung erzwingt eine Strategieprüfung ab einem Stimmenblock der Spieler (eigene Stimmen, Vollmachten, Pakte) von', unit: '%', min: 0.1, max: 50 }],
  npcStratAgm:     [true, { group: 'Unternehmen: Strategie & Vorstand', label: 'Gegenantrag „Strategiewechsel“ auf Hauptversammlungen von NPC-Firmen' }],
  npcOutlookMax:   [3, { group: 'Unternehmen: Strategie & Vorstand', label: 'Vorübergehende Wachstumsverschiebung durch Firmenereignisse höchstens', unit: 'Pp.', min: 0, max: 5 }],
  // Unternehmen: Prognosen & Wettbewerb (npcguide.js, BALANCING.md Abschnitt 46) – nur NPC-Firmen
  npcPeers:        [true, { group: 'Unternehmen: Prognosen & Wettbewerb', label: 'Branchenwettbewerb: Produkterfolg, Großauftrag oder Rückruf einer Firma wirkt umgekehrt und kleiner auf ihre Wettbewerber derselben Branche' }],
  npcPeerShare:    [0.3, { group: 'Unternehmen: Prognosen & Wettbewerb', label: 'Anteil der Wirkung, der bei den Wettbewerbern mit umgekehrtem Vorzeichen ankommt (nach Börsenwert verteilt, je Firma höchstens 1,2 %)', unit: '×', min: 0, max: 1 }],
  npcGuide:        [true, { group: 'Unternehmen: Prognosen & Wettbewerb', label: 'Jahresprognose des Vorstands (Gewinn je Aktie): zu Jahresbeginn, zu jedem Quartal bestätigt, angehoben oder gesenkt; Glaubwürdigkeit je Vorstand' }],
  npcGuideBias:    [1, { group: 'Unternehmen: Prognosen & Wettbewerb', label: 'Färbung von Prognose und Mittelfristzielen durch den Vorstandsstil (Macher zuversichtlich, Kostenwächter und Sanierer vorsichtig)', unit: '×', min: 0, max: 2 }],
  npcGuideReact:   [0.2, { group: 'Unternehmen: Prognosen & Wettbewerb', label: 'Zusätzliche, abklingende Kursreaktion auf eine geänderte Prognose (Anteil der Änderung; 0,6- bis 1,8-fach nach Glaubwürdigkeit, höchstens 3 %)', unit: '×', min: 0, max: 1 }],
  npcInvDay:       [true, { group: 'Unternehmen: Prognosen & Wettbewerb', label: 'Investorentag der NPC-Firmen einmal je Spieljahr: Mittelfristziele (Wachstum, Ausschüttung, Verschuldung), ein Jahr später geprüft' }],
  // Telefonkonferenz, Directors' Dealings, Leerverkäufer-Studien (npccall.js, npcdeals.js, npcshort.js; BALANCING.md Abschnitt 51) – nur NPC-Firmen
  npcCall:         [true, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Telefonkonferenz zu den Quartalszahlen: Vorstand beantwortet Fragen der Analysten und eine Frage der Aktionäre (nur Text, keine Kurswirkung; ersetzt dann den Auszug unter „Märkte: KI-Texte“)' }],
  npcCallPerDay:   [6, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Telefonkonferenzen je Handelstag höchstens (Werte mit eingereichter Spielerfrage immer)', unit: 'Konferenzen', min: 0, max: 60 }],
  npcCallQuestions:[true, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Aktionäre dürfen vorab eine Frage einreichen (Thema oder freier Text, geprüft; je Konferenz wird eine gezogen)' }],
  npcCallAskMinPct:[0, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Spielerfrage ab einem Anteil an den Aktien von (0 = jede Position)', unit: '%', min: 0, max: 10 }],
  npcCallKeep:     [4, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Telefonkonferenzen im Archiv je Firma', unit: 'Konferenzen', min: 1, max: 12 }],
  npcCallLlm:      [true, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Telefonkonferenz: Antworten vom Sprachmodell formulieren lassen (sonst Vorlage) – braucht die KI-Auswertung' }],
  npcCallPerHour:  [10, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Telefonkonferenz: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 200 }],
  npcDeals:        [true, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: "Directors' Dealings: Vorstände und Aufsichtsräte kaufen und verkaufen eigene Aktien (veröffentlicht, nicht im Orderbuch)" }],
  npcDealsPerQ:    [0.8, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: "Directors' Dealings je Firma und Quartal (Erwartungswert, ohne Folgekäufe)", unit: 'Geschäfte', min: 0, max: 10 }],
  npcDealsBlackout:[10, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: "Directors' Dealings: Handelssperre vor den Zahlen (höchstens ein halbes Quartal)", unit: 'Handelstage', min: 0, max: 63 }],
  npcDealsAcc:     [62, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: "Directors' Dealings: Richtung informierter Geschäfte stimmt mit dem inneren Wert überein", unit: '%', min: 50, max: 100 }],
  npcDealsNoiseSell:[45, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: "Directors' Dealings: Anteil der Verkäufe aus privaten Gründen (ohne Information)", unit: '%', min: 0, max: 100 }],
  npcDealsNudge:   [0.3, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: "Directors' Dealings: Kursreaktion auf einen Kauf (Häufung 1,5-fach, Verkauf ein Drittel nach unten; vorübergehend)", unit: '%', min: 0, max: 3 }],
  npcDealsNudgeCap:[1, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: "Directors' Dealings: Kursreaktion je Firma und Quartal höchstens", unit: '%', min: 0, max: 5 }],
  npcShort:        [true, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Leerverkäufer-Studien: erfundene Häuser greifen selten eine Firma an (Wahrheit verborgen, Auflösung mit den Zahlen)' }],
  npcShortPerYear: [3, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Leerverkäufer-Studien im ganzen Markt (Erwartungswert)', unit: 'je Spieljahr', min: 0, max: 50 }],
  npcShortMax:     [2, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Leerverkäufer-Studien: höchstens gleichzeitig offen', unit: 'Studien', min: 0, max: 10 }],
  npcShortDrop:    [6, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Leerverkäufer-Studie: Kursabschlag bei Veröffentlichung (0,8- bis 1,2-fach, bis zur Auflösung eingepreist)', unit: '%', min: 0, max: 30 }],
  npcShortCeo:     [40, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Leerverkäufer-Studie bestätigt: Chance auf einen Vorstandswechsel', unit: '%', min: 0, max: 100 }],
  npcShortLlm:     [true, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Leerverkäufer-Studie: Zusammenfassung vom Sprachmodell formulieren lassen (sonst Vorlage)' }],
  npcShortPerHour: [6, { group: 'Unternehmen: Konferenz, Insider & Leerverkäufer', label: 'Leerverkäufer-Studie: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 100 }],
  // Umbau-Fortschritt, Aktivisten, Vorstandszeugnis (npcstrat.js, npcactivist.js, npcreview.js; BALANCING.md Abschnitt 45)
  npcUmbauTrack:   [true, { group: 'Unternehmen: Strategie & Vorstand', label: 'Umbau-Fortschritt: Zwischenmeldungen (Sonderaufwand gebucht, erste Wirkung) als Ad-hoc-Mitteilung und in der Chronik' }],
  npcActivists:    [true, { group: 'Unternehmen: Strategie & Vorstand', label: 'Aktivistische Großaktionäre bei schwachen oder günstigen NPC-Firmen' }],
  npcActPerYear:   [3, { group: 'Unternehmen: Strategie & Vorstand', label: 'Aktivisten: neue Kampagnen im ganzen Markt (Erwartungswert)', unit: 'je Spieljahr', min: 0, max: 50 }],
  npcActMax:       [2, { group: 'Unternehmen: Strategie & Vorstand', label: 'Aktivisten: höchstens gleichzeitig laufende Kampagnen', unit: 'Kampagnen', min: 0, max: 10 }],
  npcActStakeMin:  [3, { group: 'Unternehmen: Strategie & Vorstand', label: 'Aktivisten: gemeldeter Anteil mindestens', unit: '%', min: 0.5, max: 20 }],
  npcActStakeMax:  [8, { group: 'Unternehmen: Strategie & Vorstand', label: 'Aktivisten: gemeldeter Anteil höchstens', unit: '%', min: 0.5, max: 25 }],
  npcActPriceReact:[2, { group: 'Unternehmen: Strategie & Vorstand', label: 'Aktivisten: einmalige Kursreaktion beim Einstieg (innerer Wert; nach Scheitern beim Ausstieg die Hälfte zurück)', unit: '%', min: 0, max: 10 }],
  npcActVoteK:     [4, { group: 'Unternehmen: Strategie & Vorstand', label: 'Aktivisten: Stimmgewicht des Anteils auf der Hauptversammlung (Anteil × Faktor als Anteil der Fondsstimmen)', unit: '×', min: 0, max: 10 }],
  npcActPressureQ: [1, { group: 'Unternehmen: Strategie & Vorstand', label: 'Aktivisten ohne Hauptversammlung: Entscheidung des Vorstands nach', unit: 'Quartale', min: 0.25, max: 4 }],
  npcActPressureChance: [35, { group: 'Unternehmen: Strategie & Vorstand', label: 'Aktivisten ohne Hauptversammlung: Chance, dass der Vorstand nachgibt (mit Sperrfrist der Strategie)', unit: '%', min: 0, max: 100 }],
  npcActWinReact:  [1.5, { group: 'Unternehmen: Strategie & Vorstand', label: 'Aktivisten: einmalige Kursreaktion, wenn der Fonds sich durchsetzt (innerer Wert; 0 = keine)', unit: '%', min: 0, max: 10 }],
  npcActExitDays:  [10, { group: 'Unternehmen: Strategie & Vorstand', label: 'Aktivisten: Ausstieg nach Erfolg oder Scheitern nach', unit: 'Handelstage', min: 0, max: 120 }],
  // Aktionärskampagnen der Spieler und Bieterkampf bei Übernahmen (playeractivist.js, corporate.js; BALANCING.md Abschnitt 50)
  pAct:            [true, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Aktionärskampagnen von Spielern und Clans bei NPC-Firmen (Umbau, mehr Dividende, Vorstandswechsel, Verkauf)' }],
  pActMinPct:      [3, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Kampagne starten ab einem Anteil (Clan: Bestände aller Mitglieder zusammen)', unit: '%', min: 0.1, max: 50 }],
  pActMinValue:    [1_000_000, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Ersatzweise ab einem Kurswert (0 = nur der Anteil zählt)', unit: '€', min: 0, max: 1e12 }],
  pActFee:         [25_000, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Kampagnenkosten beim Start (Senke, nicht erstattet)', unit: '€', min: 0, max: 1e9 }],
  pActCooldownDays:[63, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Wartezeit nach dem Ende einer Kampagne (je Spieler und je Clan)', unit: 'Handelstage', min: 0, max: 1000 }],
  pActBoardDays:   [20, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Antwort des Vorstands (ohne Hauptversammlung, immer beim Verkauf) nach', unit: 'Handelstage', min: 1, max: 250 }],
  pActBaseChance:  [10, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Grundchance, dass der Vorstand nachgibt (dazu Unterstützung, Passung der Forderung, Schwäche der Firma; höchstens 85 %)', unit: '%', min: 0, max: 100 }],
  pActFullPct:     [10, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Unterstützung zählt voll ab einem Anteil (Initiatoren und Zusagen abzüglich Gegenstimmen)', unit: '%', min: 1, max: 100 }],
  bidWar:          [true, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Bieterkampf: Gegenangebot eines zweiten Bieters bei Übernahmeangeboten für NPC-Firmen' }],
  bidWarChance:    [12, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Chance auf ein Gegenangebot je Übernahmeangebot (freundlich; Verkaufsprozess doppelt)', unit: '%', min: 0, max: 100 }],
  bidWarHostileK:  [2, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Faktor auf die Chance bei feindlichen Angeboten (weißer Ritter)', unit: '×', min: 0, max: 5 }],
  bidWarStepMin:   [5, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Gegenangebot liegt über dem ersten Angebot mindestens', unit: '%', min: 1, max: 50 }],
  bidWarStepMax:   [12, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Gegenangebot liegt über dem ersten Angebot höchstens', unit: '%', min: 1, max: 60 }],
  bidWarRaiseChance:[50, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Chance, dass der erste Bieter einmal nachbessert (nach Stärke als Käufer 0,5- bis 1,4-fach)', unit: '%', min: 0, max: 100 }],
  bidWarExtendDays:[5, { group: 'Unternehmen: Aktivismus & Bieterkampf', label: 'Annahmefrist nach dem Gegenangebot mindestens noch', unit: 'Handelstage', min: 0, max: 30 }],
  npcReview:       [true, { group: 'Unternehmen: Strategie & Vorstand', label: 'Vorstandszeugnis je NPC-Firma zum Saisonende (Schulnote 1–6)' }],
  factCards:       [true, { group: 'Unternehmen: Strategie & Vorstand', label: 'Firmen-Steckbrief: kompakte Karte je NPC-Firma (Phase, Strategie, Vorstand, Umbau, Aktivist, Prognose, nächste Termine) in Watchlist, Porträt und als Einblendung an Kürzeln' }],
  npcReviewLlm:    [true, { group: 'Unternehmen: Strategie & Vorstand', label: 'Vorstandszeugnis: Text vom Sprachmodell formulieren lassen (sonst Vorlage) – braucht die KI-Auswertung' }],
  npcReviewPerHour:[10, { group: 'Unternehmen: Strategie & Vorstand', label: 'Vorstandszeugnis: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 200 }],
  // Spieler & Saison
  registrationOpen:[true, { group: 'Spieler & Saison', label: 'Registrierung offen' }],
  invitesEnabled:  [process.env.INVITES !== 'off', { group: 'Spieler & Saison', label: 'Einladungen aktiv (persönlicher Link, QR-Code, Einladung per E-Mail)' }],
  inviteOnly:      [process.env.INVITE_ONLY === 'true', { group: 'Spieler & Saison', label: 'Registrierung nur mit Einladung (Einladungscode ist Pflicht)' }],
  inviteDailyLimit:[num('INVITE_DAILY_LIMIT', 5), { group: 'Spieler & Saison', label: 'Einladungsmails je Spieler und Tag', unit: 'Mails', min: 0, max: 50 }],
  battleCash:      [num('BATTLE_CASH', 50_000), { group: 'Spieler & Saison', label: 'Startkapital Battle-Depot', unit: '€', min: 1000, max: 10_000_000 }],
  // Battle-Uhr und Wochenend-Modi (battles.js, battleclock.js, battleweekend.js)
  battlePauseClosed: [true, { group: 'Battles', label: 'Battle-Uhr hält an, solange nicht gehandelt werden kann (nachts, Wochenende ohne Wochenendhandel); Krypto-Battles laufen durchgehend' }],
  battleWkLock:    ['20:00', { group: 'Battles', label: 'Montags-Tipp und Wochenend-Portfolio: Abgabeschluss am Vorabend des Handelstags', unit: 'Uhrzeit', pattern: /^\d{2}:\d{2}$/ }],
  battleWkPfEval:  ['12:00', { group: 'Battles', label: 'Wochenend-Portfolio: Wertung am Handelstag um', unit: 'Uhrzeit', pattern: /^\d{2}:\d{2}$/ }],
  // Eigene Bilder (images.js): Avatare und Firmenlogos
  imgEnabled:      [true, { group: 'Eigene Bilder', label: 'Spieler dürfen eigene Bilder hochladen (Avatar, Firmenlogo für Gründer)' }],
  imgAvatarReview: [false, { group: 'Eigene Bilder', label: 'Avatare erst nach Freigabe sichtbar (Firmenlogos brauchen immer eine Freigabe)' }],
  imgChangeHours:  [24, { group: 'Eigene Bilder', label: 'Bildwechsel höchstens alle … Stunden (je Bildart, 0 = ohne Pause)', unit: 'h', min: 0, max: 720 }],
  imgDailyMax:     [6, { group: 'Eigene Bilder', label: 'Uploads je Spieler und Tag (Kontingent)', unit: 'Bilder', min: 1, max: 50 }],
  imgQueueMax:     [200, { group: 'Eigene Bilder', label: 'Höchstens so viele Bilder gleichzeitig in der Warteschlange', unit: 'Bilder', min: 10, max: 5000 }],
  minTradesRanked: [5, { group: 'Spieler & Saison', label: 'Mindest-Trades für die Wertung', unit: 'Trades', min: 0, max: 1000 }],
  // Wertungsrendite (riskscore.js): Rendite minus Faktor × (Schwankung − Freibetrag); Saisonrang, Liga und Karriere
  scoreRiskK:      [3, { group: 'Spieler & Saison', label: 'Wertung: Faktor des Schwankungsabzugs (0 = Wertung nach reiner Rendite)', unit: 'Faktor', min: 0, max: 10 }],
  scoreFreeVol:    [1.25, { group: 'Spieler & Saison', label: 'Wertung: freie Tagesschwankung ohne Abzug (Freibetrag = Wert × Wurzel der Handelstage)', unit: '% je Tag', min: 0, max: 20 }],
  leagueSize:      [30, { group: 'Spieler & Saison', label: 'Spieler je Ligagruppe', unit: 'Spieler', min: 5, max: 200 }],
  motd:            ['Willkommen bei WiBoSim – viel Erfolg an der Börse!', { group: 'Spieler & Saison', label: 'Begrüßungstext', maxLen: 300 }],
  // Clans & Fonds
  clanMaxMembers:  [12, { group: 'Clans & Fonds', label: 'Max. Mitglieder je Clan', unit: 'Spieler', min: 2, max: 50 }],
  fundFeeRate:     [0, { group: 'Clans & Fonds', label: 'Verwaltungsgebühr Clan-Fonds p. a. (an den Fondsmanager)', unit: 'Anteil', min: 0, max: 0.05 }],
  fundMaxInvest:   [0, { group: 'Clans & Fonds', label: 'Max. Fondsanlage je Spieler (0 = unbegrenzt)', unit: '€', min: 0, max: 100_000_000 }],
  fundMinInvest:   [100, { group: 'Clans & Fonds', label: 'Mindestbetrag je Einzahlung', unit: '€', min: 1, max: 1_000_000 }],
  // Mandat, Erfolgsgebühr, Zugriff, Vorlaufhandel (clubs.js, BALANCING.md Abschnitt 40)
  fundPerfFee:     [10, { group: 'Clans & Fonds', label: 'Erfolgsgebühr: Anteil am Fondsgewinn der Saison für die handelnden Manager (0 = aus)', unit: '%', min: 0, max: 30 }],
  fundPerfFeeCap:  [5000, { group: 'Clans & Fonds', label: 'Erfolgsgebühr: höchstens so viel je Saison und Fonds', unit: '€', min: 0, max: 1_000_000 }],
  fundMaxPosPct:   [25, { group: 'Clans & Fonds', label: 'Mandat: größte Einzelposition in Prozent des Fondsvermögens (gilt für Dividende und Wachstum; „Absicherung“: zwei Drittel davon; „frei“ ohne Grenze)', unit: '%', min: 5, max: 100 }],
  fundManagersMax: [3, { group: 'Clans & Fonds', label: 'Höchstens so viele benannte Fondsmanager neben der Clanleitung', unit: 'Spieler', min: 0, max: 10 }],
  fundFrontMin:    [30, { group: 'Clans & Fonds', label: 'Vorlaufhandel: eigener Handel eines Managers im selben Wert und in dieselbe Richtung so kurz vor einer Fondsorder wird gemeldet (Handelsminuten; 0 = aus)', unit: 'min', min: 0, max: 600 }],
  // Abstimmungen im Clan-Fonds (clubs.js, BALANCING.md Abschnitt 55)
  fundVoteTradePct:   [20, { group: 'Clans & Fonds', label: 'Große Fondsorder: Orders über diesem Anteil am Fondsvermögen brauchen eine angenommene Abstimmung der Anleger; Käufe desselben Werts am selben Handelstag zählen zusammen (nur wenn andere Anleger Anteile halten; 0 = aus)', unit: '%', min: 0, max: 100 }],
  fundVoteQuorum:     [50, { group: 'Clans & Fonds', label: 'Abstimmung im Fonds: so viel Prozent der Anteile müssen abgestimmt haben (Quorum)', unit: '%', min: 1, max: 100 }],
  fundVoteHours:      [24, { group: 'Clans & Fonds', label: 'Abstimmung im Fonds: Laufzeit in Spielstunden (Zeitraffer: Anteil am Handelstag)', unit: 'h', min: 1, max: 168 }],
  fundVoteCooldownH:  [12, { group: 'Clans & Fonds', label: 'Abstimmung im Fonds: Wartezeit nach dem Ende, bevor dieselbe Art neu gestartet werden kann', unit: 'h', min: 0, max: 168 }],
  fundVoteMinStakePct: [10, { group: 'Clans & Fonds', label: 'Misstrauensvotum: Mindestanteil an den Fondsanteilen für den Antrag', unit: '%', min: 0, max: 100 }],
  // Turniere
  tournamentWeekly:      [false, { group: 'Turniere', label: 'Wöchentliches Turnier automatisch anlegen' }],
  tournamentWeeklySize:  [8, { group: 'Turniere', label: 'Teilnehmer Wochenturnier (4, 8 oder 16)', unit: 'Spieler', min: 4, max: 16 }],
  tournamentWeeklyMode:  ['arena', { group: 'Turniere', label: 'Battle-Modus Wochenturnier', enum: Object.fromEntries(Object.entries(BATTLE_MODES).filter(([, v]) => !v.weekend).map(([k, v]) => [k, v.name])) }],
  tournamentWeeklyRoundMin: [240, { group: 'Turniere', label: 'Rundendauer Wochenturnier (nächste erlaubte Battle-Dauer)', unit: 'min', min: 5, max: 10_080 }],
  tournamentSignupHours: [24, { group: 'Turniere', label: 'Anmeldefrist Wochenturnier', unit: 'Std.', min: 0.1, max: 168 }],
  tournamentWinXp:       [300, { group: 'Turniere', label: 'XP für den Turniersieg (Finalist: die Hälfte)', unit: 'XP', min: 0, max: 10_000 }],
  polEveningVotes: [true, { group: 'Politik', label: 'Parlamentsabstimmungen enden abends um 20 Uhr (Echtzeit)' }],
  analysesEnabled: [true, { group: 'Analysen & Tippspiel', label: 'Spieler veröffentlichen Analysen mit Trefferquote' }],
  analysisDays:    [5, { group: 'Analysen & Tippspiel', label: 'Zeithorizont einer Analyse', unit: 'Handelstage', min: 1, max: 60 }],
  analysisMinTargetPct: [3, { group: 'Analysen & Tippspiel', label: 'Kursziel mindestens so weit vom Kurs entfernt (bei unruhigen Werten mehr: halbe erwartete Bewegung im Zeithorizont)', unit: '%', min: 0, max: 30 }],
  analysisXpWeek:  [60, { group: 'Analysen & Tippspiel', label: 'Erfahrungspunkte aus Analysen höchstens je Woche', unit: 'XP', min: 0, max: 10_000 }],
  predictDayRound: [true, { group: 'Analysen & Tippspiel', label: 'Tippspiel: zusätzliche Runde tagsüber (ab Eröffnung bis Handelsschluss, z. B. Zahlen und Zinsentscheid)' }],
  weekendCrypto:   [true, { group: 'Märkte', label: 'Krypto-Ereignisse am Wochenende' }],
  weekendCryptoScale: [process.env.NODE_ENV === 'test' ? 1 : 0.35, { group: 'Märkte', label: 'Krypto: Stärke der Wochenend-Ereignisse (Anteil der Krypto-Ereignisse)', unit: 'Faktor', min: 0, max: 2 }],
  weekendCryptoPace: [process.env.NODE_ENV === 'test' ? 1 : 0.5, { group: 'Märkte', label: 'Krypto: Drift und Rauschen an handelsfreien Tagen (Anteil der Nachtbewegung)', unit: 'Anteil', min: 0, max: 1 }],
  cryptoEventScale: [process.env.NODE_ENV === 'test' ? 1 : 0.5, { group: 'Märkte', label: 'Krypto: Stärke der Krypto-Ereignisse (1 = volle Katalogstärke)', unit: 'Faktor', min: 0, max: 2 }],
  cryptoHypeCap:   [process.env.NODE_ENV === 'test' ? 0 : 0.12, { group: 'Märkte', label: 'Krypto: höchster Hype-Schub je Tag aus Ereignissen und Nachrichten (gleitend, log.; 0 = aus)', unit: 'Anteil', min: 0, max: 1 }],
  cryptoHypeVol:   [process.env.NODE_ENV === 'test' ? 8 : 4, { group: 'Märkte', label: 'Krypto: Unruhe nach einem Hype-Schub (Varianzaufschlag je Einheit Schubgröße)', unit: 'Faktor', min: 0, max: 10 }],
  cryptoDriftSd:   [process.env.NODE_ENV === 'test' ? 0.35 : 0.2, { group: 'Märkte', label: 'Krypto: Stärke der langsamen Stimmungsdrift', unit: 'Anteil', min: 0, max: 1 }],
  cryptoImpactScale: [process.env.NODE_ENV === 'test' ? 1 : 0.45, { group: 'Märkte', label: 'Krypto: Kursimpuls je Order im Verhältnis zu den Aktien (kleiner = ruhigere Minutenkerzen, kürzere Dochte)', unit: 'Faktor', min: 0, max: 2 }],
  cryptoSpreadScale: [process.env.NODE_ENV === 'test' ? 1 : 0.5, { group: 'Märkte', label: 'Krypto: Spanne des Market Makers im Verhältnis zur Regel für Aktien (kleiner = weniger Geld/Brief-Springen in den Minutenkerzen)', unit: 'Faktor', min: 0.2, max: 2 }],
  predictEnabled:  [true, { group: 'Analysen & Tippspiel', label: 'Prognose-Tippspiel (Tipps nach Handelsschluss für den nächsten Handelstag)' }],
  agmEnabled:      [true, { group: 'Hauptversammlungen', label: 'Hauptversammlungen (einmal je Aktie und Saison, Abstimmung abends/am Wochenende)' }],
  agmSpecialDivPerYear: [1, { group: 'Hauptversammlungen', label: 'Sonderdividende auf der Tagesordnung: im Mittel so oft je Aktie und Spieljahr (auf die Saisonlänge umgerechnet; 0,5–1,5 % des Kurses)', unit: 'je Jahr', min: 0, max: 4 }],
  agmMaxOpen:      [4, { group: 'Hauptversammlungen', label: 'Höchstens gleichzeitig laufende Hauptversammlungen', unit: 'HV', min: 1, max: 20 }],
  agmFundWeight:   [1.5, { group: 'Hauptversammlungen', label: 'Stimmen der Fonds im Verhältnis zu allen Spielerstimmen', unit: '×', min: 0, max: 20 }],
  // Spieltiefe Runde 2, Teil B (agmsocial.js, BALANCING.md Abschn. 41)
  agmProxies:      [true, { group: 'Hauptversammlungen', label: 'Stimmrechtsvollmachten (für eine Versammlung oder bis auf Widerruf, an Mitspieler, eigenen Clan oder Aktionärsvereinigung)' }],
  agmAvwShare:     [0.15, { group: 'Hauptversammlungen', label: 'Aktionärsvereinigung Wiborien: Stimmen der vertretenen Kleinaktionäre im Verhältnis zu den Fondsstimmen (zusätzlich alle Vollmachten an sie)', unit: '×', min: 0, max: 2 }],
  agmCounter:      [true, { group: 'Hauptversammlungen', label: 'Gegenanträge (andere Sonderdividende, Entlastung verweigern, Gegenkandidat für den Aufsichtsrat)' }],
  agmCmMinPct:     [0.5, { group: 'Hauptversammlungen', label: 'Gegenanträge ab Anteil an den Aktien (Hauptdepot) …', unit: '%', min: 0.01, max: 10 }],
  agmCmMinValue:   [10_000, { group: 'Hauptversammlungen', label: '… oder ab Kurswert im Hauptdepot', unit: '€', min: 0, max: 10_000_000 }],
  agmCmMax:        [3, { group: 'Hauptversammlungen', label: 'Höchstens Gegenanträge je Versammlung', unit: 'Anträge', min: 1, max: 10 }],
  agmCmDivRange:   [50, { group: 'Hauptversammlungen', label: 'Gegenantrag zur Sonderdividende: höchstens so weit vom Vorschlag des Vorstands (nach oben zusätzlich durch die Ausschüttungsfähigkeit begrenzt)', unit: '%', min: 10, max: 100 }],
  agmCmDischargeHit: [1, { group: 'Hauptversammlungen', label: 'Verweigerte Entlastung (Gegenantrag, Aktien ohne Spielerfirma): Abschlag auf den inneren Wert', unit: '%', min: 0, max: 5 }],
  agmPacts:        [true, { group: 'Hauptversammlungen', label: 'Bindende Stimmpakte mit Kaution' }],
  agmPactKautionPct: [5, { group: 'Hauptversammlungen', label: 'Kaution je Mitglied: Anteil am Kurswert der zugesagten Stimmen', unit: '%', min: 1, max: 50 }],
  agmPactKautionMin: [250, { group: 'Hauptversammlungen', label: 'Kaution mindestens', unit: '€', min: 0, max: 100_000 }],
  agmPactForfeitShare: [50, { group: 'Hauptversammlungen', label: 'Verfallene Kaution: Anteil für die treuen Mitglieder (je höchstens ihre eigene Kaution; Rest an den Anlegerschutzfonds)', unit: '%', min: 0, max: 100 }],
  agmPactDisclosePct: [3, { group: 'Hauptversammlungen', label: 'Stimmpakte öffentlich nennen ab Anteil an den Stimmen des Punkts', unit: '%', min: 0, max: 50 }],
  agmPactMaxMembers: [8, { group: 'Hauptversammlungen', label: 'Höchstens Mitglieder je Stimmpakt', unit: 'Spieler', min: 2, max: 50 }],
  ipoEnabled:      [process.env.IPO !== 'off', { group: 'Börsengänge', label: 'Neue Unternehmen gehen während der Saison an die Börse' }],
  ipoEveryDays:    [num('IPO_EVERY_DAYS', 20), { group: 'Börsengänge', label: 'Ein Börsengang etwa alle', unit: 'Handelstage', min: 0, max: 100 }],
  ipoSignupDays:   [2, { group: 'Börsengänge', label: 'Zeichnungsfrist', unit: 'Handelstage', min: 1, max: 10 }],
  ipoMaxPct:       [10, { group: 'Börsengänge', label: 'Zeichnen: alle offenen Zeichnungen einer Person zusammen höchstens (100 = keine Grenze)', unit: '% des Depotwerts', min: 1, max: 100 }],
  ipoMaxStocks:    [num('IPO_MAX_STOCKS', 72), { group: 'Börsengänge', label: 'Höchstzahl Aktien insgesamt', unit: 'Aktien', min: 10, max: 100 }],
  ipoFromNews:     [true, { group: 'Börsengänge', label: 'Echte Meldungen über Börsengänge lösen einen fiktiven Börsengang derselben Branche aus' }],
  ipoTargetStocks: [num('IPO_TARGET_STOCKS', 60), { group: 'Börsengänge', label: 'Ziel-Anzahl gelisteter Aktien (darunter kommen Börsengänge häufiger, z. B. nach einem Börsenrückzug, darüber seltener; 0 = ohne Ziel)', unit: 'Aktien', min: 0, max: 100 }],
  // Abspaltung (spinoff.js) und Fusion per Aktientausch (merger.js); in Tests nur auf Anforderung
  spinoffEnabled:    [process.env.NODE_ENV !== 'test', { group: 'Abspaltung & Fusion', label: 'Konzerne spalten Sparten als eigene Aktiengesellschaft ab (Abspaltung)' }],
  spinoffEveryDays:  [40, { group: 'Abspaltung & Fusion', label: 'Eine Abspaltung etwa alle (0 = nie)', unit: 'Handelstage', min: 0, max: 500 }],
  spinoffNoticeDays: [3, { group: 'Abspaltung & Fusion', label: 'Stichtag der Abspaltung nach der Ankündigung', unit: 'Handelstage', min: 1, max: 20 }],
  mergerEnabled:     [process.env.NODE_ENV !== 'test', { group: 'Abspaltung & Fusion', label: 'Unternehmen fusionieren per Aktientausch (Fusion)' }],
  mergerEveryDays:   [100, { group: 'Abspaltung & Fusion', label: 'Eine Fusion etwa alle (0 = nie)', unit: 'Handelstage', min: 0, max: 500 }],
  mergerDays:        [6, { group: 'Abspaltung & Fusion', label: 'Dauer von der Ankündigung bis zum Vollzug (Hauptversammlung zur Hälfte)', unit: 'Handelstage', min: 2, max: 30 }],
  mergerFailProb:    [0.15, { group: 'Abspaltung & Fusion', label: 'Wahrscheinlichkeit, dass eine Fusion scheitert (Hauptversammlung oder Kartellamt)', unit: 'Anteil', min: 0, max: 0.9 }],
  // Produkte & Forschung der Computerfirmen (npcproducts.js) und Firmenmeldungen aus echten Nachrichten (npcrss.js); in Tests nur auf Anforderung
  npcProducts:        [process.env.NODE_ENV !== 'test', { group: 'Unternehmen: Produkte, Zukäufe & Meldungen', label: 'Computerfirmen bringen Produkte heraus, forschen, warten auf Genehmigungen, gewinnen und verlieren Aufträge (angekündigte Termine im Kalender)' }],
  npcProductsPerYear: [1.5, { group: 'Unternehmen: Produkte, Zukäufe & Meldungen', label: 'Produktereignisse je Firma und Spieljahr im Mittel (Strategie und Lebensphase verschieben das)', unit: 'je Firma', min: 0, max: 12 }],
  npcRssEvents:       [process.env.NODE_ENV !== 'test', { group: 'Unternehmen: Produkte, Zukäufe & Meldungen', label: 'Echte Meldungen über einzelne Unternehmen (Produktstart, Chefwechsel, Umbau, Gewinnwarnung, Zukauf, Rückruf, Großauftrag) werden bei einer fiktiven Firma derselben Branche nachgespielt' }],
  npcRssPerDay:       [2, { group: 'Unternehmen: Produkte, Zukäufe & Meldungen', label: 'Höchstens so viele Firmenmeldungen aus echten Nachrichten je Handelstag', unit: 'Meldungen', min: 0, max: 20 }],
  npcRssCoolFirmH:    [24, { group: 'Unternehmen: Produkte, Zukäufe & Meldungen', label: 'Sperrfrist je Firma nach einer Firmenmeldung aus echten Nachrichten', unit: 'Stunden', min: 0, max: 720 }],
  npcRssCoolKindH:    [168, { group: 'Unternehmen: Produkte, Zukäufe & Meldungen', label: 'Sperrfrist je Firma und Art (z. B. zweiter Rückruf derselben Firma)', unit: 'Stunden', min: 0, max: 2160 }],
  npcRssTakeoverDays: [63, { group: 'Unternehmen: Produkte, Zukäufe & Meldungen', label: 'Übernahmeangebot aus einer echten Zukaufsmeldung höchstens alle (0 = nie)', unit: 'Handelstage', min: 0, max: 500 }],
  npcRssLlm:          [true, { group: 'Unternehmen: Produkte, Zukäufe & Meldungen', label: 'Sprachmodell prüft unsichere Schlagzeilen über Unternehmen (zweite Stufe nach den Wortregeln); aus = nur sichere Regeltreffer' }],
  npcRssLlmVerify:    [true, { group: 'Unternehmen: Produkte, Zukäufe & Meldungen', label: 'Sprachmodell prüft auch sichere Regeltreffer gegen (Veto nur bei hoher Sicherheit des Modells)' }],
  npcRssLlmPerHour:   [20, { group: 'Unternehmen: Produkte, Zukäufe & Meldungen', label: 'Höchstens so viele Prüfungen von Firmenmeldungen durch das Sprachmodell je Stunde (0 = aus)', unit: 'Anfragen', min: 0, max: 500 }],
  // Rückzug von der Börse (delist.js); in Tests ohne Zufall, damit Sanierung und Übernahme vorhersagbar bleiben
  npcDistress:          [true, { group: 'Börsenrückzug', label: 'Computerfirmen mit schwacher Note können in Zahlungsschwierigkeiten geraten (Vorwarnung, dann Rettung oder Insolvenz)' }],
  npcDistressEveryDays: [process.env.NODE_ENV === 'test' ? 0 : 300, { group: 'Börsenrückzug', label: 'Zahlungsschwierigkeiten: im Mittel eine Computerfirma alle (0 = nie)', unit: 'Handelstage', min: 0, max: 5000 }],
  npcDistressDays:      [25, { group: 'Börsenrückzug', label: 'Zahlungsschwierigkeiten: von der Vorwarnung bis zur Entscheidung der Gläubiger', unit: 'Handelstage', min: 3, max: 120 }],
  npcDistressFail:      [50, { group: 'Börsenrückzug', label: 'Zahlungsschwierigkeiten: Chance auf eine Insolvenz (sonst Rettung; steht in der Meldung und im Kurs)', unit: '%', min: 0, max: 95 }],
  delistInsolvency:     [true, { group: 'Börsenrückzug', label: 'Insolvenz kann zur Abwicklung und zum Rückzug von der Börse führen (sonst immer Sanierung)' }],
  delistMinRecovery:    [0.22, { group: 'Börsenrückzug', label: 'Abwicklung, wenn der Restwert der Anleihen höchstens so hoch ist (Vermögen deckt die Schulden kaum)', unit: 'Anteil', min: 0, max: 0.5 }],
  delistRepeatQuarters: [4, { group: 'Börsenrückzug', label: 'Abwicklung bei erneuter Insolvenz innerhalb von (0 = aus)', unit: 'Quartalen', min: 0, max: 20 }],
  delistInsolvencyProb: [num('DELIST_PROB', process.env.NODE_ENV === 'test' ? 0 : 0.15), { group: 'Börsenrückzug', label: 'Sonst: Wahrscheinlichkeit, dass die Gläubiger eine Sanierung ablehnen', unit: 'Anteil', min: 0, max: 1 }],
  creditDefaultScale:   [process.env.NODE_ENV === 'test' ? 0 : 1, { group: 'Börsenrückzug', label: 'Ausfallrisiko im Hochzinsbereich (BB+ bis B−) als Faktor auf die Ausfallquote je Note (0 = Ausfall erst ab CCC+)', unit: '×', min: 0, max: 5 }],
  delistTakeover:       [process.env.NODE_ENV !== 'test', { group: 'Börsenrückzug', label: 'Squeeze-out: Nach einer Übernahme mit sehr hoher Annahmequote werden die restlichen Aktionäre abgefunden und die Aktie von der Börse genommen' }],
  squeezeOutPct:        [90, { group: 'Börsenrückzug', label: 'Squeeze-out ab Anteil des Bieters nach dem Angebot', unit: '%', min: 75, max: 100 }],
  squeezeOutPlayer:     [true, { group: 'Börsenrückzug', label: 'Squeeze-out durch Spieler: Wer nach dem eigenen Pflichtangebot den Squeeze-out-Anteil im Hauptdepot hält, darf die übrigen Aktionäre abfinden und die Aktie von der Börse nehmen' }],
  squeezeOutWaitDays:   [2, { group: 'Börsenrückzug', label: 'Squeeze-out durch Spieler frühestens nach dem Ende des Angebots', unit: 'Handelstage', min: 0, max: 60 }],
  squeezeOutAvgDays:    [0, { group: 'Börsenrückzug', label: 'Squeeze-out durch Spieler: Abfindung mindestens Durchschnittskurs dieser Handelstage (0 = etwa 3 Monate)', unit: 'Handelstage', min: 0, max: 250 }],
  squeezeOutSeasonGuardDays: [2, { group: 'Börsenrückzug', label: 'Kein Squeeze-out durch Spieler in den letzten Tagen der Saison', unit: 'Tage', min: 0, max: 30 }],
  // Aktiensplit und Zusammenlegung (splits.js); in Tests ohne Zufall
  splitsEnabled:        [true, { group: 'Aktiensplit', label: 'Unternehmen mit sehr hohem Kurs teilen ihre Aktien (Split), Pennystocks legen sie zusammen' }],
  splitThreshold:       [400, { group: 'Aktiensplit', label: 'Split möglich, wenn der Schlusskurs über dieser Schwelle liegt', unit: '€', min: 50, max: 100_000 }],
  splitRunUp:           [2, { group: 'Aktiensplit', label: 'Split auch möglich, wenn sich der Kurs seit Börsengang bzw. letztem Split um diesen Faktor vervielfacht hat (0 = nur Schwelle)', unit: '×', min: 0, max: 20 }],
  splitMinPrice:        [50, { group: 'Aktiensplit', label: 'Dafür nötiger Mindestkurs (kleine Kurse werden nicht geteilt)', unit: '€', min: 0, max: 10_000 }],
  splitDays:            [5, { group: 'Aktiensplit', label: 'Dafür nötige Handelstage in Folge über der Schwelle (bzw. unter der Pennystock-Grenze)', unit: 'Handelstage', min: 1, max: 60 }],
  splitProb:            [num('SPLIT_PROB', process.env.NODE_ENV === 'test' ? 0 : 0.3), { group: 'Aktiensplit', label: 'Wahrscheinlichkeit einer Ankündigung je Handelstag, sobald die Bedingung erfüllt ist', unit: 'Anteil', min: 0, max: 1 }],
  splitLeadDays:        [3, { group: 'Aktiensplit', label: 'Zeit zwischen Ankündigung und Wirksamkeit (wirksam immer zum Handelsbeginn)', unit: 'Handelstage', min: 1, max: 20 }],
  splitAnnounceEffect:  [1, { group: 'Aktiensplit', label: 'Kursreaktion auf die Ankündigung (Split positiv, Zusammenlegung negativ; der Split selbst ändert den Wert nicht)', unit: '%', min: 0, max: 5 }],
  reverseSplitBelow:    [1, { group: 'Aktiensplit', label: 'Zusammenlegung, wenn der Schlusskurs unter dieser Grenze liegt (0 = nie)', unit: '€', min: 0, max: 10 }],
  splitNoticeDays:      [5, { group: 'Aktiensplit', label: 'Hinweis im Depot nach einem Split', unit: 'Handelstage', min: 0, max: 30 }],
  markLockDays:    [0, { group: 'Börsengänge', label: 'Sperrzeit, bevor das Logo einer von der Börse genommenen Firma neu vergeben wird (0 = eine Saison)', unit: 'Handelstage', min: 0, max: 365 }],
  // Spielerfirmen (firm.js): Gründung, Börsengang, Vorstand, Fairness-Regeln
  firmEnabled:       [process.env.FIRMS !== 'off', { group: 'Spielerfirmen', label: 'Spieler dürfen eigene Firmen gründen und an die Börse bringen' }],
  firmDescDays:      [5, { group: 'Spielerfirmen', label: 'Beschreibung ändern höchstens alle', unit: 'Handelstage', min: 0, max: 60 }],
  firmMinCapital:    [25_000, { group: 'Spielerfirmen', label: 'Mindestkapital der Gründung (aus dem Depot)', unit: '€', min: 1000, max: 1_000_000 }],
  firmMaxCapitalPct: [50, { group: 'Spielerfirmen', label: 'Höchstens dieser Anteil des Depotwerts darf in die Firma', unit: '%', min: 5, max: 100 }],
  firmScale:         [2000, { group: 'Spielerfirmen', label: 'Maßstab: 1 € Einlage entspricht so vielen € Firmenkapital (Förderkredite und stille Beteiligungen der Gründerbank)', unit: '×', min: 100, max: 100_000 }],
  firmMaxPerSeason:  [3, { group: 'Spielerfirmen', label: 'Höchstens so viele Gründungen je Saison', unit: 'Firmen', min: 0, max: 50 }],
  firmMaxActive:     [12, { group: 'Spielerfirmen', label: 'Höchstens so viele aktive Spielerfirmen gleichzeitig', unit: 'Firmen', min: 0, max: 100 }],
  // Echtzeit: ein Quartal = 63 Handelstage – ein Bericht reicht (Börsengang noch in der ersten Saison möglich)
  firmIpoMinQuarters:[process.env.NODE_ENV === 'test' ? 2 : 1, { group: 'Spielerfirmen', label: 'Börsengang frühestens nach so vielen Quartalen mit Zahlen', unit: 'Quartale', min: 1, max: 12 }],
  firmIpoMinRevenue: [2, { group: 'Spielerfirmen', label: 'Mindestumsatz im letzten Quartal vor dem Börsengang', unit: 'Mio. €', min: 0, max: 1000 }],
  firmLockupDays:    [0, { group: 'Spielerfirmen', label: 'Haltefrist (Lock-up) der Gründer nach dem Börsengang (0 = eine Saison)', unit: 'Handelstage', min: 0, max: 365 }],
  firmWindowDays:    [5, { group: 'Spielerfirmen', label: 'Handelsfenster für Eigengeschäfte nach den Quartalszahlen', unit: 'Handelstage', min: 1, max: 20 }],
  firmDealMaxPct:    [2, { group: 'Spielerfirmen', label: 'Eigengeschäfte je Gründer und Handelsfenster höchstens', unit: '% des Grundkapitals', min: 0.1, max: 10 }],
  firmMaxStakePct:   [75, { group: 'Spielerfirmen', label: 'Gründergruppe hält höchstens (darüber Pflichtabgabe; Rückkauf und Zukauf gesperrt)', unit: '%', min: 50, max: 90 }],
  firmMinJoin:       [5000, { group: 'Spielerfirmen', label: 'Mindesteinlage eines Mitgründers', unit: '€', min: 500, max: 1_000_000 }],
  firmCofounderMax:  [4, { group: 'Spielerfirmen', label: 'Höchstens so viele Mitgründer', unit: 'Spieler', min: 0, max: 10 }],
  // Spielerfirmen, Schritt B (firmgov.js, firmbot.js)
  firmPayMax:        [1000, { group: 'Spielerfirmen', label: 'Vorstandsvergütung je Hauptversammlung höchstens (zusätzlich höchstens 1 % des Eigenkapitals im Maßstab)', unit: '€', min: 0, max: 100_000 }],
  firmInsideEvents:  [true, { group: 'Spielerfirmen', label: 'Insiderinformationen (Großauftrag, Kundenverlust …) mit Ad-hoc-Pflicht' }],
  firmTakeovers:     [true, { group: 'Spielerfirmen', label: 'Notierte Spielerfirmen können Ziel von Übernahmen und Fusionen werden' }],
  firmInsolvency:    [true, { group: 'Spielerfirmen', label: 'Insolvenz notierter Spielerfirmen bei Note C (Abwicklung, Aktionäre gehen leer aus)' }],
  firmLobbyEnabled:  [true, { group: 'Spielerfirmen', label: 'Lobbyarbeit der Spielerfirmen (Lobbyregister im Parlament)' }],
  firmLobbyScandal:  [1, { group: 'Spielerfirmen', label: 'Skandalrisiko der Lobbyarbeit (Faktor, 1 = 12 % je Eintrag)', unit: '×', min: 0, max: 5 }],
  firmRivalMax:      [process.env.NODE_ENV === 'test' ? 0 : 1, { group: 'Spielerfirmen', label: 'Rivalen als Gründer: höchstens so viele Rivalen-Firmen gleichzeitig (0 = aus)', unit: 'Firmen', min: 0, max: 10 }],
  firmRivalChance:   [0.03, { group: 'Spielerfirmen', label: 'Rivalen als Gründer: Chance je Handelstag auf eine Gründung', unit: 'je Tag', min: 0, max: 1 }],
  // Spielerfirmen, Schritt C (firmops.js, firmmarket.js; Regeln in firmrules.js)
  firmCtlEnabled:    [true, { group: 'Spielerfirmen: Steuerung', label: 'Projekte, Krisen, Personal, Standorte, Absicherung, Marke, Staat, Anleihen und Partner für Spielerfirmen' }],
  firmProjMax:       [3, { group: 'Spielerfirmen: Steuerung', label: 'Höchstens so viele Projekte gleichzeitig je Firma', unit: 'Projekte', min: 1, max: 5 }],
  firmCrisisRate:    [process.env.NODE_ENV === 'test' ? 0 : 0.5, { group: 'Spielerfirmen: Steuerung', label: 'Krisen: erwartete Zahl je Firma und Krisentakt (ein Quartal, höchstens 42 Handelstage; höchstens eine gleichzeitig, mindestens 10 Handelstage Abstand)', unit: 'je Krisentakt', min: 0, max: 1 }],
  firmCrisisDays:    [3, { group: 'Spielerfirmen: Steuerung', label: 'Frist für die Reaktion auf eine Krise bzw. für Angebote auf Ausschreibungen', unit: 'Handelstage', min: 1, max: 10 }],
  firmHedgeMaxK:     [1.5, { group: 'Spielerfirmen: Steuerung', label: 'Absicherung höchstens so viel der Bezugsgröße je Instrument (1 = genau der eigene Bedarf)', unit: '×', min: 0.5, max: 2 }],
  firmSubsidies:     [true, { group: 'Spielerfirmen: Steuerung', label: 'Förderprogramme aus dem Staatshaushalt (mit Auflage und Rückforderung)' }],
  firmSubsidyMax:    [2000, { group: 'Spielerfirmen: Steuerung', label: 'Förderung je Antrag höchstens (im Maßstab der Firma)', unit: '€', min: 0, max: 100_000 }],
  firmSubsidyPerSeason: [6, { group: 'Spielerfirmen: Steuerung', label: 'Fördertopf: höchstens so viele Bewilligungen je Saison (alle Firmen)', unit: 'Anträge', min: 0, max: 50 }],
  firmTenders:       [process.env.NODE_ENV !== 'test', { group: 'Spielerfirmen: Steuerung', label: 'Öffentliche Ausschreibungen (Spielerfirmen und KI-Firmen bieten, alle Gebote werden veröffentlicht)' }],
  firmTenderEvery:   [21, { group: 'Spielerfirmen: Steuerung', label: 'Neue Ausschreibung etwa alle', unit: 'Handelstage', min: 5, max: 200 }],
  firmBonds:         [true, { group: 'Spielerfirmen: Steuerung', label: 'Notierte Spielerfirmen dürfen Anleihen für Mitspieler ausgeben' }],
  firmBondMaxPct:    [20, { group: 'Spielerfirmen: Steuerung', label: 'Alle Anleihen einer Firma zusammen höchstens', unit: '% des Eigenkapitals', min: 0, max: 100 }],
  firmPartners:      [true, { group: 'Spielerfirmen: Steuerung', label: 'Joint Ventures, Lieferverträge und Preiskampf zwischen Spielerfirmen' }],
  firmBoardMinValue: [5000, { group: 'Spielerfirmen: Steuerung', label: 'Aufsichtsrat: Sitz ab diesem Aktienbesitz (die drei größten Aktionäre außerhalb der Gründergruppe)', unit: '€', min: 0, max: 1_000_000 }],
  firmInvestorDay:   [true, { group: 'Spielerfirmen: Steuerung', label: 'Investorentag einmal je Saison (Aktionärsbrief, Fragen, Bericht der Börsenzeitung)' }],
  firmCtlLlm:        [true, { group: 'Spielerfirmen: Steuerung', label: 'Sprachmodell für Projektbeschreibungen und Berichte vom Investorentag (sonst Vorlagen)' }],
  // Buchhaltung der Spielerfirmen (accrules.js, firmacc.js – docs/FIRMA-BUCHHALTUNG.md)
  firmAcc:           [process.env.NODE_ENV === 'test' ? 0 : 5, { group: 'Spielerfirmen: Buchhaltung', label: 'Echte Buchhaltung der Spielerfirmen: Stufe (0 aus · 1 Schattenbuchhaltung ohne Wirkung, nur Diagnose und Admin · 2 Bilanz und Kasse aus dem Hauptbuch · 3 GuV und Konsens aus der Plan-GuV · 4 Kosten in Euro je Treiber · 5 Forderungen und Verbindlichkeiten mit Zahlungsziel, Liquidität mit Frist und Zahlungsunfähigkeit, Wachstum aus Erweiterungsinvestitionen; schließt 4b ein; Standard seit der Kalibrierung in docs/FIRMA-BUCHHALTUNG.md, Abschnitt 20)', unit: 'Stufe', min: 0, max: 5 }],
  firmAccPersK:      [1, { group: 'Spielerfirmen: Buchhaltung', label: 'Personalanteil der Branchen (Tabelle in accrules.js) mit diesem Faktor', unit: '×', min: 0.5, max: 1.5 }],
  firmAccWageK:      [1, { group: 'Spielerfirmen: Buchhaltung', label: 'Jahreslöhne der Branchen (Tabelle in accrules.js) mit diesem Faktor', unit: '×', min: 0.5, max: 2 }],
  firmAccKalMin:     [0.08, { group: 'Spielerfirmen: Buchhaltung', label: 'Übrige Betriebskosten bei der Eröffnung mindestens dieser Anteil der Kosten vor Abschreibungen', unit: 'Anteil', min: 0.02, max: 0.3 }],
  firmAcc4b:         [process.env.NODE_ENV === 'test' ? false : true, { group: 'Spielerfirmen: Buchhaltung', label: 'Stufe 4b (mit Stufe 4; auf Stufe 5 immer an): Vorräte aus Einkauf und Verbrauch, Preis- und Mengenwirkung der Nachfrage mit Auslastungsgrenze, Anlaufkurve der Erweiterungen, Stückpreise mit dem Kostenindex, Ausland, Töchter, Großkunden und Lieferungen an Partner als eigene Umsatzlinien' }],
  firmAcc6:          [process.env.NODE_ENV === 'test' ? false : true, { group: 'Spielerfirmen: Buchhaltung', label: 'Größenordnungen der Bilanz (mit Stufe 5): Gründung als Übernahme eines Mittelständlers mit Sachanlagen, Personal, Energie und Mindestkasse in den Bändern der Branche, Rest des Kaufpreises als Firmenwert; Erlös des Börsengangs bleibt Kasse; bestehende Firmen stellen ohne Sprung um (docs/FIRMA-BUCHHALTUNG.md, Abschnitt 21)' }],
  firmAccWm:         [true, { group: 'Spielerfirmen: Buchhaltung', label: 'Werthaltigkeitstest des Firmenwerts (mit Paket 6): einmal je Geschäftsjahr und bei Anlass; liegt der erzielbare Betrag unter dem Buchwert des Eigenkapitals, wird der Firmenwert aus der Übernahme außerplanmäßig abgeschrieben, nie zugeschrieben (docs/FIRMA-BUCHHALTUNG.md, Abschnitt 22)' }],
  firmAccViu:        [true, { group: 'Spielerfirmen: Buchhaltung', label: 'Werthaltigkeitstest mit Nutzungswert: erzielbarer Betrag ist das Höhere aus dem Wert der Firma und dem Barwert der erwarteten Gewinne über fünf Jahre (ohne Aufschlag der eigenen Prognose, gekürzt nach verfehlten Erwartungen, höchstens das 1,5-Fache des Werts der Firma; docs/FIRMA-BUCHHALTUNG.md, Abschnitt 24)' }],
  firmMarketValue:   [true, { group: 'Spielerfirmen', label: 'Anteilswert nicht notierter Firmen marktnah (Gewinne, Zinsen, Branche, Schwankung) statt reiner Buchwert; aus = Buchwert' }],
  firmListedKdPp:    [0.5, { group: 'Spielerfirmen', label: 'Zinsvorteil notierter Spielerfirmen gegenüber nicht notierten (Zugang zum Kapitalmarkt)', unit: 'Prozentpunkte', min: 0, max: 3 }],
  firmAccWmSoft:     [true, { group: 'Spielerfirmen: Buchhaltung', label: 'Anteilswert nicht notierter Firmen nach einer Wertminderung des Firmenwerts: die Wertminderung geht über acht Quartalsabschlüsse verteilt in den Beteiligungswert ein (höchstens der Buchwert vor der Wertminderung; Einstieg und Nachschuss zu diesem Anteilswert, Auflösung zum Buchwert; docs/FIRMA-BUCHHALTUNG.md, Abschnitt 25)' }],
  firmAccRevLedger:  [false, { group: 'Spielerfirmen: Buchhaltung', label: 'Stufe 4: Umsatz der Quartalsberichte aus dem Hauptbuch (Erlöse der Euro-Treiber) statt aus Gewinn und Marge – aus: auch auf Stufe 5 liegen die Erlöse im zweiten und dritten Jahr je Firma bei 0,6 bis 1,2 des bisherigen Umsatzes; kein gemeinsamer Faktor für Firmenstufen, Börsengang und Kennzahlen (docs/FIRMA-BUCHHALTUNG.md, Umsetzung E5)' }],
  // Lieferkette der Spielerfirmen (firmsc.js, scrules.js, scindex.js – docs/LIEFERKETTE.md Abschnitt 10)
  // Ausgeliefert ist Stufe 4 (Rollen und Handel). Tests und Messskripte (NODE_ENV=test) laufen ohne – sie schalten sie gezielt ein.
  firmScStage:       [process.env.NODE_ENV === 'test' ? 0 : 4, { group: 'Spielerfirmen: Lieferkette', label: 'Lieferkette der Spielerfirmen: höchste aktive Stufe (0 Produkte, 1 Einkauf, 2 Lager und Logistik, 3 Vertrieb, 4 Rollen)', unit: 'Stufe', min: 0, max: 4 }],
  firmScPrices:      [process.env.NODE_ENV !== 'test', { group: 'Spielerfirmen: Lieferkette', label: 'Einkaufsindizes bewegen sich (aus = alle Preise üblich)' }],
  firmScSuccCarry:   [0.5, { group: 'Spielerfirmen: Lieferkette', label: 'Nachfolgeprodukt übernimmt so viel des restlichen Absatzes des Vorgängers', unit: 'Anteil', min: 0, max: 1 }],
  firmScQualityK:    [0.15, { group: 'Spielerfirmen: Lieferkette', label: 'Wirkung der Produktqualität auf die Zufriedenheit der Großkunden je Punkt über 60', unit: 'Punkte', min: 0, max: 0.5 }],
  firmScDays:        [5, { group: 'Spielerfirmen: Lieferkette', label: 'Frist für Vertragsentscheidungen (sonst Empfehlung)', unit: 'Handelstage', min: 1, max: 20 }],
  firmScEventDays:   [2, { group: 'Spielerfirmen: Lieferkette', label: 'Frist bei Ausfällen und Unwetter (bis dahin gilt die Empfehlung)', unit: 'Handelstage', min: 1, max: 10 }],
  firmScTodoMax:     [3, { group: 'Spielerfirmen: Lieferkette', label: 'Höchstens so viele Einträge der Lieferkette gleichzeitig in „Mein Tag“', unit: 'Einträge', min: 1, max: 10 }],
  firmScWeekMax:     [4, { group: 'Spielerfirmen: Lieferkette', label: 'Höchstens so viele neue sichtbare Entscheidungen je Firma und Woche (Rest: Autopilot)', unit: 'Entscheidungen', min: 1, max: 20 }],
  firmScAdhocK:      [0.05, { group: 'Spielerfirmen: Lieferkette', label: 'Ereignis gilt als Insiderinformation ab dieser Wirkung', unit: 'Anteil am Quartalsgewinn', min: 0.01, max: 0.3 }],
  // Stufe 1: Einkauf (docs/LIEFERKETTE.md Abschnitt 4 und 10)
  firmScBuyCapE:     [0.5, { group: 'Spielerfirmen: Lieferkette', label: 'Abweichung je Bereich und Quartal höchstens (entfällt ab Buchhaltungsstufe 4)', unit: 'Quartalsgewinne', min: 0.1, max: 2 }],
  firmScFrameFee:    [0.0015, { group: 'Spielerfirmen: Lieferkette', label: 'Gebühr eines Rahmenvertrags je Quartal Laufzeit', unit: 'Anteil am gedeckten Einkauf', min: 0, max: 0.03 }],
  firmScFailP:       [0.02, { group: 'Spielerfirmen: Lieferkette', label: 'Totalausfall eines Lieferanten je Quartal (× 4 bei Warnhinweis)', unit: 'je Quartal', min: 0, max: 0.2 }],
  firmScInsolvP:     [0.006, { group: 'Spielerfirmen: Lieferkette', label: 'Insolvenz eines erfundenen Lieferanten je Quartal', unit: 'je Quartal', min: 0, max: 0.05 }],
  firmScPartialK:    [0.6, { group: 'Spielerfirmen: Lieferkette', label: 'Teilausfälle: Faktor auf (1 − Liefertreue) je Quartal', unit: '×', min: 0, max: 2 }],
  firmScDefectK:     [0.3, { group: 'Spielerfirmen: Lieferkette', label: 'Qualitätsmängel: Faktor auf (1 − Qualität) je Quartal', unit: '×', min: 0, max: 2 }],
  firmScNpcSupP:     [0.4, { group: 'Spielerfirmen: Lieferkette', label: 'Chance, dass ein Lieferant eine notierte Computerfirma ist', unit: 'Anteil', min: 0, max: 1 }],
  firmScHoldK:       [0.0125, { group: 'Spielerfirmen: Lieferkette', label: 'Finanzierungspauschale auf Sicherheitsbestände je Quartal (nur vor Stufe 2)', unit: 'Anteil am Bestandswert', min: 0, max: 0.05 }],
  firmScSpotPrem:    [0.3, { group: 'Spielerfirmen: Lieferkette', label: 'Aufschlag beim Notkauf am Spotmarkt', unit: 'Anteil', min: 0, max: 1 }],
  firmScCrisisCover: [0.25, { group: 'Spielerfirmen: Lieferkette', label: 'Krise „Lieferengpass“: Kostenminderung bei voller Absicherung (gegenüber Standardverträgen normiert)', unit: 'Anteil', min: 0, max: 1 }],
  // Stufe 2: Lager und Logistik, Kapitalbindung (docs/LIEFERKETTE.md Abschnitt 5)
  firmScWhMax:       [3, { group: 'Spielerfirmen: Lieferkette', label: 'Höchstens so viele zusätzliche Lager und Verteilzentren je Firma', unit: 'Lager', min: 0, max: 8 }],
  firmScFleetCost:   [0.3, { group: 'Spielerfirmen: Lieferkette', label: 'Anschaffung eines eigenen Fuhrparks', unit: 'Quartalsgewinne', min: 0, max: 2 }],
  firmScOtifK:       [0.4, { group: 'Spielerfirmen: Lieferkette', label: 'Wirkung der Lieferquote auf die Zufriedenheit der Großkunden je Prozentpunkt über bzw. unter Branchenschnitt', unit: 'Punkte', min: 0, max: 1.5 }],
  firmScEsgK:        [6, { group: 'Spielerfirmen: Lieferkette', label: 'Wirkung des Transport-CO₂ auf den Umweltwert (bei halbem CO₂ gegenüber der Branche)', unit: 'Punkte', min: 0, max: 15 }],
  firmScWcSpread:    [0.02, { group: 'Spielerfirmen: Lieferkette', label: 'Kapitalkosten der Kapitalbindung: Aufschlag auf den Schuldzins', unit: 'je Jahr', min: 0, max: 0.1 }],
  firmScWhFire:      [false, { group: 'Spielerfirmen: Lieferkette', label: 'Lagerbrand als seltenes Ereignis (sonst nur über die Spielleitung)' }],
  firmScVarShare:    [0.35, { group: 'Spielerfirmen: Lieferkette', label: 'Schwankungsbudget: höchstens so viel der Quartalsstreuung ersetzt die Lieferkette', unit: 'Anteil', min: 0, max: 0.6 }],
  firmScLeadsQ:      [4, { group: 'Spielerfirmen: Vertrieb', label: 'Anfragen je Quartal im Mittel (Marke und Preisklasse verschieben)', unit: 'Anfragen', min: 0, max: 12 }],
  firmScDealDays:    [2, { group: 'Spielerfirmen: Vertrieb', label: 'Frist für Angebote und Gegenangebote', unit: 'Handelstage', min: 1, max: 10 }],
  firmScDealMax:     [2, { group: 'Spielerfirmen: Vertrieb', label: 'Höchstens so viele Vertriebsentscheidungen gleichzeitig sichtbar (die übrigen entscheidet der Autopilot)', unit: 'Entscheidungen', min: 1, max: 6 }],
  firmScPd60:        [0.008, { group: 'Spielerfirmen: Vertrieb', label: 'Forderungsausfall je Quartal bei 60 Tagen Zahlungsziel und Bonität B', unit: 'je Quartal', min: 0, max: 0.05 }],
  firmScFactorFee:   [0.02, { group: 'Spielerfirmen: Vertrieb', label: 'Factoring: Grundgebühr je Quartal (dazu der Zinsanteil über 5 %)', unit: 'Anteil der Forderungen', min: 0, max: 0.05 }],
  firmScInsureFee:   [0.0045, { group: 'Spielerfirmen: Vertrieb', label: 'Kreditversicherung: Gebühr je Quartal (deckt 80 % der Ausfälle)', unit: 'Anteil der Forderungen', min: 0, max: 0.02 }],
  // Lieferkette Stufe 4 (firmroles.js, firmb2b.js – docs/LIEFERKETTE.md Abschnitt 7): Zuständigkeiten und Handel zwischen Spielerfirmen
  firmScRoles:       [true, { group: 'Spielerfirmen: Rollen und Handel', label: 'Mitgründer können Einkauf, Lager und Logistik oder Vertrieb verantworten (ab Stufe 4)' }],
  firmScRoleMissMax: [6, { group: 'Spielerfirmen: Rollen und Handel', label: 'Zuständigkeit wird frei nach so vielen verpassten Fristen in Folge', unit: 'Fristen', min: 2, max: 20 }],
  firmScB2b:         [true, { group: 'Spielerfirmen: Rollen und Handel', label: 'Spielerfirmen liefern einander Vorprodukte und Transporte (Indexpreis ±2 %, ab Stufe 4)' }],
  firmScB2bShare:    [0.3, { group: 'Spielerfirmen: Rollen und Handel', label: 'Anteil eines Vorprodukts, den Spielerfirmen höchstens liefern', unit: 'Anteil', min: 0, max: 1 }],
  firmScB2bVolE:     [0.08, { group: 'Spielerfirmen: Rollen und Handel', label: 'Volumen eines Liefervertrags je Quartal höchstens (Quartalsgewinne der kleineren Firma)', unit: 'Quartalsgewinne', min: 0, max: 1 }],
  firmScB2bPen:      [0.05, { group: 'Spielerfirmen: Rollen und Handel', label: 'Vertragsstrafe des Lieferanten je fehlender Menge (höchstens netDefaultCapPct des Eigenkapitals je Quartal)', unit: 'Anteil', min: 0, max: 0.5 }],
  firmScB2bMinTier:  [1, { group: 'Spielerfirmen: Rollen und Handel', label: 'Handel zwischen Spielerfirmen ab dieser Firmenstufe (0 Kleiner Mittelstand, 1 Mittelstand, 2 Konzern)', unit: 'Stufe', min: 0, max: 2 }],
  // Spielerfirmen: Finanzierung vor dem Börsengang (firmmarket.js)
  firmPreFinance:    [true, { group: 'Spielerfirmen: Finanzierung', label: 'Vor dem Börsengang: Gewinnausschüttung an die Inhaber und Nachschuss von Einlagen' }],
  firmPreDivMax:     [0.5, { group: 'Spielerfirmen: Finanzierung', label: 'Ausschüttungsquote höchstens (Anteil des Quartalsgewinns: 0, 0,25 oder 0,5)', unit: 'Anteil', min: 0, max: 0.5 }],
  firmPreDivHoldQ:   [2, { group: 'Spielerfirmen: Finanzierung', label: 'Haltefrist: nach einem Nachschuss ruht die Ausschüttung so viele Quartalsberichte', unit: 'Quartale', min: 0, max: 8 }],
  firmTopUpMin:      [1000, { group: 'Spielerfirmen: Finanzierung', label: 'Nachschuss mindestens', unit: '€', min: 100, max: 1_000_000 }],
  // Spielerfirmen: Tiefe (firmdepth.js, firmbuy.js)
  firmKeyPeople:     [true, { group: 'Spielerfirmen: Tiefe', label: 'Schlüsselpersonen (Technik, Finanzen, Vertrieb) mit Gehalt, Loyalität und Wirkung' }],
  firmStartProducts: [3, { group: 'Spielerfirmen: Tiefe', label: 'Startprodukte bei der Gründung höchstens (2 oder 3 je nach Kapital und Branche, im Gewinnniveau schon enthalten; 0 oder 1 = aus)', unit: 'Produkte', min: 0, max: 3 }],
  firmKeyCands:      [3, { group: 'Spielerfirmen: Tiefe', label: 'Bewerber je Führungsrolle und Firmenmonat (unterschiedlich in Stärke, Gehalt und Schwerpunkt)', unit: 'Personen', min: 1, max: 5 }],
  firmKeyPoach:      [true, { group: 'Spielerfirmen: Tiefe', label: 'Abwerben von Schlüsselpersonen zwischen Firmen (Ablöse an die Firma, gedeckelt)' }],
  // Paket 5: Personal und Führung in Euro, Geschäftsordnung, Aufsichtsrat (firmlabor.js, firmgov.js)
  firmPersonal:      [true, { group: 'Spielerfirmen: Tiefe', label: 'Personalplan (schlank, nach Bedarf, mit Puffer) und Weiterbildung in Euro; Mitbestimmung ab 500 bzw. 2.000 Beschäftigten' }],
  firmBoardNpc:      [true, { group: 'Spielerfirmen: Tiefe', label: 'Aufsichtsrat ab der Gründung (drei Mitglieder der Firma mit Vergütung in Euro; nach dem Börsengang übernehmen die größten Aktionäre deren Sitze)' }],
  firmGo:            [true, { group: 'Spielerfirmen: Tiefe', label: 'Geschäftsordnung: Vorgabe je Art von Anlass bei verpasster Frist (zählt dann nicht als verpasst in der Quartalsnote)' }],
  firmAgmYearly:     [true, { group: 'Spielerfirmen: Tiefe', label: 'Hauptversammlung der Spielerfirmen einmal je Geschäftsjahr (vier Quartalsberichte) statt in jeder Saison' }],
  firmBuy:           [true, { group: 'Spielerfirmen: Tiefe', label: 'Notierte Spielerfirmen dürfen Startups und kleine Computerfirmen kaufen' }],
  firmBuyMaxMcap:    [800, { group: 'Spielerfirmen: Tiefe', label: 'Computerfirma als Kaufziel: Börsenwert höchstens', unit: 'Mio. €', min: 0, max: 100_000 }],
  firmBuyMaxPct:     [100, { group: 'Spielerfirmen: Tiefe', label: 'Kaufpreis höchstens', unit: '% des eigenen Werts', min: 5, max: 200 }],
  firmBuyMaxLev:     [3.5, { group: 'Spielerfirmen: Tiefe', label: 'Verschuldung nach dem Kauf höchstens (Nettoschulden je EBITDA)', unit: '×', min: 0.5, max: 8 }],
  firmBuyPerSeason:  [1, { group: 'Spielerfirmen: Tiefe', label: 'Zukäufe je Firma und Saison höchstens', unit: 'Käufe', min: 0, max: 5 }],
  firmBuyReviewDays: [2, { group: 'Spielerfirmen: Tiefe', label: 'Prüfung durch die Börsenaufsicht vor dem Vollzug eines Startup-Kaufs', unit: 'Handelstage', min: 0, max: 20 }],
  // Spielerfirmen: Wettbewerb über Saisons (firmleague.js) – Unternehmer-Liga (nur Kosmetik) und Vorkaufsvorsprung
  firmLeague:         [true, { group: 'Spielerfirmen: Liga & Vorkauf', label: 'Unternehmer-Liga: Ligapunkte je Saison aus der Unternehmer-Rangliste und Meilensteinen, nach vier Saisons der „Unternehmer des Jahres“ (Rahmen und Titel, nur Kosmetik)' }],
  firmLeagueMileCap:  [12, { group: 'Spielerfirmen: Liga & Vorkauf', label: 'Ligapunkte aus Meilensteinen je Saison höchstens (3 je Meilenstein)', unit: 'Punkte', min: 0, max: 60 }],
  firmLeagueLaud:     [true, { group: 'Spielerfirmen: Liga & Vorkauf', label: 'Laudatio auf den Unternehmer des Jahres vom Sprachmodell (sonst Vorlage)' }],
  firmClaim:          [true, { group: 'Spielerfirmen: Liga & Vorkauf', label: 'Vorkaufsvorsprung: Wer zum Saisonende eine große Beteiligung an einer anderen Spielerfirma hält, darf zu Beginn der neuen Saison ein Teilangebot bis knapp unter 30 % abgeben (Sitz im Aufsichtsrat, Stimme auf der HV) und hat ein Vorkaufsrecht bei einer Nachfolge' }],
  firmClaimMinPct:    [10, { group: 'Spielerfirmen: Liga & Vorkauf', label: 'Vorkaufsvorsprung: der größte Aktionär außerhalb der Gründergruppe, wenn seine Beteiligung zum Saisonende mindestens diesen Anteil des Startkapitals wert ist', unit: '% des Startkapitals', min: 1, max: 100 }],
  firmClaimDays:      [10, { group: 'Spielerfirmen: Liga & Vorkauf', label: 'Frist des Vorkaufsvorsprungs ab Saisonstart', unit: 'Handelstage', min: 1, max: 60 }],
  firmClaimGraceDays: [2, { group: 'Spielerfirmen: Liga & Vorkauf', label: 'Bedenkzeit des Gründers, bevor ein Angebot möglich ist', unit: 'Handelstage', min: 0, max: 10 }],
  firmClaimPrem:      [5, { group: 'Spielerfirmen: Liga & Vorkauf', label: 'Mindestaufschlag des Teilangebots mit Vorkaufsvorsprung (je höher, desto mehr Streubesitz dient an)', unit: '%', min: 2, max: 40 }],
  firmClaimCooldown:  [2, { group: 'Spielerfirmen: Liga & Vorkauf', label: 'Abklingzeit: kein neuer Vorsprung für dasselbe Paar (und nach einem Angebot auf dasselbe Ziel)', unit: 'Saisons', min: 0, max: 10 }],
  firmClaimKnightPct: [1.5, { group: 'Spielerfirmen: Liga & Vorkauf', label: 'Abwehr „weißer Ritter“ kostet die Zielfirma', unit: '% des Firmenwerts', min: 0, max: 10 }],
  // Spielerfirmen: Kommunikation (firminfo.js) – Pressemitteilungen ohne Kurswirkung
  firmPress:         [true, { group: 'Spielerfirmen: Kommunikation', label: 'Gründer dürfen kurze Pressemitteilungen veröffentlichen (Titel und Text, ohne Kennzahlen, ohne Kurswirkung; Mitspieler können melden)' }],
  firmPressDays:     [5, { group: 'Spielerfirmen: Kommunikation', label: 'Pressemitteilung höchstens alle', unit: 'Handelstage', min: 0, max: 60 }],
  // Spielerfirmen: KI-Texte (firmai.js) – je Punkt an/aus; ohne Sprachmodell gelten immer die Vorlagen
  firmAiPerHour:     [20, { group: 'Spielerfirmen: KI-Texte', label: 'Anfragen je Punkt und Stunde höchstens (eigener Zweck je Punkt im Leitstand)', unit: 'Anfragen', min: 0, max: 200 }],
  firmAiLetter:      [true, { group: 'Spielerfirmen: KI-Texte', label: 'Vorstandsbrief zum Quartalsbericht (Gewinnbrücke in Worten; notiert auch öffentlich aus den groben Zahlen)' }],
  firmAiCoach:       [true, { group: 'Spielerfirmen: KI-Texte', label: 'Gründer-Coach: ein formulierter Satz je Hinweis (gespeichert je Hinweis und Datenlage)' }],
  firmAiPaper:       [true, { group: 'Spielerfirmen: KI-Texte', label: 'Börsenzeitung: kurze Artikel zu Zukauf, Meilenstein, Abwerbung, Börsengang und Pressemitteilung (ohne Kurswirkung)' }],
  firmAiIday:        [true, { group: 'Spielerfirmen: KI-Texte', label: 'Investorentag: Antwort des Vorstandsbüros auf Fragen, die der Gründer nicht selbst beantwortet hat' }],
  firmAiCv:          [true, { group: 'Spielerfirmen: KI-Texte', label: 'Lebensläufe der Bewerber für Schlüsselpersonen' }],
  firmAiCrisis:      [true, { group: 'Spielerfirmen: KI-Texte', label: 'Krisen: konkrete Lage passend zu Branche und Standort (Wirkung bleibt fest)' }],
  firmAiProduct:     [true, { group: 'Spielerfirmen: KI-Texte', label: 'Produkte: Marktname und Kurzbeschreibung beim Markteintritt (Gründer kann umbenennen)' }],
  firmAiPressCheck:  [true, { group: 'Spielerfirmen: KI-Texte', label: 'Vorprüfung der Pressemitteilungen: Hinweis in der Moderation (nie automatische Sperre)' }],
  firmAiPatent:      [true, { group: 'Spielerfirmen: KI-Texte', label: 'Patente: sachlicher Titel beim Erteilen (Vorlage bleibt, wenn kein Modell antwortet)' }],
  firmAiCall:        [true, { group: 'Spielerfirmen: KI-Texte', label: 'Telefonkonferenz: Fragen der Analysten zu den Quartalszahlen (nur Zahlen aus den Daten)' }],
  // Paket 1: Patente, Großkunden, Aktionärsanträge, Telefonkonferenz (BALANCING.md Abschn. 28)
  firmIp:            [true, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Patente und Lizenzen: aus eingeführten Produkten, Eigennutzung, Lizenz, Verkauf, Patentstreit' }],
  firmIpChance:      [1, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Chance auf ein Patent je eingeführtem Produkt (Faktor auf 45 %, Technik 60 %, Pharma 85 %)', unit: '×', min: 0, max: 2 }],
  firmIpFeeMax:      [3, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Lizenzgebühr höchstens (Prozent des Quartalsgewinns des Lizenznehmers je Quartal)', unit: '%', min: 0, max: 5 }],
  firmIpSuits:       [true, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Patentklagen erlaubt (Vergleich oder Gericht, 1–2 Quartale)' }],
  firmClients:       [true, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Großkunden: 3–5 je Firma mit Umsatzanteil, Zufriedenheit und Vertragsverlängerung' }],
  firmClientDays:    [5, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Frist für die Verlängerungsentscheidung (sonst „halten“)', unit: 'Handelstage', min: 1, max: 20 }],
  firmClientLossK:   [0.5, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Wirkung eines Kundenverlusts bzw. Neukunden auf das Gewinnniveau (× Umsatzanteil)', unit: '×', min: 0, max: 1 }],
  firmClientNewK:    [1, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Chance auf Neukunden (Faktor)', unit: '×', min: 0, max: 2 }],
  firmClientClusterPct: [30, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Klumpenrisiko ab Umsatzanteil des größten Kunden', unit: '%', min: 10, max: 90 }],
  firmActivists:     [true, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Aktionärsanträge großer Aktionäre zur Hauptversammlung (Dividende, Rückkauf, Abspaltung, Vergütung, Misstrauen)' }],
  firmActMinPct:     [5, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Antragsrecht ab Anteil am Grundkapital (Hauptdepot, ohne Leerverkauf)', unit: '%', min: 1, max: 50 }],
  firmActHoldDays:   [5, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Haltefrist über der Schwelle vor einem Antrag', unit: 'Handelstage', min: 0, max: 60 }],
  firmActDeadline:   [2, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Antragsfrist und Stichtag vor dem Termin der Hauptversammlung', unit: 'Handelstage', min: 1, max: 20 }],
  firmCall:          [true, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Quartals-Telefonkonferenz: drei Analystenfragen, Antwort offen/vorsichtig/ausweichend (wirkt auf Glaubwürdigkeit und Streuung)' }],
  firmCallDays:      [1, { group: 'Spielerfirmen: Patente, Kunden, Aktionäre', label: 'Frist für die Antworten (sonst „vorsichtig“)', unit: 'Handelstage', min: 1, max: 10 }],
  firmAiPressDraft:  [true, { group: 'Spielerfirmen: KI-Texte', label: 'Pressemitteilungen: Entwurf aus Stichworten oder Umformulieren auf Wunsch des Gründers (veröffentlicht wird erst nach dessen Klick)' }],
  firmAiUnion:       [true, { group: 'Spielerfirmen: KI-Texte', label: 'Tarifrunde: Erklärung der Gewerkschaft zur Forderung (Forderung und Wirkung bleiben fest)' }],
  // Paket 4 „Firmentexte“ (firmtexte.js): ohne Spielwirkung; Vorlage immer, Sprachmodell formuliert nach (Zahlenprüfung)
  firmAiJahr:        [true, { group: 'Spielerfirmen: KI-Texte', label: 'Brief an die Aktionäre zum Geschäftsjahr (mit dem vierten Quartal; notiert auch öffentlich)' }],
  firmAiAusblick:    [true, { group: 'Spielerfirmen: KI-Texte', label: 'Quartalsausblick: Chancen und Risiken aus der Lage der Firma (vertraulich)' }],
  firmAiPersonal:    [true, { group: 'Spielerfirmen: KI-Texte', label: 'Personalmeldungen: Einstellungswelle, Abbau, Zugang und Abgang im Vorstand, Tarifabschluss' }],
  firmAiKrisenerkl:  [true, { group: 'Spielerfirmen: KI-Texte', label: 'Krisenerklärung des Vorstands (Krise, Liquiditätslücke, Rückruf)' }],
  firmAiStart:       [true, { group: 'Spielerfirmen: KI-Texte', label: 'Pressetext zur Markteinführung eines Produkts' }],
  firmAiAnalysten:   [true, { group: 'Spielerfirmen: KI-Texte', label: 'Telefonkonferenz: Fragen und Antworten mit den echten Quartalszahlen (Protokoll ohne Wirkung)' }],
  firmAiHvRede:      [true, { group: 'Spielerfirmen: KI-Texte', label: 'Rede des Vorstands zur Hauptversammlung (notiert)' }],
  // Spielerfirmen: Strategie (firmplus.js) – Verantwortungs-Rating, Tochterfirmen, Ausland, Tarifrunde
  firmEsg:           [true, { group: 'Spielerfirmen: Strategie', label: 'Verantwortungs-Rating A–E (Energie, Belegschaft, Krisen; wirkt auf Förderung, Bewerber, Bevölkerung und Grünfonds)' }],
  firmEsgSpeed:      [0.35, { group: 'Spielerfirmen: Strategie', label: 'Verantwortungs-Rating: Annäherung an das Ziel je Quartal (Verzögerung – das Rating folgt den Taten)', unit: 'Anteil', min: 0.05, max: 1 }],
  firmEsgCrisis:     [0.08, { group: 'Spielerfirmen: Strategie', label: 'Umweltschaden bzw. Arbeitsunfall: Wahrscheinlichkeit je Quartal (mal Krisenrate ÷ 0,5; schlechtes Rating × 1,5, A × 0,5)', unit: 'je Quartal', min: 0, max: 0.5 }],
  firmEsgBoycott:    [0.3, { group: 'Spielerfirmen: Strategie', label: 'Boykott bei Rating E: Grundwahrscheinlichkeit je Firmenmonat (schlechte Stimmung im Land erhöht)', unit: 'je Monat', min: 0, max: 1 }],
  firmEsgFund:       [true, { group: 'Spielerfirmen: Strategie', label: 'Grünfonds Waldmark: kauft A/B-Firmen stetig über das Orderbuch, verkauft bei D/E seinen Bestand' }],
  firmEsgFundCap:    [3, { group: 'Spielerfirmen: Strategie', label: 'Grünfonds: Bestand je Firma höchstens', unit: '% der Aktien', min: 0, max: 10 }],
  firmSubs:          [true, { group: 'Spielerfirmen: Strategie', label: 'Tochterfirmen: Zukauf als Tochter, Budgetanteil, Verkauf, Abspaltung und Teilbörsengang' }],
  firmAbroad:        [true, { group: 'Spielerfirmen: Strategie', label: 'Auslandsmärkte in den Nachbarländern (Wechselkurs, Zölle, Anlauf, Rückzug)' }],
  firmAbroadMax:     [2, { group: 'Spielerfirmen: Strategie', label: 'Auslandsmärkte je Firma höchstens', unit: 'Länder', min: 0, max: 4 }],
  firmAbroadTariff:  [1, { group: 'Spielerfirmen: Strategie', label: 'Zollereignisse in den Nachbarländern: Häufigkeit (1 = normal, 0 = keine)', unit: '×', min: 0, max: 5 }],
  firmLabor:         [true, { group: 'Spielerfirmen: Strategie', label: 'Betriebsrat und Tarifrunde einmal im Jahr (ersetzt die Krise „Tarifrunde“)' }],
  firmLaborDays:     [5, { group: 'Spielerfirmen: Strategie', label: 'Tarifrunde: Frist für Angebot bzw. Antwort nach dem Warnstreik', unit: 'Handelstage', min: 1, max: 20 }],
  firmLaborCostK:    [0.5, { group: 'Spielerfirmen: Strategie', label: 'Tarifabschluss: Gewinnniveau je Prozentpunkt über der Inflation', unit: '%', min: 0, max: 2 }],
  firmLaborAdhoc:    [0.06, { group: 'Spielerfirmen: Strategie', label: 'Streik: ab diesem Produktionsausfall (Anteil des Quartalsgewinns) Pflicht zur Ad-hoc-Meldung', unit: 'Anteil', min: 0.01, max: 0.5 }],
  // Spielerfirmen: Wachstum über Saisons (firmgrowth.js) – Langzeitprojekte, Firmenstufen, WIBO-10, Saisonthemen
  firmGrowth:        [true, { group: 'Spielerfirmen: Wachstum', label: 'Langzeitprojekte, Firmenstufen (Kleiner Mittelstand bis Indexkandidat) und Indexüberprüfung zum Saisonwechsel' }],
  firmLongMax:       [2, { group: 'Spielerfirmen: Wachstum', label: 'Langzeitprojekte je Firma gleichzeitig höchstens (Mittelstand 1, Konzern 2)', unit: 'Projekte', min: 0, max: 2 }],
  firmLongDelay:     [1, { group: 'Spielerfirmen: Wachstum', label: 'Langzeitprojekte: Verzögerungsrisiko je Quartal (Faktor auf 20–30 %)', unit: '×', min: 0, max: 3 }],
  firmLongCapK:      [25, { group: 'Spielerfirmen: Wachstum', label: 'Deckel: alle Langzeitprojekte einer Firma zusammen höchstens so viel Gewinnniveau', unit: '%', min: 0, max: 100 }],
  firmTierScale:     [1, { group: 'Spielerfirmen: Wachstum', label: 'Schwellen der Firmenstufen (Jahresumsatz, Wert) mal', unit: '×', min: 0.1, max: 10 }],
  firmIndexSlots:    [1, { group: 'Spielerfirmen: Wachstum', label: 'WIBO-10: Plätze für Spielerfirmen (0 = keine Aufnahme)', unit: 'Firmen', min: 0, max: 3 }],
  firmIndexMcap:     [400, { group: 'Spielerfirmen: Wachstum', label: 'WIBO-10-Aufnahme: Börsenwert mindestens (zum Bleiben genügen 60 %)', unit: 'Mio. €', min: 1, max: 100_000 }],
  firmIndexTurnover: [0.2, { group: 'Spielerfirmen: Wachstum', label: 'WIBO-10-Aufnahme: Ø Tagesumsatz an der Börse mindestens (zum Bleiben genügen 60 %)', unit: 'Mio. €', min: 0, max: 1000 }],
  firmIndexReviews:  [2, { group: 'Spielerfirmen: Wachstum', label: 'WIBO-10-Aufnahme: Regeln bei so vielen Indexüberprüfungen (Saisonwechseln) in Folge erfüllt', unit: 'Überprüfungen', min: 1, max: 6 }],
  firmIndexFlow:     [3, { group: 'Spielerfirmen: Wachstum', label: 'Nachkauf bzw. Verkauf der Index-ETFs bei Aufnahme oder Herausnahme (mal normaler institutioneller Auftrag)', unit: '×', min: 0, max: 10 }],
  firmThemes:        [true, { group: 'Spielerfirmen: Wachstum', label: 'Saisonthemen: je Saison zwei begünstigte Branchen, eine Woche vorher angekündigt (alle Aktien der Branchen)' }],
  firmThemeMood:     [0.1, { group: 'Spielerfirmen: Wachstum', label: 'Saisonthema: Branchenstimmung wird höchstens bis hierhin angehoben (Deckel, Skala −1 bis 1)', unit: 'Stimmung', min: 0, max: 0.5 }],
  firmThemeBoost:    [2, { group: 'Spielerfirmen: Wachstum', label: 'Saisonthema: Nachfrage-Rückenwind für passende Spielerfirmen (eigene Branche; Schwerpunkt die Hälfte)', unit: '% Gewinnniveau', min: 0, max: 5 }],
  firmThemeLeadDays: [7, { group: 'Spielerfirmen: Wachstum', label: 'Saisonthema: Ankündigung so lange vor Saisonende (höchstens ein Viertel der Saison)', unit: 'Tage', min: 0, max: 30 }],
  firmFocusCost:     [0.5, { group: 'Spielerfirmen: Wachstum', label: 'Branchenschwerpunkt umstellen (einmal je Saison): Kosten in Quartalsgewinnen', unit: 'Quartalsgewinne', min: 0, max: 5 }],
  // Spielerfirmen: Vermächtnis (firmlegacy.js) – Tradition, Chronik, Gründerdividende, Nachfolge; alles klein und gedeckelt
  legacyOn:          [true, { group: 'Spielerfirmen: Vermächtnis', label: 'Firmenalter und Tradition, Firmenchronik je Saison, Gründerdividende und Nachfolge (aus: nur das Alter zählt weiter)' }],
  legacyKdPp:        [0.3, { group: 'Spielerfirmen: Vermächtnis', label: 'Tradition: Zinsvorteil für neue Kredite als Institution (Etabliert ein Drittel, Traditionshaus zwei Drittel)', unit: 'Pp.', min: 0, max: 1 }],
  legacyLoyalPct:    [6, { group: 'Spielerfirmen: Vermächtnis', label: 'Tradition: Plus auf die Verlängerungschance der Großkunden als Institution (gestaffelt wie oben)', unit: '%', min: 0, max: 15 }],
  legacyCandPct:     [3, { group: 'Spielerfirmen: Vermächtnis', label: 'Tradition: Gehaltsabschlag der Bewerber als Institution (gestaffelt; Institution zieht zusätzlich stärkere Bewerber an)', unit: '%', min: 0, max: 10 }],
  legacyDivOn:       [true, { group: 'Spielerfirmen: Vermächtnis', label: 'Gründerdividende: Inhaber zum Saisonende bekommen in der neuen Saison einen gedeckelten Betrag in Raten (insolvente oder verkaufte Firmen nichts)' }],
  legacyDivPct:      [2, { group: 'Spielerfirmen: Vermächtnis', label: 'Gründerdividende: Standardsatz auf die eingezahlte Einlage der Gründergruppe (Faktor 0,6 bis 1,8 nach Gewinn, Wertentwicklung und Rang)', unit: '% der Einlage', min: 0, max: 10 }],
  legacyDivMaxPct:   [1, { group: 'Spielerfirmen: Vermächtnis', label: 'Gründerdividende: Obergrenze je Firma (aufgeteilt auf die Gründergruppe nach Einlage)', unit: '% Startkapital', min: 0, max: 5 }],
  legacyDivRates:    [4, { group: 'Spielerfirmen: Vermächtnis', label: 'Gründerdividende: Zahl der Raten', unit: 'Raten', min: 1, max: 12 }],
  legacyDivEvery:    [5, { group: 'Spielerfirmen: Vermächtnis', label: 'Gründerdividende: Abstand der Raten (5 = eine Handelswoche)', unit: 'Handelstage', min: 1, max: 20 }],
  legacySaleOn:      [true, { group: 'Spielerfirmen: Vermächtnis', label: 'Nachfolge: Gründer können die Firma in der letzten Saisonwoche an einen KI-Rivalen oder Mitspieler übergeben (Erlös: Karrierepunkte, kein Geld)' }],
  legacySaleWindowDays: [7, { group: 'Spielerfirmen: Vermächtnis', label: 'Nachfolge: Verkaufsfenster vor dem Saisonende', unit: 'Tage', min: 1, max: 30 }],
  legacySaleMaxPts:  [25, { group: 'Spielerfirmen: Vermächtnis', label: 'Nachfolge: Karrierepunkte für einen Verkauf höchstens (Baustein „Firmenverkauf“)', unit: 'Punkte', min: 0, max: 100 }],
  legacyAiReview:    [true, { group: 'Spielerfirmen: KI-Texte', label: 'Saisonrückblick „Was aus deiner Firma wurde“ formulieren lassen (Vorlage bleibt ohne Modell)' }],
  // Spielerfirmen: Einfluss & Netzwerk (firmnet.js) – Wirtschaftsrat, Mentor, Lieferketten; keine Auszahlungen an Spieler
  firmNet:           [true, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Einfluss statt Geld: Wirtschaftsrat, Mentoring und Lieferketten-Aufschlag der Lieferverträge' }],
  netCouncil:        [true, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Wirtschaftsrat von Wiborien: die Besten der Unternehmer-Rangliste der Vorsaison bringen je eine Vorlage ins Parlament ein' }],
  netCouncilSize:    [5, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Wirtschaftsrat: Mitglieder höchstens (Rivalen zählen nicht)', unit: 'Personen', min: 3, max: 5 }],
  netAiCouncil:      [true, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Wirtschaftsrat: Sitzungsprotokoll vom Sprachmodell formulieren (sonst Vorlage)' }],
  netAiPerHour:      [6, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Wirtschaftsrat: Anfragen an das Sprachmodell je Stunde höchstens', unit: 'Anfragen', min: 0, max: 100 }],
  netMentor:         [true, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Mentoring: erfahrene Gründer begleiten Startups anderer Spieler (Tipps, etwas besserer Bewerberpool)' }],
  netMentorMax:      [2, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Mentoring: Mentees je Mentor höchstens', unit: 'Startups', min: 1, max: 2 }],
  netMentorCareer:   [8, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Mentoring: Karrierepunkte je Börsengang eines Mentees', unit: 'Punkte', min: 0, max: 20 }],
  netMentorCareerMax: [16, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Mentoring: Karrierepunkte je Saison höchstens', unit: 'Punkte', min: 0, max: 40 }],
  netMentorMultiScore: [50, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Mentoring gesperrt ab diesem Mehrfachkonto-Punktwert des Paars (dazu immer: gleicher Anschluss)', unit: 'Punkte', min: 10, max: 200 }],
  netSupplyChain:    [true, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Lieferverträge entlang der Lieferketten wirken stärker (Gewinnniveau beider Seiten, Umsatz des Lieferanten)' }],
  netSupplyChainK:   [0.004, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Lieferkette: Aufschlag aufs Gewinnniveau je passendem Vertrag (volle Kette)', unit: 'Anteil', min: 0, max: 0.02 }],
  netSupplyBonusMax: [0.01, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Lieferkette: Aufschlag je Firma höchstens', unit: 'Anteil', min: 0, max: 0.03 }],
  netSupplyRevPct:   [5, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Lieferkette: Umsatz aus Lieferungen höchstens (Prozent des Quartalsumsatzes des Lieferanten)', unit: '%', min: 0, max: 15 }],
  netDefaultHitQ:    [0.5, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Insolvenz eines Lieferpartners: Ausfall in Quartalsvolumen', unit: 'Quartale', min: 0, max: 2 }],
  netDefaultCapPct:  [1, { group: 'Spielerfirmen: Einfluss & Netzwerk', label: 'Insolvenz eines Lieferpartners: Ausfall höchstens (Prozent des Eigenkapitals)', unit: '%', min: 0, max: 5 }],
  // Politik: KI-Texte (polai.js) – je Punkt an/aus; ohne Sprachmodell gelten immer die Vorlagen, Spielwerte entscheiden die Regeln
  polAiPerHour:      [12, { group: 'Politik: KI-Texte', label: 'Anfragen je Punkt und Stunde höchstens (eigener Zweck je Punkt im Leitstand)', unit: 'Anfragen', min: 0, max: 200 }],
  polAiBill:         [true, { group: 'Politik: KI-Texte', label: 'Vorlagen aus den Nachrichten: Sprachmodell schlägt zu einer echten Meldung eine Vorlage vor (Wirkung nur aus festen Bausteinen, klein oder mittel)' }],
  polAiBillHours:    [6, { group: 'Politik: KI-Texte', label: 'Vorlagen aus den Nachrichten: höchstens eine Anfrage alle', unit: 'Std.', min: 0, max: 168 }],
  polAiCommittee:    [true, { group: 'Politik: KI-Texte', label: 'Ausschussbericht „Was ändert sich für wen?“ formulieren lassen' }],
  polAiProgram:      [true, { group: 'Politik: KI-Texte', label: 'Wahlprogramme: Kurzprogramm der Parteien, Vorschlag für Spielerparteien' }],
  polAiCampaign:     [true, { group: 'Politik: KI-Texte', label: 'TV-Duell und Wahlkampf als Szenen (Protokoll, Kundgebung, Patzer; Umfragewirkung bleibt nach Regel)' }],
  polAiCoalition:    [true, { group: 'Politik: KI-Texte', label: 'Koalitionsverhandlungen als Chronik in Meldungen und Koalitionsvertrag als Text' }],
  polAiQuestions:    [true, { group: 'Politik: KI-Texte', label: 'Bürgerfragen an Amtsträger unter den Spielern (eigene Antwort mit Frist, sonst Antwort des Büros)' }],
  polAiQuestionChance: [0.35, { group: 'Politik: KI-Texte', label: 'Bürgerfragen: Chance je Handelstag auf eine neue Frage', unit: 'Anteil', min: 0, max: 1 }],
  polAiQuestionDays: [5, { group: 'Politik: KI-Texte', label: 'Bürgerfragen: Abstand je Amtsträger mindestens', unit: 'Handelstage', min: 1, max: 60 }],
  polAiQuestionDue:  [2, { group: 'Politik: KI-Texte', label: 'Bürgerfragen: Frist für die eigene Antwort', unit: 'Handelstage', min: 1, max: 10 }],
  polAiCivicMax:     [5, { group: 'Politik: KI-Texte', label: 'Bürgerfragen: Punkte Bürgernähe je Saison höchstens', unit: 'Punkte', min: 0, max: 50 }],
  polAiBrief:        [true, { group: 'Politik: KI-Texte', label: 'Politische Lage im Morgenbriefing (was ansteht, welche Branchen betroffen sein könnten – ohne Kursprognose)' }],
  polAiScandal:      [true, { group: 'Politik: KI-Texte', label: 'Enthüllungen der Börsenzeitung zu Lobby-Skandalen und auffälligen Spenden (nur Text, Folgen nach Regel)' }],
  polAiScandalMin:   [250_000, { group: 'Politik: KI-Texte', label: 'Spenden: ab diesem Betrag berichtet die Börsenzeitung (Amtsträger mit eigenem Ressort immer)', unit: '€', min: 0, max: 100_000_000 }],
  stageDebateNews:   [true, { group: 'Politik: KI-Texte', label: 'Parlamentsdebatte zu jeder neuen Vorlage auch als Meldung' }],
  popReportage:      [true, { group: 'Politik: KI-Texte', label: 'Wochenbericht: Reportage „Stimmung in Wiborien“ mit einer Person je Bevölkerungsgruppe' }],
  // Spieler: KI-Texte (playerai.js) – je Punkt an/aus; ohne Sprachmodell gelten immer die Vorlagen, nie Kauf-/Verkaufsempfehlungen
  paiPerHour:        [20, { group: 'Spieler: KI-Texte', label: 'Anfragen je Punkt und Stunde höchstens (eigener Zweck je Punkt im Leitstand)', unit: 'Anfragen', min: 0, max: 200 }],
  paiWeek:           [true, { group: 'Spieler: KI-Texte', label: '„Dein Depot diese Woche“: persönlicher Wochenbrief formulieren lassen (Vorlage kommt immer; Spieler schalten ihn in den Hinweis-Einstellungen ab)' }],
  paiComment:        [true, { group: 'Spieler: KI-Texte', label: 'Battles und Turniere: Kommentator-Zeilen bei Führungswechsel und Schlussphase' }],
  paiCommentMin:     [10, { group: 'Spieler: KI-Texte', label: 'Kommentator: Abstand zwischen zwei Zeilen je Battle mindestens', unit: 'min', min: 1, max: 1440 }],
  paiCommentMax:     [6, { group: 'Spieler: KI-Texte', label: 'Kommentator: höchstens so viele Zeilen je Battle', unit: 'Zeilen', min: 0, max: 30 }],
  paiReport:         [true, { group: 'Spieler: KI-Texte', label: 'Spielbericht nach Battle- und Turnierende (nur öffentliche Daten: Namen, Renditen, Verlauf)' }],
  paiFundLetter:     [true, { group: 'Spieler: KI-Texte', label: 'Clan-Fonds: Quartalsbrief des Fondsmanagers an die Anleger (und Abschlussbrief zum Saisonende)' }],
  paiClanChronicle:  [true, { group: 'Spieler: KI-Texte', label: 'Clan-Chronik mit den Höhepunkten jeder Saison' }],
  paiLaud:           [true, { group: 'Spieler: KI-Texte', label: 'Laudatio für Saisonsieger und Jahresmeister in der Ruhmeshalle' }],
  paiCert:           [true, { group: 'Spieler: KI-Texte', label: 'Persönliche Urkunde bei seltenen Erfolgen (nur für den Spieler selbst sichtbar)' }],
  paiCertRarePct:    [10, { group: 'Spieler: KI-Texte', label: 'Urkunde: Erfolg gilt als selten, wenn ihn höchstens so viele Spieler haben (ab 5 Spielern; der Erste immer)', unit: '%', min: 1, max: 50 }],
  paiExample:        [true, { group: 'Spieler: KI-Texte', label: 'Glossar: „Erklär’s mir an einem Beispiel“ mit der aktuellen Spielsituation' }],
  paiExamplePerDay:  [8, { group: 'Spieler: KI-Texte', label: 'Glossar-Beispiele vom Sprachmodell je Spieler und Handelstag höchstens (danach Beispiel aus den Spieldaten)', unit: 'Beispiele', min: 0, max: 100 }],
  paiMsgCheck:       [true, { group: 'Spieler: KI-Texte', label: 'Vorprüfung gemeldeter Spielernachrichten: Hinweis in der Moderation (nie automatische Sperre)' }],
  // Märkte: KI-Texte (mktai.js) – je Punkt an/aus; ohne Sprachmodell gelten immer die Vorlagen, Zahlen und Folgen nach Regel
  mktAiPerHour:      [10, { group: 'Märkte: KI-Texte', label: 'Anfragen je Punkt und Stunde höchstens (eigener Zweck je Punkt im Leitstand)', unit: 'Anfragen', min: 0, max: 200 }],
  mktAiCb:           [true, { group: 'Märkte: KI-Texte', label: 'Zentralbank: Pressekonferenz zum Zinsentscheid (Erklärung und drei Journalistenfragen aus den veröffentlichten Daten)' }],
  mktAiMinutes:      [true, { group: 'Märkte: KI-Texte', label: 'Zentralbank: Protokoll der Zinssitzung mit vorsichtigen Hinweisen (Richtung wie die öffentliche Markterwartung)' }],
  mktAiMinutesDays:  [20, { group: 'Märkte: KI-Texte', label: 'Protokoll erscheint nach (höchstens bis vor die nächste Sitzung)', unit: 'Handelstage', min: 1, max: 60 }],
  mktAiCall:         [true, { group: 'Märkte: KI-Texte', label: 'Telefonkonferenz zu Quartalszahlen der Computerfirmen (nur Leitindex, große Firmen und Werte in Depots oder auf Beobachtungslisten)' }],
  mktAiCallPerDay:   [4, { group: 'Märkte: KI-Texte', label: 'Telefonkonferenzen je Handelstag höchstens', unit: 'Auszüge', min: 0, max: 50 }],
  mktAiAnalyst:      [true, { group: 'Märkte: KI-Texte', label: 'Analystenkommentare: Begründung zu Hoch- und Abstufungen (Kursziel bleibt Regel)' }],
  mktAiAnalystPerDay: [6, { group: 'Märkte: KI-Texte', label: 'Analystenkommentare je Handelstag höchstens', unit: 'Kommentare', min: 0, max: 50 }],
  mktAiAgm:          [true, { group: 'Märkte: KI-Texte', label: 'Hauptversammlungen der Computerfirmen: Vorstandsrede, kritische Aktionärsfragen, Ergebnis' }],
  mktAiCorp:         [true, { group: 'Märkte: KI-Texte', label: 'Konzernereignisse (Übernahmeangebot, Fusion, Abspaltung, Split): Pressemitteilung und Einordnung der Börsenzeitung' }],
  mktAiCommod:       [true, { group: 'Märkte: KI-Texte', label: 'Rohstoff- und Energiebericht (Strom, Gas, Öl, Weizen, WiboCoin) als Meldung' }],
  mktAiCommodDays:   [5, { group: 'Märkte: KI-Texte', label: 'Rohstoff- und Energiebericht alle', unit: 'Handelstage', min: 1, max: 30 }],
  mktAiBafin:        [true, { group: 'Märkte: KI-Texte', label: 'Börsenaufsicht WiBaFin: Bescheid zu Manipulations- und Insiderfällen (Namen nur bei öffentlichem Bußgeld)' }],
  mktAiBafinPerDay:  [2, { group: 'Märkte: KI-Texte', label: 'Bescheide der Börsenaufsicht je Handelstag höchstens', unit: 'Bescheide', min: 0, max: 20 }],
  rivalsEnabled:   [process.env.RIVALS !== 'off', { group: 'Rivalen', label: 'Computergesteuerte Rivalen mit eigenem Charakter' }],
  rivalsTarget:    [num('RIVALS_TARGET', 8), { group: 'Rivalen', label: 'Auffüllen bis Teilnehmerzahl (Menschen + Rivalen)', unit: 'Spieler', min: 0, max: 100 }],
  rivalsMin:       [num('RIVALS_MIN', 2), { group: 'Rivalen', label: 'Mindestens so viele Rivalen', unit: 'Rivalen', min: 0, max: 8 }],
  rivalsMax:       [num('RIVALS_MAX', 8), { group: 'Rivalen', label: 'Höchstens so viele Rivalen', unit: 'Rivalen', min: 0, max: 8 }],
  rivalsInLeagues: [false, { group: 'Rivalen', label: 'Rivalen spielen in den Ligen mit (sonst „außer Konkurrenz“)' }],
  rivalsPolitics:  [true, { group: 'Rivalen', label: 'Rivalen machen Politik (Parteien, Abstimmungen, Lobby)' }],
  rivalsBattles:   [true, { group: 'Rivalen', label: 'Rivalen nehmen Battles an, fordern heraus, spielen Turniere' }],
  rivalsChat:      [true, { group: 'Rivalen', label: 'Rivalen kommentieren (selten, im eigenen Ton)' }],
  rivalsActivity:  [1, { group: 'Rivalen', label: 'Aktivität (1 = normal, 2 = doppelt so oft)', unit: '×', min: 0.2, max: 5 }],
  rivalsLlm:       [true, { group: 'Rivalen', label: 'Sprachmodell nutzen (Lagebild, Kommentare, Abstimmungen) – braucht die KI-Auswertung' }],
  rivalsLlmPerHour: [num('RIVALS_LLM_PER_HOUR', 60), { group: 'Rivalen', label: 'Höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 2000 }],
  popEnabled:      [process.env.POPULATION !== 'off', { group: 'Bevölkerung', label: 'Stimmung der Bevölkerung (reagiert auf Wirtschaft und Gesetze)' }],
  popStrength:     [1, { group: 'Bevölkerung', label: 'Stärke der Wirkung (Umfragen, Konsumklima, Proteste)', unit: '×', min: 0, max: 3 }],
  popProtests:     [true, { group: 'Bevölkerung', label: 'Proteste, Streiks und Zugeständnisse der Regierung' }],
  popLlm:          [true, { group: 'Bevölkerung', label: 'Sprachmodell: Wirkung von Spielervorlagen einschätzen, Bürgerstimmen formulieren – braucht die KI-Auswertung' }],
  popLlmPerHour:   [num('POP_LLM_PER_HOUR', 20), { group: 'Bevölkerung', label: 'Höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 500 }],
  rivalsLlmViewMin: [num('RIVALS_LLM_VIEW_MIN', 45), { group: 'Rivalen', label: 'Lagebild je Rivale neu einschätzen alle', unit: 'min', min: 5, max: 1440 }],
  rivalsLlmViewReuse: [num('RIVALS_LLM_VIEW_REUSE', 4), { group: 'Rivalen', label: 'Lagebild ohne neue Lage (gleiche Meldungen, Kurse, Zinsen, Positionen) weiter nutzen, höchstens so viele Intervalle lang (0 oder 1 = immer neu fragen)', unit: '×', min: 0, max: 24 }],
  rivalsLlmCommentMin: [num('RIVALS_LLM_COMMENT_MIN', 30), { group: 'Rivalen', label: 'Kommentar vom Sprachmodell je Rivale höchstens alle (sonst fester Spruch; 0 = ohne Pause)', unit: 'min', min: 0, max: 1440 }],
  // Leitstand (opsdesk.js): ohne Modell kommen Zusammenfassung und Entwürfe aus Vorlagen
  opsSummaryLlm:   [true, { group: 'KI-Funktionen', label: 'Admin: Tageszusammenfassung vom Sprachmodell formulieren lassen (sonst Kennzahlenliste)' }],
  opsAutoSummary:  [true, { group: 'KI-Funktionen', label: 'Admin: Tageszusammenfassung nach Handelsschluss automatisch vorbereiten' }],
  opsDraftLlm:     [true, { group: 'KI-Funktionen', label: 'Admin: Entwürfe für Ankündigungen vom Sprachmodell formulieren lassen (sonst Vorlage)' }],
  opsLlmPerHour:   [num('OPS_LLM_PER_HOUR', 20), { group: 'KI-Funktionen', label: 'Admin-Helfer: höchstens so viele Anfragen je Zweck', unit: 'je Std.', min: 0, max: 200 }],
  mwLlm:           [true, { group: 'KI-Funktionen', label: 'Marktanalyse: kurze Einschätzung vom Sprachmodell formulieren lassen (sonst Offline-Text)' }],
  mwLlmPerHour:    [6, { group: 'KI-Funktionen', label: 'Marktanalyse: höchstens so viele Anfragen je Zweck (Admin, Spieler)', unit: 'je Std.', min: 0, max: 60 }],
  // Team Bühne (stage.js): ohne Sprachmodell gelten immer die regelbasierten Vorlagen
  stageReviewLlm:        [true, { group: 'KI-Funktionen', label: 'Saisonrückblick: persönlichen Erzähltext vom Sprachmodell formulieren lassen' }],
  stageReviewPerHour:    [num('STAGE_REVIEW_PER_HOUR', 30), { group: 'KI-Funktionen', label: 'Saisonrückblick: höchstens so viele Anfragen', unit: 'je Std.', min: 0, max: 1000 }],
  stagePoliticsLlm:      [true, { group: 'Politik: KI-Texte', label: 'Reden vom Sprachmodell formulieren lassen: Parlamentsdebatte (drei bis vier Fraktionen), Regierungserklärung, Misstrauensvotum, Wahlkampfaussagen' }],
  stagePoliticsPerHour:  [num('STAGE_POLITICS_PER_HOUR', 20), { group: 'Politik: KI-Texte', label: 'Politik-Texte (Reden): höchstens so viele Anfragen', unit: 'je Std.', min: 0, max: 500 }],
  stageInterviews:       [true, { group: 'KI-Funktionen', label: 'Rivalen geben nach großen Tagesgewinnen oder -verlusten Interviews' }],
  stageInterviewLlm:     [true, { group: 'KI-Funktionen', label: 'Rivalen-Interviews: Antworten vom Sprachmodell formulieren lassen' }],
  stageInterviewPerHour: [num('STAGE_INTERVIEW_PER_HOUR', 12), { group: 'KI-Funktionen', label: 'Rivalen-Interviews: höchstens so viele Anfragen', unit: 'je Std.', min: 0, max: 200 }],
  stageInterviewMovePct: [3, { group: 'KI-Funktionen', label: 'Rivalen-Interviews: ab dieser Tagesveränderung des Depots', unit: '%', min: 0.5, max: 50 }],
  stageInterviewsPerDay: [4, { group: 'KI-Funktionen', label: 'Rivalen-Interviews: höchstens so viele je Handelstag', min: 0, max: 20 }],
  // KI-Funktionen – Börsencoach und Hilfe-Chat (coach.js); ohne Sprachmodell antworten beide mit Vorlagen
  coachEnabled:       [true, { group: 'KI-Funktionen', label: 'Börsencoach: Hinweise zum eigenen Depot, Tagesnotiz und Fragen an den Coach' }],
  coachLlm:           [true, { group: 'KI-Funktionen', label: 'Börsencoach: Sprachmodell formuliert Tagesnotiz und Antworten (sonst regelbasierte Vorlage)' }],
  coachLlmPerHour:    [num('COACH_LLM_PER_HOUR', 40), { group: 'KI-Funktionen', label: 'Börsencoach: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 2000 }],
  coachHelpEnabled:   [true, { group: 'KI-Funktionen', label: 'Hilfe-Chat: Fragen zum Spiel, beantwortet aus Handbuch, Glossar und Bereichshilfen' }],
  coachHelpLlm:       [true, { group: 'KI-Funktionen', label: 'Hilfe-Chat: Sprachmodell formuliert die Antwort (sonst Liste der besten Treffer)' }],
  coachHelpLlmPerHour:[num('COACH_HELP_LLM_PER_HOUR', 60), { group: 'KI-Funktionen', label: 'Hilfe-Chat: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 2000 }],
  coachAskPerPlayer:  [10, { group: 'KI-Funktionen', label: 'Fragen an Coach und Hilfe-Chat je Spieler mit Sprachmodell (darüber: Antwort aus der Vorlage)', unit: 'je Std.', min: 0, max: 200 }],
  // Presse (press.js): Firmenmeldungen und Börsenzeitung – ohne Modell bleiben die regelbasierten Texte
  pressNewsLlm:      [true, { group: 'KI-Funktionen', label: 'Firmenmeldungen: Meldungstext vom Sprachmodell ausformulieren lassen (Fakten bleiben aus dem Spiel) – braucht die KI-Auswertung' }],
  pressNewsPerHour:  [num('PRESS_NEWS_PER_HOUR', 30), { group: 'KI-Funktionen', label: 'Firmenmeldungen: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 500 }],
  pressPaper:        [true, { group: 'KI-Funktionen', label: 'Börsenzeitung „Die Schlussglocke“ erscheinen lassen (Hauptschalter für alle Ausgaben)' }],
  pressPaperAbend:   [true, { group: 'KI-Funktionen', label: 'Börsenzeitung: Abendausgabe nach jedem Handelsschluss' }],
  pressPaperWochenende: [true, { group: 'KI-Funktionen', label: 'Börsenzeitung: Wochenendausgabe am Samstag (Wochenrückblick)' }],
  pressPaperWochenendeAt: ['10:00', { group: 'KI-Funktionen', label: 'Börsenzeitung: Wochenendausgabe erscheint samstags um (Zeitzone der Börse)', unit: 'Uhrzeit', pattern: /^([01]\d|2[0-3]):[0-5]\d$/ }],
  pressPaperSonntag: [true, { group: 'KI-Funktionen', label: 'Börsenzeitung: Sonntagsausgabe (Vorschau auf die Woche)' }],
  pressPaperSonntagAt: ['18:00', { group: 'KI-Funktionen', label: 'Börsenzeitung: Sonntagsausgabe erscheint sonntags um (Zeitzone der Börse)', unit: 'Uhrzeit', pattern: /^([01]\d|2[0-3]):[0-5]\d$/ }],
  pressPaperFirmen: [true, { group: 'KI-Funktionen', label: 'Börsenzeitung: Wochenzeitung „Firmen der Woche“ am Sonntag (Vorstandswechsel, Wenden, Aktivisten, Prognosen, Produkte, Übernahmen, Zeugnisse – mit Fortsetzungen)' }],
  pressPaperFirmenAt: ['11:00', { group: 'KI-Funktionen', label: 'Börsenzeitung: „Firmen der Woche“ erscheint sonntags um (Zeitzone der Börse)', unit: 'Uhrzeit', pattern: /^([01]\d|2[0-3]):[0-5]\d$/ }],
  pressPaperFeiertag: [true, { group: 'KI-Funktionen', label: 'Börsenzeitung: Feiertagsausgabe an börsenfreien Werktagen' }],
  pressPaperFeiertagAt: ['10:00', { group: 'KI-Funktionen', label: 'Börsenzeitung: Feiertagsausgabe erscheint um (Zeitzone der Börse)', unit: 'Uhrzeit', pattern: /^([01]\d|2[0-3]):[0-5]\d$/ }],
  pressPaperMorgen:  [true, { group: 'KI-Funktionen', label: 'Börsenzeitung: Morgenausgabe an Handelstagen in der Vorbörse (Spieler abonnieren sie einzeln, ab Werk aus)' }],
  pressPaperMorgenMin: [30, { group: 'KI-Funktionen', label: 'Börsenzeitung: Morgenausgabe so lange vor der Eröffnung (frühestens zur Vorbörse)', unit: 'min', min: 5, max: 240 }],
  pressPaperLlm:     [true, { group: 'KI-Funktionen', label: 'Börsenzeitung: Artikel vom Sprachmodell formulieren lassen – braucht die KI-Auswertung' }],
  pressPaperPerHour: [num('PRESS_PAPER_PER_HOUR', 12), { group: 'KI-Funktionen', label: 'Börsenzeitung: höchstens so viele Anfragen ans Sprachmodell (bis zu 6 je Ausgabe)', unit: 'je Std.', min: 0, max: 200 }],
  pressPaperKeep:    [8, { group: 'KI-Funktionen', label: 'Börsenzeitung: Archiv – Ausgaben aller Arten der letzten so vielen Kalendertage (höchstens 3 je Tag)', unit: 'Tage', min: 1, max: 30 }],
  // Pressemitteilungen der Computerfirmen (firmpress.js): Ad-hoc-Mitteilungen und ausführliche Pressemitteilungen bei
  // einschneidenden Ereignissen – Vorlage sofort, das Sprachmodell formuliert nach (Fakten bleiben aus dem Spiel)
  npcPress:          [true, { group: 'KI-Funktionen', label: 'Pressemitteilungen der Firmen: Computerfirmen veröffentlichen bei einschneidenden Ereignissen Ad-hoc- und Pressemitteilungen (nur Text, keine Kurswirkung)' }],
  npcPressLlm:       [true, { group: 'KI-Funktionen', label: 'Pressemitteilungen der Firmen: Text vom Sprachmodell formulieren lassen (sonst regelbasierte Vorlage) – braucht die KI-Auswertung' }],
  npcPressPerHour:   [num('NPC_PRESS_PER_HOUR', 20), { group: 'KI-Funktionen', label: 'Pressemitteilungen der Firmen: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 500 }],
  npcPressKeep:      [6, { group: 'KI-Funktionen', label: 'Pressemitteilungen der Firmen: Archiv – so viele Mitteilungen je Firma aufbewahren', unit: 'Mitteilungen', min: 1, max: 30 }],
  npcPressCooldownDays: [3, { group: 'KI-Funktionen', label: 'Pressemitteilungen der Firmen: Abstand zwischen zwei ausführlichen Pressemitteilungen einer Firma (sonst nur Ad-hoc-Mitteilung)', unit: 'Handelstage', min: 0, max: 60 }],
  npcPressPmPerDay:  [10, { group: 'KI-Funktionen', label: 'Pressemitteilungen der Firmen: höchstens so viele ausführliche Pressemitteilungen je Handelstag (alle Firmen; darüber nur Ad-hoc-Mitteilungen)', min: 0, max: 100 }],
  // Analystenreaktion auf Mitteilungen der Firmen (analystreact.js): Einstufung und Kursziel eines Analysehauses aus den
  // Fakten der Mitteilung – nur Text und eine Meldung ohne Kurswirkung (docs/BALANCING.md §47)
  npcAnalystReact:   [true, { group: 'KI-Funktionen', label: 'Analystenreaktion: Nach einschneidenden Mitteilungen der Firmen reagiert ein Analysehaus mit Einstufung und Kursziel (nur Text, keine Kurswirkung)' }],
  npcAnalystLlm:     [true, { group: 'KI-Funktionen', label: 'Analystenreaktion: Text vom Sprachmodell glätten lassen (sonst regelbasierte Vorlage) – braucht die KI-Auswertung' }],
  npcAnalystPerHour: [num('NPC_ANALYST_PER_HOUR', 10), { group: 'KI-Funktionen', label: 'Analystenreaktion: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 200 }],
  npcAnalystPerDay:  [8, { group: 'KI-Funktionen', label: 'Analystenreaktion: höchstens so viele Reaktionen je Handelstag (alle Firmen; je Firma höchstens eine am Tag)', min: 0, max: 50 }],
  // Watchlist-Alarme (watchalerts.js): Firmenereignisse zu Werten aus Watchlist und Depot, je Spieler gebündelt und gedeckelt
  watchAlerts:       [true, { group: 'Spieler & Saison', label: 'Watchlist-Alarme: Hinweise zu Strategie-, Vorstands- und Phasenwechsel, Produktterminen, Aktivisten, Ausblick und Mitteilungen der Werte aus Watchlist und Depot' }],
  watchAlertsPerDay: [5, { group: 'Spieler & Saison', label: 'Watchlist-Alarme: höchstens so viele Einzelhinweise je Spieler und Handelstag (der Rest kommt gesammelt zum Handelsschluss)', min: 1, max: 30 }],
  pressPaperMailWaitSec: [180, { group: 'KI-Funktionen', label: 'Börsenzeitung per E-Mail: höchstens so lange auf die Modelltexte warten', unit: 's', min: 0, max: 1800 }],
  // Team Einstieg: geführter Einstieg (onboarding.js) und Trade-Auswertung (tradejournal.js)
  onbEnabled:        [true, { group: 'Spieler & Saison', label: 'Geführter Einstieg: neue Spieler bekommen in der ersten Woche kleine Aufgaben mit Erfahrungspunkten' }],
  onbStaged:         [true, { group: 'Spieler & Saison', label: 'Geführter Einstieg: Aufgaben auf die ersten Handelstage verteilen (Tag 1 Kauf und Limit, Tag 2 Stopp und Zeitung, Tag 3 Streuen, Tag 4 Tipps, Tag 5 Coach) – früher Erledigtes zählt am Tag der Aufgabe' }],
  onbDays:           [5, { group: 'Spieler & Saison', label: 'Geführter Einstieg: Dauer ab Registrierung (der Anmeldetag zählt nicht mit)', unit: 'Handelstage', min: 1, max: 30 }],
  journalEnabled:    [true, { group: 'Spieler & Saison', label: 'Trade-Auswertung im Depot (Trefferquote, Haltedauer, Branchen, Verhaltensmuster)' }],
  journalCoachLlm:   [true, { group: 'KI-Funktionen', label: 'Trade-Auswertung: Börsencoach erklärt sie mit dem Sprachmodell (sonst regelbasierte Vorlage; zählt zum Budget des Coaches)' }],
  // Werkstatt (kistyle.js): Ton, Länge und Stilwunsch je KI-Funktion, Rundungs-Toleranz der Zahlenprüfung (Präfix ki…)
  ...styleSchema(),
  // Sonderereignisse (specialevents.js): Sonderturniere am Wochenende, Saisonfinale-Woche, Abschnitt in der Zeitung
  evtWeekendTour:     [true, { group: 'Turniere', label: 'Sonderturnier zum Wochenende automatisch anlegen' }],
  evtWeekendSet:      ['weekend', { group: 'Turniere', label: 'Wochenend-Sonderturnier: Arten im Wechsel', enum: { weekend: 'Wochenend-Modi (Krypto, Montags-Tipp, Wochenend-Portfolio)', classic: 'Sondermodi (Nur Nebenwerte, Ohne Hebel, Branchen-Duell)', all: 'alle sechs im Wechsel' } }],
  evtWeekendType:     ['rotate', { group: 'Turniere', label: 'Art des Wochenend-Sonderturniers', enum: { rotate: 'im Wechsel (siehe oben)', crypto: 'Krypto', montip: 'Montags-Tipp', wkpf: 'Wochenend-Portfolio', smallcaps: 'Nur Nebenwerte', nolever: 'Ohne Hebel', sectorduel: 'Branchen-Duell' } }],
  evtWeekendSize:     [8, { group: 'Turniere', label: 'Teilnehmer Sonderturnier (4, 8 oder 16)', unit: 'Spieler', min: 4, max: 16 }],
  evtWeekendRoundMin: [240, { group: 'Turniere', label: 'Rundendauer Sonderturnier (nächste erlaubte Battle-Dauer)', unit: 'min', min: 5, max: 10_080 }],
  evtWeekendAnnounceHour: [12, { group: 'Turniere', label: 'Sonderturnier: Ankündigung freitags ab (Echtzeit; Anmeldeschluss Samstag 18 Uhr, Sondermodi mit Handel zum Beginn des Wochenendhandels)', unit: 'Uhr', min: 0, max: 23 }],
  evtWeekendSignupHours: [6, { group: 'Turniere', label: 'Sonderturnier: Anmeldefrist im Zeitraffer', unit: 'Std.', min: 0.1, max: 72 }],
  evtSpecialWinXp:    [200, { group: 'Turniere', label: 'XP zusätzlich für den Sieg in einem Sonderturnier', unit: 'XP', min: 0, max: 10_000 }],
  evtFinaleDays:      [7, { group: 'Turniere', label: 'Saisonfinale-Woche: so viele Tage vor Saisonende mit eigener Wertung (0 = aus; höchstens ein Drittel der Saison)', unit: 'Tage', min: 0, max: 30 }],
  evtFinaleMinTrades: [3, { group: 'Turniere', label: 'Saisonfinale-Woche: Mindest-Trades für die Wertung', unit: 'Trades', min: 0, max: 100 }],
  evtFinaleXp:        [500, { group: 'Turniere', label: 'Saisonfinale-Woche: XP für Platz 1 (Platz 2: 60 %, Platz 3: 30 %)', unit: 'XP', min: 0, max: 10_000 }],
  evtPress:           [true, { group: 'Turniere', label: 'Sonderereignisse in der Börsenzeitung kommentieren' }],
  // Team Volk (popvoice.js): Texte zur Bevölkerung – Zahlen bleiben regelbasiert, ohne Modell erscheinen Vorlagen (Präfix pop…)
  popWeekReport:     [true, { group: 'KI-Funktionen', label: 'Bevölkerung: Stimmungsbericht der Woche (alle fünf Handelstage; am Tag des Berichts auch in der Börsenzeitung)' }],
  popWeekLlm:        [true, { group: 'KI-Funktionen', label: 'Stimmungsbericht: vom Sprachmodell formulieren lassen (sonst Vorlage aus den Zahlen)' }],
  popWeekPerHour:    [num('POP_WEEK_PER_HOUR', 4), { group: 'KI-Funktionen', label: 'Stimmungsbericht: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 100 }],
  popVoicesEvents:   [true, { group: 'KI-Funktionen', label: 'Bürgerstimmen auch zu Inflationssprung, steigender Arbeitslosigkeit, Haushaltskrise, Energiepreis-Schock und Streik-/Protestbeginn' }],
  popVoicesLlm:      [true, { group: 'KI-Funktionen', label: 'Bürgerstimmen zur Konjunktur: vom Sprachmodell formulieren lassen' }],
  popVoicesPerHour:  [num('POP_VOICES_PER_HOUR', 10), { group: 'KI-Funktionen', label: 'Bürgerstimmen zur Konjunktur: höchstens so viele Anfragen', unit: 'je Std.', min: 0, max: 200 }],
  popVoicesPerDay:   [2, { group: 'KI-Funktionen', label: 'Bürgerstimmen zur Konjunktur: höchstens so viele Meldungen je Handelstag', min: 0, max: 10 }],
  popVoicesCoolDays: [5, { group: 'KI-Funktionen', label: 'Bürgerstimmen zur Konjunktur: Abkühlzeit je Anlass', unit: 'Handelstage', min: 1, max: 60 }],
  popProtestLlm:     [true, { group: 'KI-Funktionen', label: 'Protest- und Streikmeldungen vom Sprachmodell ausformulieren lassen (Auslöser, Stärke und Kurswirkung bleiben regelbasiert)' }],
  popProtestPerHour: [num('POP_PROTEST_PER_HOUR', 10), { group: 'KI-Funktionen', label: 'Protest- und Streikmeldungen: höchstens so viele Anfragen', unit: 'je Std.', min: 0, max: 200 }],
  popPollNotes:      [true, { group: 'KI-Funktionen', label: 'Umfrage-Kommentar zur Wählerwanderung (zum Wahlkampfauftakt und kurz vor der Wahl)' }],
  popPollLlm:        [true, { group: 'KI-Funktionen', label: 'Umfrage-Kommentar: vom Sprachmodell formulieren lassen' }],
  popPollPerHour:    [num('POP_POLL_PER_HOUR', 4), { group: 'KI-Funktionen', label: 'Umfrage-Kommentar: höchstens so viele Anfragen', unit: 'je Std.', min: 0, max: 100 }],
  popAskEnabled:     [true, { group: 'KI-Funktionen', label: '„Frag das Volk“: Parteimitglieder testen eine Vorlage vor dem Einbringen (1-mal je Spieler und Handelstag)' }],
  popAskLlm:         [true, { group: 'KI-Funktionen', label: '„Frag das Volk“: Sprachmodell ergänzt Einschätzung und Bürgerstimmen (nur als Hinweis)' }],
  popAskPerHour:     [num('POP_ASK_PER_HOUR', 30), { group: 'KI-Funktionen', label: '„Frag das Volk“: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 1000 }],
  popAskCost:        [500, { group: 'KI-Funktionen', label: '„Frag das Volk“: Kosten je Umfrage (Spielgeld aus dem Hauptdepot)', unit: '€', min: 0, max: 1_000_000 }],
  // ---------- Team Erlebnis (away.js, letters.js, seasongoals.js)
  expAway:            [true, { group: 'Spieler & Saison', label: '„Während du weg warst“: nach längerer Abwesenheit einmalig eine Zusammenfassung zeigen' }],
  expAwayHours:       [12, { group: 'Spieler & Saison', label: '„Während du weg warst“: ab so langer Abwesenheit', unit: 'Std.', min: 1, max: 720 }],
  expLetters:         [true, { group: 'Spieler & Saison', label: 'Leserbriefe an die Börsenzeitung erlauben (Auswahl durch die Spielleitung unter Moderation)' }],
  expLetterMax:       [400, { group: 'Spieler & Saison', label: 'Leserbrief: höchstens so viele Zeichen', unit: 'Zeichen', min: 50, max: 400 }],
  expLettersPerIssue: [3, { group: 'Spieler & Saison', label: 'Leserbriefe je Zeitungsausgabe höchstens', unit: 'Briefe', min: 1, max: 8 }],
  expGoals:           [true, { group: 'Spieler & Saison', label: 'Saisonziele: Spieler wählen zu Saisonbeginn persönliche Ziele (Belohnung: Abzeichen und Erfahrung)' }],
  expGoalsPickDays:   [7, { group: 'Spieler & Saison', label: 'Saisonziele: wählbar bis zu diesem Tag der Saison', unit: 'Tag', min: 1, max: 90 }],
  expGoalsMax:        [2, { group: 'Spieler & Saison', label: 'Saisonziele: so viele Ziele je Spieler', unit: 'Ziele', min: 1, max: 3 }],
  expGoalXp:          [150, { group: 'Spieler & Saison', label: 'Saisonziele: Erfahrungspunkte je erreichtem Ziel', unit: 'XP', min: 0, max: 5000 }],
  // ---------- Karriere über alle Saisons (career.js): nur Prestige, kein Startgeld
  careerOn:           [true, { group: 'Karriere', label: 'Karrierepunkte am Saisonende vergeben (ewige Rangliste, Jahreswertung, Trophäen; nur Prestige, keine Spielwerte)' }],
  careerCap:          [150, { group: 'Karriere', label: 'Höchstens so viele Karrierepunkte je Saison', unit: 'Punkte', min: 10, max: 1000 }],
  careerWRank:        [100, { group: 'Karriere', label: 'Gewicht Gesamtwertung (Perzentil, Podest, Teilnahme)', unit: '%', min: 0, max: 300 }],
  careerWLeague:      [100, { group: 'Karriere', label: 'Gewicht Liga (Stufe, Platz in der Gruppe, Aufstieg)', unit: '%', min: 0, max: 300 }],
  careerWAlpha:       [100, { group: 'Karriere', label: 'Gewicht Rendite gegen den WIBO-10', unit: '%', min: 0, max: 300 }],
  careerWGoals:       [100, { group: 'Karriere', label: 'Gewicht Saisonziele', unit: '%', min: 0, max: 300 }],
  careerWBattle:      [100, { group: 'Karriere', label: 'Gewicht Battles und Turniere', unit: '%', min: 0, max: 300 }],
  careerWFirm:        [100, { group: 'Karriere', label: 'Gewicht eigene Firma (Unternehmer-Rangliste, Meilensteine)', unit: '%', min: 0, max: 300 }],
  careerHintDays:     [3, { group: 'Karriere', label: 'Hinweis „Was bleibt, was startet neu“ so viele Tage vor Saisonende (0 = aus)', unit: 'Tage', min: 0, max: 30 }],
  // Saisonthese (thesis.js): Baustein „Saisonthese“ der Karriere, nur Prestige
  thesisOn:           [true, { group: 'Karriere', label: 'Saisonthese: zu Saisonbeginn eine These zu bis zu 3 Aktien oder einer Branche abgeben (Karriere-Baustein, kein Geld)' }],
  thesisDays:         [5, { group: 'Karriere', label: 'Saisonthese: abgeben bis zu so vielen Handelstagen nach Saisonbeginn', unit: 'Handelstage', min: 1, max: 20 }],
  careerWThesis:      [100, { group: 'Karriere', label: 'Gewicht Saisonthese', unit: '%', min: 0, max: 300 }],
  expAwayLlm:         [true, { group: 'KI-Funktionen', label: '„Während du weg warst“: Einleitungssatz vom Sprachmodell formulieren lassen (sonst Vorlage)' }],
  expLettersLlm:      [true, { group: 'KI-Funktionen', label: 'Leserbriefe: Vorauswahl für die Spielleitung vom Sprachmodell vorschlagen lassen (sonst Regeln)' }],
  expLlmPerHour:      [20, { group: 'KI-Funktionen', label: 'Erlebnis (Rückkehr, Leserbriefe): höchstens so viele Anfragen je Zweck', unit: 'je Std.', min: 0, max: 500 }],
  // Team Wache (multiacct.js): Hinweise auf Mehrfachkonten – nie automatische Sperre
  guardMulti:         [process.env.MULTI_DETECT !== 'off', { group: 'Mehrfachkonten', label: 'Hinweise auf Mehrfachkonten sammeln (Geräte-/Anschluss-Kennung nur als Hash, Werte-Verschiebung, Battle-Absprachen, gekoppelte Anmeldungen)' }],
  guardMinScore:      [30, { group: 'Mehrfachkonten', label: 'Kontenpaare im Admin zeigen ab', unit: 'Punkte', min: 5, max: 100 }],
  guardKeepDays:      [30, { group: 'Mehrfachkonten', label: 'Kennungen und Zeitpunkte aufbewahren (danach gelöscht)', unit: 'Tage', min: 1, max: 180 }],
  guardLoginGapMin:   [3, { group: 'Mehrfachkonten', label: 'Anmeldungen gelten als gekoppelt, wenn sie so dicht beieinander liegen', unit: 'min', min: 1, max: 60 }],
  // Anschluss-Freigabe (multiacct.js): Meldung neuer Paare, Antrag durch Spieler, Freigabe ganzer Anschlüsse
  guardMultiNotify:   [true, { group: 'Mehrfachkonten', label: 'Spielleitung benachrichtigen, wenn ein neues Kontenpaar vom selben Anschluss auftaucht (je Paar einmal, gebündelt)' }],
  guardIpRequests:    [true, { group: 'Mehrfachkonten', label: 'Spieler sehen „Ein anderes Konto spielt von deinem Anschluss“ und können eine Freigabe beantragen (ohne Namen)' }],
  guardGroupMin:      [5, { group: 'Mehrfachkonten', label: 'Ab so vielen Konten an einem Anschluss als Gruppe zeigen (z. B. Schule) – freigeben für alle auf einmal', unit: 'Konten', min: 3, max: 50 }],
  // Team Daten (usage.js, survey.js, privacy.js): Nutzungsstatistik, Umfrage am Saisonende, Datenschutz (Präfix dat…)
  datStats:           [process.env.USAGE_STATS !== 'off', { group: 'Datenschutz & Statistik', label: 'Nutzungsstatistik: anonym je Tag zählen, welche Ansichten und Funktionen genutzt werden (keine Einzelverläufe)' }],
  datStatsKeepDays:   [180, { group: 'Datenschutz & Statistik', label: 'Nutzungsstatistik: Tageszähler aufbewahren', unit: 'Tage', min: 7, max: 3650 }],
  datSelfDelete:      [true, { group: 'Datenschutz & Statistik', label: 'Spieler dürfen ihr Konto selbst löschen (mit Passwort)' }],
  datDeletedName:     ['(gelöschtes Konto)', { group: 'Datenschutz & Statistik', label: 'Platzhaltername gelöschter Konten in Historien, Kommentaren und Ranglisten', maxLen: 30 }],
  datBugDays:         [180, { group: 'Datenschutz & Statistik', label: 'Fehlerberichte löschen nach (0 = nie)', unit: 'Tagen', min: 0, max: 3650 }],
  datOperator:        ['', { group: 'Datenschutz & Statistik', label: 'Datenschutzhinweis: Betreiber (Name und Anschrift; Zeilenumbruch mit Komma)', maxLen: 300 }],
  datContact:         ['', { group: 'Datenschutz & Statistik', label: 'Datenschutzhinweis: Kontakt für Datenschutzfragen (E-Mail)', maxLen: 120 }],
  datPolicyExtra:     ['', { group: 'Datenschutz & Statistik', label: 'Datenschutzhinweis: weitere Hinweise des Betreibers (optional)', maxLen: 2000 }],
  datSurvey:          [true, { group: 'Umfrage am Saisonende', label: 'Kurze, freiwillige Umfrage im Saisonrückblick (einmal je Saison und Spieler, Antworten ohne Kontobezug)' }],
  datSurveyQ1:        ['Was hat dir in dieser Saison am meisten Spaß gemacht?', { group: 'Umfrage am Saisonende', label: 'Frage 1 (Auswahl + Freitext; leer = weglassen)', maxLen: 160 }],
  datSurveyQ1Opts:    [['Handeln an der Börse', 'Politik & Parlament', 'Battles & Turniere', 'Clans & Fonds', 'Börsenzeitung & Nachrichten', 'Ranglisten & Erfolge', 'Coach & Hilfe'], { group: 'Umfrage am Saisonende', label: 'Antworten zu Frage 1', maxItems: 12 }],
  datSurveyQ2:        ['Was hat dich genervt?', { group: 'Umfrage am Saisonende', label: 'Frage 2 (Auswahl + Freitext; leer = weglassen)', maxLen: 160 }],
  datSurveyQ2Opts:    [['Zu kompliziert', 'Zu wenig los', 'Zu viele Hinweise', 'Bedienung auf dem Handy', 'Ladezeiten oder Fehler', 'Andere Spieler', 'Nichts'], { group: 'Umfrage am Saisonende', label: 'Antworten zu Frage 2', maxItems: 12 }],
  datSurveyQ3:        ['Wie gefällt dir WiBoSim insgesamt?', { group: 'Umfrage am Saisonende', label: 'Frage 3 (Note 1–5 Sterne; leer = weglassen)', maxLen: 160 }],
  datSurveyKeepDays:  [730, { group: 'Umfrage am Saisonende', label: 'Antworten aufbewahren (0 = unbegrenzt)', unit: 'Tage', min: 0, max: 3650 }],
  // Team Stufen: Funktionen schrittweise freischalten (unlocks.js, Präfix unl…)
  ...unlSchema(),
  // Team Märkte: Unternehmensanleihen mit fester Fälligkeit (mktbonds.js), Weizen (wheat.js), Krypto-Grenze (cryptocap.js)
  mktCryptoMaxPct:    [25, { group: 'Märkte', label: 'Krypto: höchstens dieser Anteil des Depotwerts als Long-Bestand (0 = keine Grenze; gilt auch für Battle-Depots, Clan-Fonds und Rivalen)', unit: '%', min: 0, max: 100 }],
  mktBondCount:       [6, { group: 'Märkte', label: 'Unternehmensanleihen mit fester Fälligkeit: so viele Emittenten (verschiedene Bonität; 0 = keine neuen)', unit: 'Anleihen', min: 0, max: 12 }],
  mktBondReissue:     [0.6, { group: 'Märkte', label: 'Nach der Fälligkeit: Wahrscheinlichkeit, dass der Emittent eine neue Anleihe begibt', unit: 'Anteil', min: 0, max: 1 }],
  mktBondDebtShare:   [0.1, { group: 'Märkte', label: 'Bei Übernahmen auf Kredit: Anteil der neuen Schulden, der als handelbare Anleihe begeben wird (0 = nie)', unit: 'Anteil', min: 0, max: 0.5 }],
  mktWheatEvents:     [4, { group: 'Märkte', label: 'Weizen: Wetter- und Weltmarktereignisse je Spieljahr (Erntebericht kommt immer)', unit: 'je Jahr', min: 0, max: 12 }],
  // Team Netz (netdelta.js): Datenmenge je Client – Delta-Takt, Schlüsselbilder, Tabs im Hintergrund, Kompression
  netDelta:           [process.env.NET_DELTA !== 'off', { group: 'Netz', label: 'Delta-Takt: Clients, die es können, bekommen je Takt nur die geänderten Marktdaten (sonst die volle Kursliste)' }],
  netKeyEvery:        [num('NET_KEY_EVERY', 300), { group: 'Netz', label: 'Delta-Takt: zur Sicherheit volle Kursliste (Schlüsselbild) an alle alle … Takte (0 = nur bei Verbindung, Lücke oder Anforderung)', unit: 'Takte', min: 0, max: 100_000 }],
  netBgEvery:         [num('NET_BG_EVERY', 30), { group: 'Netz', label: 'Tab im Hintergrund: Marktdaten nur alle … Takte, ohne Orderbuch und Rangliste (0 = wie im Vordergrund)', unit: 'Takte', min: 0, max: 1000 }],
  // Kursfluss (displayticks.js): Zwischenkurse zwischen den Spieltakten, NUR für die Anzeige im Kurschart
  displayTicks:       [process.env.DISPLAY_TICKS !== 'off', { group: 'Zwischenkurse für die Anzeige', label: 'Zwischenkurse zwischen den Spieltakten an den Kurschart schicken (kleine Bewegungen innerhalb von Geld und Brief; nur Anzeige – ohne Wirkung auf Orders, Ausführungen, Stopps, Kursalarme, Hebelprodukte, Rangliste und Kurshistorie; aus = nur echte Kurse)' }],
  displayTickMs:      [num('DISPLAY_TICK_MS', 500), { group: 'Zwischenkurse für die Anzeige', label: 'Takt der Zwischenkurse (nur für Werte, die gerade jemand im Chart offen hat)', unit: 'ms', min: 200, max: 5000 }],
  netDeflate:         [num('NET_DEFLATE', 0), { group: 'Netz', label: 'WebSocket-Kompression (permessage-deflate) für Nachrichten ab … Bytes (0 = aus; kostet CPU, wirkt nach Neustart)', unit: 'Bytes', min: 0, max: 1_000_000 }],
  // Wiborien-Fassung echter Meldungen (wibonews.js): ohne Modell oder bei verworfener Antwort gilt die Vorlage
  wiboNewsLlm:        [true, { group: 'KI-Funktionen', label: 'Echte Meldungen: Wiborien-Fassung vom Sprachmodell schreiben lassen (sonst Vorlage je Thema und Region)' }],
  wiboNewsPerHour:    [num('WIBO_NEWS_PER_HOUR', 30), { group: 'KI-Funktionen', label: 'Echte Meldungen: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 500 }],
  // Team Porträt: Firmenporträt (portrait.js, Präfix prt…)
  prtFazit:           [true, { group: 'KI-Funktionen', label: 'Firmenporträt: Analystenfazit zeigen (aus = Abschnitt entfällt)' }],
  prtFazitLlm:        [true, { group: 'KI-Funktionen', label: 'Firmenporträt: Analystenfazit vom Sprachmodell formulieren lassen (sonst Vorlage aus den Zahlen)' }],
  prtFazitPerHour:    [num('PRT_FAZIT_PER_HOUR', 20), { group: 'KI-Funktionen', label: 'Firmenporträt: höchstens so viele Fazit-Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 500 }],
  prtCacheSec:        [300, { group: 'KI-Funktionen', label: 'Firmenporträt: Seite so lange zwischenspeichern (spart Rechenzeit)', unit: 's', min: 10, max: 3600 }],
  // Team Firmengeschichte: Geschichte & Geschäftsmodell je Firma (story.js, Präfix sty…)
  styEnabled:         [true, { group: 'KI-Funktionen', label: 'Firmengeschichte: Abschnitt „Geschichte & Geschäftsmodell“ zeigen (aus = nur Kurzbeschreibung)' }],
  styLlm:             [true, { group: 'KI-Funktionen', label: 'Firmengeschichte: vom Sprachmodell schreiben lassen (sonst abwechslungsreiche Vorlage aus Bausteinen)' }],
  styPerHour:         [num('STY_PER_HOUR', 12), { group: 'KI-Funktionen', label: 'Firmengeschichte: höchstens so viele Anfragen ans Sprachmodell', unit: 'je Std.', min: 0, max: 200 }],
  styEverySec:        [60, { group: 'KI-Funktionen', label: 'Firmengeschichte: im Hintergrund höchstens eine bestehende Firma je … nachschreiben', unit: 's', min: 10, max: 3600 }],
  // Team App: Web Push aufs Gerät (webpush.js, Präfix push…)
  pushEnabled:        [process.env.WEB_PUSH !== 'off', { group: 'Push-Benachrichtigungen', label: 'Web Push: Spieler können Benachrichtigungen aufs Gerät bekommen, auch wenn WiBoSim geschlossen ist (nur über HTTPS)' }],
  bundleBursts:       [true, { group: 'Push-Benachrichtigungen', label: 'Sammelmeldungen: Hinweise zur Eröffnungsauktion (09:00) und zum Handelsschluss (17:30–17:35) bündeln – ein Push statt vieler' }],
  pushPerHour:        [num('PUSH_PER_HOUR', 12), { group: 'Push-Benachrichtigungen', label: 'Höchstens so viele Pushes je Spieler (weitere Meldungen nur im Posteingang)', unit: 'je Std.', min: 0, max: 120 }],
  pushSubject:        ['', { group: 'Push-Benachrichtigungen', label: 'Kontakt für die Push-Dienste (VAPID „subject“): https-Adresse des Servers oder mailto:-Adresse; leer = „Adresse des Spiels“ (E-Mail), falls https', maxLen: 200, pattern: /^$|^(mailto:|https:\/\/)\S+$/ }],
};

const NEWS_SCHEMA = {
  enabled:           [true, { group: 'Nachrichten', label: 'Echte Nachrichten (RSS) abrufen' }],
  feeds:             [process.env.NEWS_FEEDS ? process.env.NEWS_FEEDS.split(',').map((s) => s.trim()) : DEFAULT_FEEDS, { group: 'Nachrichten', label: 'RSS-Feeds', list: true, url: true, maxItems: 60 }],
  // Standardregion eigener Feeds (feeds.js cleanFeedRegions): { Adresse: inland|europa|usa|asien|welt } – greift nur ohne
  // Schlagwort- und Modellregion (newsanalysis.js toHome); im Admin-Menü als Auswahl je eigenem Feed
  feedRegions:       [{}, { group: 'Nachrichten', label: 'Standardregion eigener Feeds', map: true, maxItems: 60 }],
  intervalMin:       [num('NEWS_INTERVAL_MIN', 5), { group: 'Nachrichten', label: 'Abrufintervall', unit: 'min', min: 1, max: 1440 }],
  simulatedEveryMin: [num('SIM_NEWS_MIN', MODE === 'turbo' ? 3 : 240), { group: 'Nachrichten', label: 'Simulierte Meldung alle (0 = aus)', unit: 'min', min: 0, max: 1440 }],
  llmEnabled:        [process.env.LLM_URL ? true : false, { group: 'KI-Auswertung', label: 'Meldungen zusätzlich von einem Sprachmodell bewerten lassen' }],
  llmUrl:            [process.env.LLM_URL ?? '', { group: 'KI-Auswertung', label: 'Endpunkt (OpenAI-kompatibel, z. B. http://192.168.178.30:11434/v1)', pattern: /^$|^https?:\/\/[^\s]+$/i, url: true }],
  llmModel:          [process.env.LLM_MODEL ?? '', { group: 'KI-Auswertung', label: 'Modell (z. B. qwen2.5:7b, gpt-4o-mini)', maxLen: 120 }],
  llmKey:            [process.env.LLM_API_KEY ?? '', { group: 'KI-Auswertung', label: 'API-Schlüssel (leer bei lokalen Modellen)', secret: true }],
  llmTimeoutSec:     [num('LLM_TIMEOUT_SEC', 25), { group: 'KI-Auswertung', label: 'Zeitlimit je Anfrage', unit: 's', min: 3, max: 180 }],
  llmNoThink:        [process.env.LLM_NO_THINK !== 'off', { group: 'KI-Auswertung', label: 'Denkmodus abschalten (z. B. Qwen3: schneller, Antwort passt ins Tokenlimit)' }],
  llmMinTokens:      [num('LLM_MIN_TOKENS', 600), { group: 'KI-Auswertung', label: 'Mindestens so viele Antwort-Token erlauben', min: 100, max: 8000 }],
  llmOffline:        [false, { group: 'KI-Auswertung', label: 'Sprachmodell aus – nur Offline-Texte (keine Anfragen ans Modell, alle Texte aus dem Offline-Bestand)' }],
  // Text-Werkstatt der Offline-Texte (offtext/werkstatt.js, Admin „Text-Werkstatt“)
  offShadow:         [false, { group: 'KI-Auswertung', label: 'Offline-Schattenmodus: zu jedem Modelltext den passenden Offline-Text mit denselben Daten erzeugen und zum Vergleich ablegen' }],
  offLearn:          [true, { group: 'KI-Auswertung', label: 'Bausteine aus Modelltexten lernen (nur Vorschläge – live erst nach Freigabe in der Text-Werkstatt)' }],
  offRatePlayers:    [true, { group: 'KI-Auswertung', label: 'Spieler dürfen Texte ohne Sprachmodell mit Daumen hoch/runter bewerten' }],
  llmMaxParallel:    [num('LLM_MAX_PARALLEL', 1), { group: 'KI-Auswertung', label: 'Gleichzeitige Anfragen ans Modell', min: 1, max: 8 }],
  llmQueueMax:       [num('LLM_QUEUE_MAX', 40), { group: 'KI-Auswertung', label: 'Warteschlange höchstens', unit: 'Anfragen', min: 1, max: 500 }],
  // faire Teilung (llmhub.js): kein Zweck belegt das Modell allein – mehr Anfragen entstehen dadurch nicht
  llmFair:           [process.env.LLM_FAIR !== 'off', { group: 'KI-Auswertung', label: 'Faire Teilung: bei gleichem Vorrang kommt der Zweck zuerst dran, der in dieser Stunde am wenigsten Anfragen hatte' }],
  llmFairShare:      [num('LLM_FAIR_SHARE', 25), { group: 'KI-Auswertung', label: 'Faire Teilung: ein Zweck bekommt höchstens diesen Anteil der Anfragen einer Stunde, solange andere warten (bzw. vom Gesamtbudget)', unit: '%', min: 5, max: 100 }],
  llmQueueShare:     [num('LLM_QUEUE_SHARE', 25), { group: 'KI-Auswertung', label: 'Faire Teilung: ein Zweck belegt höchstens diesen Anteil der Warteschlange (Anfragen, auf die Spieler warten, ausgenommen)', unit: '%', min: 5, max: 100 }],
  llmPerHourTotal:   [num('LLM_PER_HOUR_TOTAL', 0), { group: 'KI-Auswertung', label: 'Gesamtbudget aller Zwecke je Stunde (0 = keins; jeder Zweck dann höchstens sein Anteil davon)', unit: 'Anfragen', min: 0, max: 20000 }],
  llmBreakerFails:   [num('LLM_BREAKER_FAILS', 3), { group: 'KI-Auswertung', label: 'Sicherung löst aus nach Fehlschlägen in Folge', min: 1, max: 20 }],
  llmBreakerSec:     [num('LLM_BREAKER_SEC', 60), { group: 'KI-Auswertung', label: 'Erste Sperrzeit nach Auslösen (verdoppelt sich bis 30 min)', unit: 's', min: 5, max: 1800 }],
  llmRetry:          [process.env.LLM_RETRY !== 'off', { group: 'KI-Auswertung', label: 'Nach einer Ablehnung durch die Prüfung einmal mit dem Grund als Hinweis neu fragen (gleiche Prüfung, zählt aufs Stundenbudget des Zwecks)' }],
  llmRetryQueueMax:  [num('LLM_RETRY_QUEUE_MAX', 2), { group: 'KI-Auswertung', label: 'Zweiter Versuch für Hintergrundtexte nur, solange höchstens so viele Anfragen warten', unit: 'Anfragen', min: 0, max: 100 }],
  // Bildmodell (imagegen.js, docs/BILDMODELL.md): Fotos zu Meldungen von einem Bildmodell (OpenAI-kompatibel, /images/generations);
  // ohne Modell, bei Fehlern oder nach einer Ablehnung bleibt das gezeichnete Bild
  bildOn:            [!!process.env.IMAGE_LLM_URL, { group: 'Bildmodell', label: 'Bilder zu Meldungen von einem Bildmodell erzeugen lassen (sonst und als Ersatz: gezeichnete Bilder)' }],
  bildUrl:           [process.env.IMAGE_LLM_URL ?? '', { group: 'Bildmodell', label: 'Endpunkt des Bildmodells (OpenAI-kompatibel, z. B. http://192.168.178.171:4000/v1)', pattern: /^$|^https?:\/\/[^\s]+$/i, url: true }],
  bildModel:         [process.env.IMAGE_LLM_MODEL ?? 'qwen-image-2.1', { group: 'Bildmodell', label: 'Modellname des Bildmodells', maxLen: 120 }],
  bildKey:           [process.env.IMAGE_LLM_KEY ?? '', { group: 'Bildmodell', label: 'API-Schlüssel des Bildmodells (leer, wenn keiner nötig ist)', secret: true }],
  bildSize:          ['1024x576', { group: 'Bildmodell', label: 'Angefragte Bildgröße (gespeichert wird 960 × 540; Firmenbilder siehe nächste Zeile)', enum: { '1024x576': '1024 × 576 (16:9, Standard)', '1280x720': '1280 × 720 (16:9)', '1344x768': '1344 × 768 (16:9)', '1664x928': '1664 × 928 (16:9, groß)', '1024x1024': '1024 × 1024 (quadratisch, wird zugeschnitten)' } }],
  bildFirmSize:      ['1664x928', { group: 'Bildmodell', label: 'Angefragte Größe für Firmensitze und Firmenbilder (gespeichert bis 1600 × 900; größer dauert je Bild länger)', enum: { '1664x928': '1664 × 928 (16:9, Standard)', '1344x768': '1344 × 768 (16:9)', '1280x720': '1280 × 720 (16:9)', gleich: 'wie die übrigen Bilder' } }],
  bildPerHour:       [30, { group: 'Bildmodell', label: 'Höchstens so viele Anfragen ans Bildmodell', unit: 'je Std.', min: 1, max: 600 }],
  bildTimeoutSec:    [120, { group: 'Bildmodell', label: 'Zeitlimit je Bild', unit: 's', min: 10, max: 600 }],
  bildNews:          [true, { group: 'Bildmodell', label: 'Bilder für Meldungen der Nachrichtenliste' }],
  bildZeitung:       [true, { group: 'Bildmodell', label: 'Bilder für die Titelseite der Zeitung (Aufmacher und bis zu zwei Nebengeschichten je Ausgabe)' }],
  bildSzenen:        [true, { group: 'Bildmodell', label: 'Bilder für Szenen der Bevölkerung (Proteste und Streiks nach Ort, Thema, Gruppe, Größe und Jahreszeit; Alltag auf Markt, Café und Park je Jahreszeit; gleiche Kombination, gleiches Foto)' }],
  bildMotive:        [true, { group: 'Bildmodell', label: 'Bilder für Pressemitteilungen, Posteingang und Gesetzesvorlagen (je Szenenmotiv ein Foto bei Tag; die gerade gezeigten Motive zuerst; kein Text der Meldungen geht ans Bildmodell)' }],
  bildNachholen:     [true, { group: 'Bildmodell', label: 'Ältere Bilder nachholen: Meldungen und Zeitungsartikel, die noch das gezeichnete Bild zeigen, bekommen nach und nach ein Foto, sobald das Bildmodell erreichbar ist (aus dem Rest des Stundenbudgets)' }],
  bildFirmen:        [true, { group: 'Bildmodell', label: 'Bilder für Firmensitze (je Firma ein Foto bei Tag zur Stufe, auch in Krise und mit Baustelle; jede Firma mit eigenem Gebäude; Spielerfirmen zuerst)' }],
  bildFirmSzenen:    [true, { group: 'Bildmodell', label: 'Bilder aus den Spielerfirmen (je Firma Halle oder Büro, Team, Vorstand, Lager und jedes Produkt; Hauptversammlung, Spatenstich und Markteinführung gemeinsam je Branche und Stufe; kein Text der Spieler geht ans Bildmodell)' }],
  bildFirmSzenenAnteil: [25, { group: 'Bildmodell', label: 'Firmenbilder: höchstens dieser Anteil des Stundenbudgets (im Nachtlauf ohne Grenze)', unit: '%', min: 5, max: 100 }],
  bildOrte:          [true, { group: 'Bildmodell', label: 'Bilder für Orte (je Region drei Tagesansichten: Landschaft, Hauptort, Wirtschaft; je Stadt mit Firmensitz ein Ortsbild; Städte der Spielerfirmen zuerst)' }],
  bildNachtVon:      [1, { group: 'Bildmodell', label: 'Nachtlauf: fehlende Bilder ohne Stundengrenze nachholen ab (Ortszeit des Spiels; gleich „bis“ = aus)', unit: 'Uhr', min: 0, max: 23 }],
  bildNachtBis:      [4, { group: 'Bildmodell', label: 'Nachtlauf: bis (Uhr, Ortszeit des Spiels)', unit: 'Uhr', min: 0, max: 23 }],
  bildEditModel:     ['', { group: 'Bildmodell', label: 'Bildmodell für Bearbeitung (freundliche und besorgte Porträts aus dem ernsten Foto; leer = dasselbe Bildmodell)' }],
  bildPersonen:      [true, { group: 'Bildmodell', label: 'Porträtfotos erfundener Figuren (Vorstände, Politik, Bürgerstimmen; je Person ernst, freundlich und besorgt; Schlüsselpersonen der Spielerfirmen zuerst; Spieler behalten ihren Avatar)' }],
  bildCheckModel:    ['', { group: 'Bildmodell', label: 'Prüfmodell mit Bildverständnis (prüft jedes Bild auf Schrift, Logos, Flaggen, echte Personen, Gewalt; leer = keine automatische Prüfung)', maxLen: 120 }],
  bildCheckUrl:      ['', { group: 'Bildmodell', label: 'Endpunkt des Prüfmodells (leer = derselbe wie beim Bildmodell, gleicher Schlüssel)', pattern: /^$|^https?:\/\/[^\s]+$/i, url: true }],
};

// Echte Energiedaten (energydata.js, energy.js): Strom und Gas in Deutschland setzen langsam die Richtung für Energie-,
// Versorger- und Industriewerte. Ein optionaler Schlüssel für AGSI+ kommt nur aus der Umgebung (GIE_API_KEY), nie aus dem Admin-Menü.
const ENERGY_SCHEMA = {
  enabled:      [process.env.ENERGY !== 'off', { group: 'Energiedaten', label: 'Echte Energiedaten (Strom und Gas) abrufen und im Spiel wirken lassen' }],
  strength:     [['leicht', 'spuerbar', 'stark'].includes(process.env.ENERGY_STRENGTH) ? process.env.ENERGY_STRENGTH : 'spuerbar', { group: 'Energiedaten', label: 'Stärke der Wirkung auf Kurse, Gaspreis und Bevölkerung', enum: { leicht: 'Leicht', spuerbar: 'Spürbar (Standard)', stark: 'Stark' } }],
  intervalMin:  [num('ENERGY_INTERVAL_MIN', 60), { group: 'Energiedaten', label: 'Abrufintervall', unit: 'min', min: 15, max: 1440 }],
  historyYears: [3, { group: 'Energiedaten', label: 'Jahre für das saisonale Normal (dieselben Kalendertage früherer Jahre)', unit: 'Jahre', min: 1, max: 6 }],
  power:        [true, { group: 'Energiedaten', label: 'Quelle Strom: Verbrauch, Erzeugung nach Energieträgern, Großhandelspreis' }],
  gas:          [true, { group: 'Energiedaten', label: 'Quelle Gas: wöchentlicher Gasverbrauch' }],
  storage:      [true, { group: 'Energiedaten', label: 'Quelle Gas: Füllstand der Gasspeicher' }],
  news:         [true, { group: 'Energiedaten', label: 'Spielmeldungen bei deutlichen Abweichungen vom Normal' }],
  newsGapHours: [12, { group: 'Energiedaten', label: 'Mindestabstand zwischen zwei Energie-Meldungen', unit: 'Std.', min: 1, max: 168 }],
};

const SMTP_SCHEMA = {
  host:    [process.env.SMTP_HOST ?? '', { group: 'E-Mail', label: 'SMTP-Server' }],
  port:    [num('SMTP_PORT', 587), { group: 'E-Mail', label: 'Port', min: 1, max: 65535 }],
  tls:     [process.env.SMTP_TLS ?? (process.env.SMTP_SECURE === 'true' ? 'ssl' : 'auto'), { group: 'E-Mail', label: 'Verschlüsselung (iCloud, Gmail, GMX, web.de, Outlook: STARTTLS)', enum: {
    auto: 'Automatisch', starttls: 'STARTTLS (Port 587)', ssl: 'SSL/TLS (Port 465)', none: 'Keine (nur Heimnetz)' } }],
  user:    [process.env.SMTP_USER ?? '', { group: 'E-Mail', label: 'Benutzer (vollständige E-Mail-Adresse)' }],
  pass:    [process.env.SMTP_PASS ?? '', { group: 'E-Mail', label: 'Passwort (bei iCloud/Gmail: app-spezifisches Passwort)', secret: true }],
  from:    [process.env.SMTP_FROM ?? '', { group: 'E-Mail', label: 'Absender (leer = Benutzer; muss bei iCloud/Gmail deine Adresse oder ein Alias sein)' }],
  bugTo:   [process.env.ADMIN_EMAIL ?? '', { group: 'E-Mail', label: 'Fehlerberichte an (leer = alle Admins mit E-Mail-Adresse)' }],
  baseUrl: [process.env.BASE_URL ?? 'http://192.168.178.21:8086', { group: 'E-Mail', label: 'Adresse des Spiels (für Links)', url: true }],
};

// Datenpflege (upkeep.js): alte Daten ausdünnen und die Datenbank verdichten – für lange Laufzeit auf SD-Karten.
// Journal, Steuer, Ranglisten und Erfolge der Spieler werden nie gelöscht.
const UPKEEP_SCHEMA = {
  enabled:            [process.env.UPKEEP !== 'off', { group: 'Datenpflege', label: 'Tägliche Datenpflege (alte Daten ausdünnen, Datenbank verdichten) – läuft nur bei geschlossener Börse' }],
  hour:               [num('UPKEEP_HOUR', 3), { group: 'Datenpflege', label: 'Uhrzeit der Datenpflege (Zeitzone der Börse)', unit: 'Uhr', min: 0, max: 23 }],
  barsWeeklyDays:     [756, { group: 'Datenpflege', label: 'Tagesbalken älter als … zu Wochenbalken verdichten (0 = nie; mindestens 420, damit Jahres- und Indexverläufe unberührt bleiben)', unit: 'Handelstage', min: 0, max: 10_000 }],
  delistedWeeklyDays: [60, { group: 'Datenpflege', label: 'Kursverlauf von der Börse genommener Aktien nach … auf Wochenwerte verdichten (0 = nie)', unit: 'Handelstage', min: 0, max: 2000 }],
  auditDays:          [365, { group: 'Datenpflege', label: 'Audit-Log: Einträge löschen nach (0 = nie)', unit: 'Tagen', min: 0, max: 3650 }],
  deletedDays:        [30, { group: 'Datenpflege', label: 'Gelöschte Kommentare und Nachrichten endgültig entfernen nach (0 = nie)', unit: 'Tagen', min: 0, max: 3650 }],
  reportsDays:        [365, { group: 'Datenpflege', label: 'Erledigte Meldungen (Nachrichten) entfernen nach (0 = nie)', unit: 'Tagen', min: 0, max: 3650 }],
  dmDays:             [0, { group: 'Datenpflege', label: 'Private Nachrichten zwischen Spielern löschen nach (0 = nie)', unit: 'Tagen', min: 0, max: 3650 }],
  rivalFillSeasons:   [2, { group: 'Datenpflege', label: 'Journal der Rivalen: nur die letzten … Saisons behalten (0 = alles; Spieler-Journale bleiben immer)', unit: 'Saisons', min: 0, max: 100 }],
  orphanFills:        [true, { group: 'Datenpflege', label: 'Journal gelöschter Konten entfernen' }],
  vacuumDays:         [30, { group: 'Datenpflege', label: 'Datenbank vollständig neu schreiben (VACUUM) höchstens alle (0 = nie; frei gewordener Platz wird sonst täglich schrittweise zurückgegeben)', unit: 'Tage', min: 0, max: 365 }],
  // Team Betrieb (backupsync.js): Sicherungen außer Haus und Warnungen zu Speicherplatz und Wachstum
  sysBackupDir:       [process.env.BACKUP_DIR ?? '', { group: 'Sicherung außer Haus', label: 'Zielordner für Kopien der täglichen Sicherung (absoluter Pfad im Container, z. B. /backup-nas; leer = aus)', pattern: /^$|^\/(?!(?:.*\/)?\.\.(?:\/|$))[^\0]*$/, maxLen: 300 }],
  sysBackupKeep:      [num('BACKUP_KEEP', 14), { group: 'Sicherung außer Haus', label: 'Im Zielordner so viele Kopien behalten (die ältesten werden gelöscht)', unit: 'Kopien', min: 1, max: 365 }],
  sysBackupSameDisk:  [false, { group: 'Sicherung außer Haus', label: 'Auch kopieren, wenn der Zielordner auf demselben Datenträger wie die Spieldaten liegt (sonst Warnung: NAS/USB nicht eingehängt?)' }],
  sysBackupMaxAgeH:   [48, { group: 'Sicherung außer Haus', label: 'Warnen, wenn die letzte erfolgreiche Kopie älter ist als (0 = nie)', unit: 'Std.', min: 0, max: 720 }],
  sysWarnFreeMb:      [1024, { group: 'Sicherung außer Haus', label: 'Warnen, wenn auf SD-Karte oder Ziel weniger frei ist als', unit: 'MB', min: 0, max: 1_000_000 }],
  sysWarnFreePct:     [10, { group: 'Sicherung außer Haus', label: 'Warnen, wenn auf SD-Karte oder Ziel weniger frei ist als (Anteil)', unit: '%', min: 0, max: 90 }],
  sysWarnGrowthMb:    [20, { group: 'Sicherung außer Haus', label: 'Warnen, wenn die Datenbank im Schnitt der letzten 7 Tage stärker wächst als (0 = nie)', unit: 'MB/Tag', min: 0, max: 10_000 }],
  // Team Wache (restoreprobe.js, sysalerts.js): Wiederherstellungsprobe und Ausfall-Meldungen an die Spielleitung
  sysProbeEnabled:    [process.env.RESTORE_PROBE !== 'off', { group: 'Sicherung außer Haus', label: 'Wiederherstellungsprobe: neueste Sicherung regelmäßig probeweise öffnen und prüfen (nur bei geschlossener Börse, im Hintergrund)' }],
  sysProbeEveryDays:  [7, { group: 'Sicherung außer Haus', label: 'Wiederherstellungsprobe alle', unit: 'Tage', min: 1, max: 90 }],
  sysAlertEnabled:    [true, { group: 'Ausfall-Meldungen', label: 'Störungen an die Spielleitung melden (Sicherung, Wiederherstellungsprobe, Speicher, Sprachmodell, Spieltakt)' }],
  sysAlertMail:       [true, { group: 'Ausfall-Meldungen', label: 'Per E-Mail (an die Adresse für Fehlerberichte bzw. alle Admins mit E-Mail-Adresse)' }],
  sysAlertTaby:       [true, { group: 'Ausfall-Meldungen', label: 'Als Taby-Erinnerung bei Admins, die Taby verbunden haben (kommt an, solange das Spiel im Browser offen ist)' }],
  sysAlertRepeatH:    [6, { group: 'Ausfall-Meldungen', label: 'Dieselbe Meldung höchstens alle', unit: 'Std.', min: 1, max: 168 }],
  sysAlertRecovery:   [true, { group: 'Ausfall-Meldungen', label: 'Entwarnung schicken, wenn es wieder läuft' }],
  sysAlertLlmMin:     [30, { group: 'Ausfall-Meldungen', label: 'Melden, wenn das Sprachmodell länger nicht erreichbar ist als (0 = nie)', unit: 'min', min: 0, max: 1440 }],
  sysAlertTickErrors: [5, { group: 'Ausfall-Meldungen', label: 'Melden ab so vielen Fehlern im Spieltakt in 10 Minuten (0 = nie)', unit: 'Fehler', min: 0, max: 1000 }],
  sysAlertTickMs:     [2500, { group: 'Ausfall-Meldungen', label: 'Melden, wenn ein Spieltakt im Schnitt länger dauert als (0 = nie; ohne Takt seit dem Zehnfachen, mindestens 1 min: ebenfalls)', unit: 'ms', min: 0, max: 60_000 }],
  // Team Betrieb 2 (updgate.js, scripts/auto-update.sh): neue Versionen nur im Update-Fenster einspielen
  updFrom:            [process.env.UPD_FROM ?? '03:00', { group: 'Update-Fenster', label: 'Update-Fenster von (Zeitzone der Börse)', unit: 'Uhrzeit', pattern: /^([01]\d|2[0-3]):[0-5]\d$/ }],
  updTo:              [process.env.UPD_TO ?? '05:00', { group: 'Update-Fenster', label: 'Update-Fenster bis (über Mitternacht möglich, z. B. 23:00 bis 01:00; gleich wie „von“ = kein Fenster)', unit: 'Uhrzeit', pattern: /^([01]\d|2[0-4]):[0-5]\d$/ }],
  updQuiet:           [true, { group: 'Update-Fenster', label: 'Auch außerhalb des Fensters einspielen, wenn die Börse geschlossen ist (kein Abend- oder Wochenendhandel) und kein Battle oder Turnierspiel läuft' }],
  updImmediate:       [process.env.UPD_IMMEDIATE === 'on', { group: 'Update-Fenster', label: 'Neue Versionen sofort einspielen (ohne Fenster, wie früher)' }],
  updUrgent:          [true, { group: 'Update-Fenster', label: 'Dringende Versionen (im Änderungsprotokoll markiert) sofort einspielen' }],
  updNoticeMin:       [5, { group: 'Update-Fenster', label: 'Spieler, die online sind, so lange vorher auf das Update hinweisen (0 = ohne Hinweis)', unit: 'min', min: 0, max: 30 }],
  updHealthSec:       [120, { group: 'Update-Fenster', label: 'Nach dem Neustart so lange auf „gesund“ (/healthz) warten, sonst zurück auf die vorige Version', unit: 's', min: 30, max: 900 }],
  updKeep:            [5, { group: 'Update-Fenster', label: 'Sicherungen vor Updates aufheben', unit: 'Stück', min: 1, max: 30 }],
};

export const SCHEMA = { game: GAME_SCHEMA, news: NEWS_SCHEMA, smtp: SMTP_SCHEMA, energy: ENERGY_SCHEMA, upkeep: UPKEEP_SCHEMA };
const defaultsOf = (schema) => Object.fromEntries(Object.entries(schema).map(([k, [d]]) => [k, Array.isArray(d) ? [...d] : d && typeof d === 'object' ? { ...d } : d]));

/** Live-Objekt – die Engine liest bei jedem Tick daraus. */
export const settings = { game: defaultsOf(GAME_SCHEMA), news: defaultsOf(NEWS_SCHEMA), smtp: defaultsOf(SMTP_SCHEMA), energy: defaultsOf(ENERGY_SCHEMA), upkeep: defaultsOf(UPKEEP_SCHEMA) };

const MASK = '••••••';                     // Anzeige gespeicherter Geheimnisse im Admin-Menü
const mask = (v) => (v ? MASK : '');

/** Nur vollständige http(s)-Adressen ohne Zugangsdaten in der URL */
export function httpUrl(s) {
  try { const u = new URL(s); return (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname && !u.username && !u.password; } catch { return false; }
}

function coerce(section, key, v) {
  const [def, meta] = SCHEMA[section][key];
  if (meta.secret && v === MASK) return undefined;         // maskiert = unverändert
  if (typeof def === 'number') {
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error(`${meta.label}: keine gültige Zahl`);
    if (meta.min !== undefined && n < meta.min) throw new Error(`${meta.label}: mindestens ${meta.min}`);
    if (meta.max !== undefined && n > meta.max) throw new Error(`${meta.label}: höchstens ${meta.max}`);
    return n;
  }
  if (typeof def === 'boolean') return v === true || v === 'true';
  if (meta.map) return cleanFeedRegions(v, { maxItems: meta.maxItems, isUrl: httpUrl });
  if (Array.isArray(def)) {
    const list = [...new Set([].concat(v).map((x) => String(x).trim().slice(0, 500)).filter(Boolean))].slice(0, meta.maxItems ?? 30);
    if (meta.url) for (const u of list) if (!httpUrl(u)) throw new Error(`${meta.label}: nur http- oder https-Adressen erlaubt`);
    return list;
  }
  const s = String(v ?? '').slice(0, meta.maxLen ?? 500);
  if (meta.enum && !Object.hasOwn(meta.enum, s)) throw new Error(`${meta.label}: ungültiger Wert`);
  if (meta.pattern && !meta.pattern.test(s)) throw new Error(`${meta.label}: Format ungültig`);
  if (meta.url && s && !httpUrl(s)) throw new Error(`${meta.label}: nur http- oder https-Adressen erlaubt`);
  if (key === 'timezone') { try { new Intl.DateTimeFormat('de-DE', { timeZone: s }); } catch { throw new Error('Unbekannte Zeitzone'); } }
  return s;
}

function persist() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2));
  fs.renameSync(tmp, FILE);
}

/**
 * Umstellung beim Start: from = Zeitmodus der gespeicherten Einstellungen, wenn er nicht der gespielte ist (sonst null).
 * game/timemigrate.js stellt damit die laufende Welt einmalig um (ältere Spielstände kennen ihren Zeitmodus nicht).
 */
export const TIME_MIGRATION = { from: null };

/**
 * Standardwerte, die sich geändert haben: Abschnitt → Schlüssel → alter Standard. Ein gespeicherter Wert, der genau dem alten
 * Standard entspricht, wurde nie bewusst gewählt (das Admin-Menü speichert immer alle Werte) und weicht dem neuen.
 * scoreRiskK 2 → 3, scoreFreeVol 2 → 1,25 und mergerEveryDays 45 → 100 (Abschnitt 68; die Wertung einer laufenden Saison bleibt, progress.js).
 * botImpactScale 0,35 → 0,1 (docs/BALANCING.md, Abschnitt 62); misSd 0,08 → 0,04 und misHalfLifeDays 45 → 100 (alte Echtzeit-Vorgaben vor Abschnitt 60.3).
 */
export const DEFAULT_MOVES = { game: { botImpactScale: 0.35, misSd: 0.08, misHalfLifeDays: 45, scoreRiskK: 2, scoreFreeVol: 2, mergerEveryDays: 45 } };

// gespeicherte Werte laden (unbekannte/ungültige Einträge werden ignoriert)
// Bestehende Installation ohne gespeicherte Feed-Liste: die bisherige Standardauswahl bleibt aktiv (der neue Katalog
// erscheint im Admin-Menü als wählbare Ergänzung). Nur neue Installationen starten mit der empfohlenen Auswahl.
if (!process.env.NEWS_FEEDS && fs.existsSync(path.join(DATA_DIR, 'wibosim.db'))) settings.news.feeds = [...LEGACY_FEEDS];
try {
  const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  if (!process.env.NEWS_FEEDS && !Array.isArray(saved.news?.feeds)) settings.news.feeds = [...LEGACY_FEEDS];
  // ältere Speicherstände: Schalter „TLS (Port 465)“ → Verschlüsselung
  if (saved.smtp && saved.smtp.tls === undefined && typeof saved.smtp.secure === 'boolean') saved.smtp.tls = saved.smtp.secure ? 'ssl' : 'auto';
  if (saved.smtp?.from === 'WiBoSim <noreply@wibosim.local>') saved.smtp.from = '';
  // Stufentabelle 1–10 (unlschema.js): unveränderte alte Vorgaben übernehmen die neuen, firmMinLevel → unlFirmLvl
  if (saved.game) { const m = unlMigrate(saved.game, settings.game); if (m.length) console.log(`[einstellungen] Stufentabelle umgestellt: ${m.join(', ')}`); }
  // geänderte Standardwerte: steht noch der alte Standard gespeichert, gilt der neue (eigene Werte bleiben)
  for (const [section, keys] of Object.entries(DEFAULT_MOVES)) for (const [k, old] of Object.entries(keys)) if (saved[section]?.[k] === old) delete saved[section][k];
  for (const section of Object.keys(SCHEMA)) {
    for (const [k, v] of Object.entries(saved[section] ?? {})) {
      if (!Object.hasOwn(SCHEMA[section], k)) continue;
      // interne Kalendergrößen: im Betrieb immer aus dem Echtzeit-Preset (gespeicherte Hybrid-/Turbo-Werte zählen nicht)
      if (SCHEMA[section][k][1].internal && !DEV_CLOCK) continue;
      try { const c = coerce(section, k, v); if (c !== undefined) settings[section][k] = c; } catch { /* Default behalten */ }
    }
  }
  // Umstellung einer laufenden Welt auf Echtzeit (einmalig): gespeicherte Spielwerte des alten Zeitmodus ersetzen
  const was = saved.game?.timeMode;
  if (was && was !== settings.game.timeMode && TIME_PRESETS[was] && !DEV_CLOCK) {
    for (const [k, v] of Object.entries(TIME_PRESETS[settings.game.timeMode])) if (Object.hasOwn(settings.game, k)) settings.game[k] = v;
    if (was === 'turbo' && !process.env.SIM_NEWS_MIN) settings.news.simulatedEveryMin = 240;
    TIME_MIGRATION.from = was;
    try { persist(); } catch (e) { console.warn('[einstellungen] Umstellung auf Echtzeit nicht gespeichert:', e.message); }
    console.log(`[einstellungen] Zeitmodus „${TIME_MODES[was] ?? was}“ auf Echtzeit umgestellt (Spieljahr ${settings.game.daysPerYear}, Quartal ${settings.game.quarterDays}, Saison ${settings.game.seasonDays} Handels- bzw. Kalendertage)`);
  }
} catch { /* noch keine Datei */ }

/**
 * Übernimmt eine Änderung aus dem Admin-Menü. Erst wird alles validiert, dann gespeichert.
 * Interne Kalendergrößen ändern nur Tests und Messskripte (Entwickler-Uhr); wechselt dort der Zeitmodus, werden die
 * passenden Voreinstellungen übernommen.
 * @returns {{changed: string[]}}
 */
export function updateSettings(patch) {
  const next = {};
  for (const section of Object.keys(SCHEMA)) {
    for (const [k, v] of Object.entries(patch?.[section] ?? {})) {
      if (!Object.hasOwn(SCHEMA[section], k)) continue;
      // interne Kalendergrößen (Zeitmodus, Spieljahr, Quartal, Saison): im Betrieb nicht über das Admin-Menü
      if (SCHEMA[section][k][1].internal && !DEV_CLOCK) continue;
      const c = coerce(section, k, v);
      if (c !== undefined) (next[section] ??= {})[k] = c;
    }
  }
  const changed = [];
  const mode = next.game?.timeMode;
  if (mode && mode !== settings.game.timeMode) {
    for (const [k, v] of Object.entries(TIME_PRESETS[mode])) if (!(k in next.game)) next.game[k] = v;
    if (!('simulatedEveryMin' in (next.news ?? {}))) (next.news ??= {}).simulatedEveryMin = mode === 'turbo' ? 3 : 240;
  }
  if (next.game && (next.game.maintMargin ?? settings.game.maintMargin) >= (next.game.initialMargin ?? settings.game.initialMargin)) {
    throw new Error('Maintenance Margin muss kleiner als die Initial Margin sein');
  }
  for (const [section, vals] of Object.entries(next)) {
    for (const [k, v] of Object.entries(vals)) {
      if (JSON.stringify(settings[section][k]) !== JSON.stringify(v)) changed.push(`${section}.${k}`);
      settings[section][k] = v;
    }
  }
  persist();
  return { changed };
}

/** Für das Admin-Menü: Werte (Geheimnisse maskiert) und Schema zur Darstellung. */
export function publicSettings() {
  const schema = {};
  for (const [section, entries] of Object.entries(SCHEMA)) {
    schema[section] = Object.fromEntries(Object.entries(entries).filter(([, [, m]]) => !m.internal).map(([k, [def, m]]) => [k, {
      group: m.group, label: m.label, unit: m.unit ?? null, min: m.min ?? null, max: m.max ?? null,
      enum: m.enum ?? null, type: Array.isArray(def) ? 'list' : m.map ? 'map' : typeof def, secret: !!m.secret, default: m.secret ? mask(def) : def,
    }]));
  }
  // Geheimnisse (SMTP-Passwort, API-Schlüssel) verlassen den Server nie im Klartext – auch nicht als Vorgabewert
  const values = {};
  for (const [section, entries] of Object.entries(SCHEMA)) {
    values[section] = { ...settings[section] };
    for (const [k, [, m]] of Object.entries(entries)) { if (m.secret) values[section][k] = mask(values[section][k]); if (m.internal) delete values[section][k]; }
  }
  // Feed-Katalog für die Verwaltung der Nachrichtenquellen
  const feeds = { catalog: FEED_CATALOG, categories: FEED_CATEGORIES, recommended: RECOMMENDED_FEEDS, customWeight: CUSTOM_WEIGHT, regions: FEED_REGIONS };
  // Kalender (nur zur Anzeige): Echtzeit, fest
  const calendar = { mode: settings.game.timeMode, label: TIME_MODES[settings.game.timeMode], daysPerYear: settings.game.daysPerYear, quarterDays: settings.game.quarterDays, seasonDays: settings.game.seasonDays, dev: DEV_CLOCK };
  return { values, schema, calendar, feeds };
}
