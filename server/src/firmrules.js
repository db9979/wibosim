// Spielerfirmen, Schritt C – reine Regeln und Zahlen (ohne Spielzustand): Projekte, Krisen, Personal, Standorte, Energie
// und Absicherung, Förderprogramme, Staatsaufträge, Firmenanleihen, Partner (Joint Venture, Lieferverträge, Wettbewerb,
// Aufsichtsrat), Marke und Investorentag. Genutzt von firmops.js, firmmarket.js, firmbot.js, Tests und der Simulation.
//
// Maßeinheit für Kosten und Erträge ist der Quartalsgewinn E der Firma (Konsens × Aktien, mindestens 0,4 % des
// Eigenkapitals). So bleiben die Entscheidungen für kleine und große Firmen gleich gewichtig. Alles wirkt über die
// Unternehmenszahlen (Kasse, Gewinnniveau, Wachstum) – nie direkt auf den Kurs.
import { clamp } from './util.js';
import { catalog as scCatalog } from './scrules.js';   // Lieferkette: Preisklassen, Lagerarten

/** Branchen, die nahe am Endkunden verkaufen (Marke wirkt stärker) */
export const CONSUMER_FACING = new Set(['consumer', 'auto', 'media', 'telecom', 'tech', 'health']);

// ====================================================================== 1. Produkte & Projekte
export const PROJ_MAX = 3;
/** Stufen je Art: cost = Kosten in Quartalsgewinnen (× Umfang), p = Erfolgschance der Stufe */
export const STAGES = {
  std: [
    { id: 'forschung', label: 'Forschung', cost: 0.2, p: 0.68 },
    { id: 'test', label: 'Test', cost: 0.3, p: 0.72 },
    { id: 'markt', label: 'Markteinführung', cost: 0.4, p: 0.8 },
  ],
  // Pharma lehnt sich an die Studienphasen an (corporate.js: Phase-III-Studien der Startfirmen)
  pharma: [
    { id: 'phase1', label: 'Phase I', cost: 0.18, p: 0.62 },
    { id: 'phase2', label: 'Phase II', cost: 0.32, p: 0.5 },
    { id: 'phase3', label: 'Phase III und Zulassung', cost: 0.5, p: 0.62 },
  ],
};
/** Gewinnniveau nach erfolgreicher Markteinführung (× Umfang) und zusätzliches Wachstum (× Umfang, klingt ab) */
// PROJ_GAIN/PROJ_G: einmaliger Sprung und abklingendes Wachstum (bis 0.82) – heute nur noch für übernommene alte Produkte
export const PROJ_GAIN = { std: 0.03, pharma: 0.075 };
export const PROJ_G = 0.003;
export const PROJ_G_DECAY = 0.85;           // je Quartal
/**
 * Umfang: k = Kosten (und Relaunch-Kosten), gain = Ertrag des Produkts, dp = Erfolgschance je Stufe. „Klein“ ist im
 * Verhältnis am günstigsten und sicher; „groß“ kostet 1,6-mal so viel, ist riskanter und länger, hat aber den höchsten
 * Erwartungswert (Paket 5: gain von 1,4 auf 1,7 – vorher lag „groß“ beim üblichen Kurs-Gewinn-Verhältnis mit +0,1 Quartalsgewinnen
 * weit unter „klein“ und „mittel“ mit je +0,23 und war eine tote Option; jetzt etwa +0,31, bei niedriger Bewertung negativ).
 */
export const PROJ_SIZE = {
  klein: { label: 'klein', k: 0.5, gain: 0.6, dp: 0.02, short: 'günstig, kleinerer Ertrag, kürzere Stufen' },
  mittel: { label: 'mittel', k: 1, gain: 1, dp: 0, short: 'üblicher Ertrag und Zeitplan' },
  gross: { label: 'groß', k: 1.6, gain: 1.7, dp: -0.03, short: 'höchster Erwartungswert, aber teuer, riskanter und länger' },
};
/** Marktsättigung: jedes eigene Produkt, das schon am Markt ist (nicht im Rückgang), senkt den Ertrag eines neuen um 20 % */
export const PROJ_SAT = 0.8;
export function satK(active = 0) { return PROJ_SAT ** Math.max(0, Math.floor(Number(active) || 0)); }
/**
 * Stufenentscheidung (zwischen zwei Stufen): Nach einer bestandenen Stufe liegt ein Befund vor (stark, ordentlich,
 * schwach – verschiebt die Erfolgschance der nächsten Stufe), dann wählt der Vorstand bis zum Abend, wie es weitergeht.
 * cost: Faktor auf die Kosten der nächsten Stufe, t: Faktor auf ihre Laufzeit, dp: Erfolgschance. Ohne Wahl gilt „plan“.
 */
export const STAGE_CHOICE = {
  zuegig: { label: 'Zügig weiter', short: 'kürzer und etwas günstiger, aber riskanter', cost: 0.9, t: 0.7, dp: -0.08 },
  plan: { label: 'Wie geplant', short: 'Kosten, Zeitplan und Chance wie vorgesehen', cost: 1, t: 1, dp: 0 },
  gruendlich: { label: 'Gründlich nachbessern', short: 'teurer und länger, dafür sicherer', cost: 1.35, t: 1.2, dp: 0.08 },
  stopp: { label: 'Projekt beenden', short: 'keine weiteren Kosten, das Bisherige ist abgeschrieben' },
};
/** Befund zwischen zwei Stufen: dp ist im Mittel null (0,30 · 0,06 = 0,25 · 0,072), sonst wäre die gezeigte Chance zu hoch */
export const STAGE_SIGNAL = {
  stark: { label: 'stark', text: 'Die Ergebnisse übertreffen die Erwartungen.', dp: 0.06, w: 0.3 },
  ordentlich: { label: 'ordentlich', text: 'Die Ergebnisse liegen im Plan.', dp: 0, w: 0.45 },
  schwach: { label: 'schwach', text: 'Die Ergebnisse sind durchwachsen – die nächste Stufe wird schwerer.', dp: -0.072, w: 0.25 },
};
export function drawSignal(rnd = Math.random) {
  let x = rnd();
  for (const [k, v] of Object.entries(STAGE_SIGNAL)) { x -= v.w; if (x <= 0) return k; }
  return 'ordentlich';
}
export const PROJ_BUDGET = {
  knapp: { label: 'knapp', short: 'günstiger, geringere Erfolgschance, dauert länger', cost: 0.7, dp: -0.08 },
  normal: { label: 'normal', short: 'wie geplant', cost: 1, dp: 0 },
  hoch: { label: 'erhöht', short: 'teurer, höhere Erfolgschance, schneller', cost: 1.4, dp: 0.07 },
};
/** Beschleunigen: aktuelle und nächste Stufe in einem Schritt (die Laufzeit der nächsten Stufe entfällt) – teurer und riskanter */
export const ACCEL = { cost: 1.2, dp: -0.08 };
/**
 * Laufzeit je Stufe in Quartalen (Grundwert): jede Projektstufe entscheidet an ihrem eigenen Tag, nicht mehr mit dem
 * Quartalsbericht. Pharma braucht länger (Studienphasen), kleine Projekte und mehr Budget sind schneller.
 * Mittleres Standardprojekt: 0,75 + 0,7 + 0,6 = 2,05 Quartale (Echtzeit ≈ 129 Handelstage), Pharma 3,4 Quartale.
 */
export const STAGE_Q = { std: [0.75, 0.7, 0.6], pharma: [1, 1.15, 1.25] };
export const STAGE_T_SIZE = { klein: 0.7, mittel: 1, gross: 1.3 };
export const STAGE_T_BUDGET = { knapp: 1.2, normal: 1, hoch: 0.8 };
/** Zufall auf die Laufzeit: ± 20 % (gleichverteilt) */
export const STAGE_JITTER = 0.2;
/** kürzeste Stufe in Handelstagen (schnelle Testuhr) */
export const STAGE_MIN_DAYS = 3;
/** erwartete Laufzeit einer Stufe in Quartalen (ohne Zufall) */
export function stageQuarters(kind, stage, { size = 'mittel', budget = 'normal', choice = null } = {}) {
  const q = STAGE_Q[kind]?.[stage];
  if (q == null) return 0;
  return q * (STAGE_T_SIZE[size] ?? 1) * (STAGE_T_BUDGET[budget] ?? 1) * (STAGE_CHOICE[choice]?.t ?? 1);
}
/** Laufzeit einer Stufe in Handelstagen: Grundwert × Umfang × Budget × Stufenentscheidung × Quartalslänge, ± Zufall */
export function stageDays(kind, stage, { size = 'mittel', budget = 'normal', choice = null, qd = 63, rnd = Math.random } = {}) {
  const q = stageQuarters(kind, stage, { size, budget, choice });
  const j = 1 + STAGE_JITTER * (2 * rnd() - 1);
  return Math.max(STAGE_MIN_DAYS, Math.round(q * Math.max(1, qd) * j));
}
/** Wettbewerb: bringt eine andere Spielerfirma derselben Branche im selben Quartal ein Produkt, sinkt der Ertrag */
export const PROJ_RIVAL_K = 0.7;
/** Namensbausteine (erfunden) */
const NAME_A = {
  tech: ['Nova', 'Kern', 'Lumen', 'Quant', 'Faden', 'Pixel'], energy: ['Glut', 'Wind', 'Strom', 'Welle'], auto: ['Pfeil', 'Strecke', 'Volt', 'Rad'],
  banks: ['Taler', 'Konto', 'Brücke'], consumer: ['Frisch', 'Heim', 'Korb', 'Sonne'], industry: ['Stahl', 'Werk', 'Zahn', 'Hebel'],
  defense: ['Schild', 'Wacht', 'Falke'], realestate: ['Quartier', 'Hof', 'Giebel'], utilities: ['Netz', 'Quelle', 'Leitung'],
  telecom: ['Funk', 'Faser', 'Welle'], logistics: ['Fracht', 'Hafen', 'Kette'], media: ['Bühne', 'Kanal', 'Echo'],
  materials: ['Erz', 'Harz', 'Kristall'], health: ['Puls', 'Herz', 'Vital'],
};
const NAME_B = {
  tech: ['Plattform', 'Chip', 'Cloud', 'Sensor'], energy: ['Speicher', 'Kraftwerk', 'Netzmodul'], auto: ['Antrieb', 'Fahrwerk', 'Ladesäule'],
  banks: ['Konto', 'Zahlung', 'Kreditprüfung'], consumer: ['Linie', 'Marke', 'Box'], industry: ['Anlage', 'Roboter', 'Getriebe'],
  defense: ['System', 'Radar'], realestate: ['Siedlung', 'Bauweise'], utilities: ['Zähler', 'Leitwarte'], telecom: ['Tarif', 'Antenne'],
  logistics: ['Lager', 'Route', 'Drohne'], media: ['Serie', 'App', 'Format'], materials: ['Werkstoff', 'Legierung', 'Beschichtung'], health: ['Gerät', 'Praxisnetz', 'Diagnostik'],
};
export function kindOf(sector) { return sector === 'pharma' ? 'pharma' : 'std'; }
/** Projektname aus Bausteinen der Branche (Pharma: Wirkstoffkürzel wie bei den Studien der Startfirmen) */
export function projectName(sector, rnd = Math.random) {
  if (sector === 'pharma') return `Wirkstoff ${['WX', 'MD', 'ON', 'KR', 'TL'][Math.floor(rnd() * 5)]}-${100 + Math.floor(rnd() * 900)}`;
  const a = NAME_A[sector] ?? NAME_A.industry, b = NAME_B[sector] ?? NAME_B.industry;
  return `${a[Math.floor(rnd() * a.length)]}${b[Math.floor(rnd() * b.length)].toLowerCase()}`;
}
/**
 * Erfolgschance einer Stufe: Grundwert + Budget + Umfang + Arbeitgeberimage (+ Beschleunigung, Befund und
 * Stufenentscheidung). bonus: Technikvorstand (Schlüsselperson, Abschnitt 9 unten); signal/choice: Stufenentscheidung
 */
export function stageP(kind, stage, { budget = 'normal', size = 'mittel', mood = 60, accel = false, bonus = 0, signal = null, choice = null } = {}) {
  const st = STAGES[kind]?.[stage];
  if (!st) return 0;
  const img = mood >= 70 ? 0.04 : mood < 35 ? -0.04 : 0;
  const extra = (PROJ_SIZE[size]?.dp ?? 0) + (STAGE_SIGNAL[signal]?.dp ?? 0) + (STAGE_CHOICE[choice]?.dp ?? 0);
  return clamp(st.p + (PROJ_BUDGET[budget]?.dp ?? 0) + img + (accel ? ACCEL.dp : 0) + (Number(bonus) || 0) + extra, 0.05, 0.95);
}
/** Kosten einer Stufe in Quartalsgewinnen */
export function stageCost(kind, stage, { size = 'mittel', budget = 'normal', accel = false, choice = null } = {}) {
  const st = STAGES[kind]?.[stage];
  if (!st) return 0;
  return st.cost * (PROJ_SIZE[size]?.k ?? 1) * (PROJ_BUDGET[budget]?.cost ?? 1) * (accel ? ACCEL.cost : 1) * (STAGE_CHOICE[choice]?.cost ?? 1);
}
/**
 * Erwartungswert eines Projekts (in Quartalsgewinnen) bei einem Kurs-Gewinn-Verhältnis je Quartal vq (Wert ÷ E).
 * products: eigene Produkte am Markt (Sättigung, satK)
 */
export function projectEV(kind, { size = 'mittel', budget = 'normal', mood = 60, vq = 60, products = 0 } = {}) {
  let reach = 1, cost = 0;
  STAGES[kind].forEach((_, i) => { cost += reach * stageCost(kind, i, { size, budget }); reach *= stageP(kind, i, { budget, size, mood }); });
  // Ertrag: das eingeführte Produkt folgt seinem Lebenszyklus (Abschnitt 9) – bewertet mit 70 % der Höchstwirkung
  const gain = reach * PROD_PEAK[kind] * PROD_EV_K * (PROJ_SIZE[size]?.gain ?? 1) * satK(products) * vq;
  return { p: reach, cost, gain, ev: gain - cost };
}

// ====================================================================== 2. Krisen & Entscheidungen
/**
 * Krisen mit Frist. Jede Option: cost (sofort, Quartalsgewinne), later {p, cost, level, brand, rep, mood} – verzögerte
 * Folgen beim nächsten Quartalsbericht mit Wahrscheinlichkeit p; level: dauerhafte Änderung des Gewinnniveaus.
 * worst: wird bei verpasster Frist automatisch gewählt. pub: öffentlich (Meldung), sonst nur der Vorstand weiß davon.
 */
export const CRISES = {
  rueckruf: {
    title: 'Produktrückruf', pub: true, text: 'In einer Lieferung ist ein Fehler aufgetaucht, Kunden melden Mängel.',
    options: [
      { id: 'sofort', label: 'Sofort alles zurückrufen', short: 'teuer, aber die Kundschaft bleibt', cost: 0.35, later: { p: 1, brand: 3, rep: 3 } },
      { id: 'gezielt', label: 'Gezielter Austausch', short: 'mittlere Kosten, etwas Restrisiko', cost: 0.15, later: { p: 0.3, cost: 0.4, brand: -6 } },
      { id: 'abwarten', label: 'Abwarten und prüfen', short: 'kostet nichts – solange nichts passiert', cost: 0, later: { p: 0.55, cost: 0.8, brand: -14, rep: -10 }, worst: true },
    ],
  },
  datenleck: {
    title: 'Datenleck', pub: true, text: 'Unbekannte haben Kundendaten aus einem Firmensystem abgegriffen.',
    options: [
      { id: 'offen', label: 'Offen informieren und entschädigen', short: 'kostet, schützt das Vertrauen', cost: 0.3, later: { p: 1, brand: 2, rep: 4 } },
      { id: 'technik', label: 'Nur die Technik nachrüsten', short: 'günstiger, Ärger möglich', cost: 0.15, later: { p: 0.35, cost: 0.35, brand: -8 } },
      { id: 'schweigen', label: 'Schweigen', short: 'riskant: kommt es heraus, wird es teuer', cost: 0, later: { p: 0.6, cost: 0.75, brand: -15, rep: -15 }, worst: true },
    ],
  },
  streik: {
    title: 'Streikdrohung', pub: true, text: 'Die Belegschaft droht mit Streik und fordert mehr Lohn.',
    options: [
      { id: 'erfuellen', label: 'Forderungen erfüllen', short: 'dauerhaft etwas weniger Marge, Ruhe im Betrieb', cost: 0, later: { p: 1, level: -0.006, mood: 15 } },
      { id: 'kompromiss', label: 'Kompromiss anbieten', short: 'Einmalzahlung, Streik unwahrscheinlicher', cost: 0.12, later: { p: 0.25, cost: 0.3, mood: 5 } },
      { id: 'hart', label: 'Hart bleiben', short: 'kostet nichts – wenn nicht gestreikt wird', cost: 0, later: { p: 0.6, cost: 0.5, mood: -15, rep: -5 }, worst: true },
    ],
  },
  grosskunde: {
    title: 'Großkunde springt ab', pub: false, text: 'Ein wichtiger Kunde kündigt den Rahmenvertrag zum Quartalsende.',
    options: [
      { id: 'vertrieb', label: 'Vertrieb verstärken', short: 'kostet, holt den Umsatz wahrscheinlich zurück', cost: 0.25, later: { p: 0.5, level: -0.015 } },
      { id: 'rabatt', label: 'Mit Rabatt halten', short: 'der Kunde bleibt, die Marge sinkt etwas', cost: 0, later: { p: 1, level: -0.012 } },
      { id: 'hinnehmen', label: 'Hinnehmen', short: 'dauerhaft weniger Umsatz', cost: 0, later: { p: 1, level: -0.025 }, worst: true },
    ],
  },
  abwerbung: {
    title: 'Abwerbung', pub: false, text: 'Ein Wettbewerber wirbt die Leiterin der Entwicklung und ihr Team ab.',
    options: [
      { id: 'halten', label: 'Mit Bonus halten', short: 'kostet, das Team bleibt', cost: 0.15, later: { p: 1, mood: 3 } },
      { id: 'ersetzen', label: 'Neu besetzen', short: 'günstig, Projekte verlieren etwas Tempo', cost: 0.05, later: { p: 1, delay: 1 } },
      { id: 'ziehen', label: 'Ziehen lassen', short: 'kostet nichts – Projekte können zurückfallen', cost: 0, later: { p: 0.7, delay: 1, mood: -8, cost: 0.15 }, worst: true },
    ],
  },
  lieferengpass: {
    title: 'Lieferengpass', pub: false, text: 'Ein Zulieferer kann wichtige Teile nicht rechtzeitig liefern.',
    options: [
      { id: 'teuer', label: 'Teuer anderswo einkaufen', short: 'Produktion läuft, kostet Marge', cost: 0.25, later: { p: 0 } },
      { id: 'drosseln', label: 'Produktion drosseln', short: 'weniger Umsatz in diesem Quartal', cost: 0, later: { p: 1, cost: 0.3 } },
      { id: 'warten', label: 'Auf den Zulieferer warten', short: 'kostet nichts – wenn er bald liefert', cost: 0, later: { p: 0.6, cost: 0.6, brand: -4 }, worst: true },
    ],
  },
  tarif: {
    title: 'Tarifrunde', pub: true, text: 'Die jährliche Tarifrunde steht an. Die Gewerkschaft legt ihre Forderung vor.',
    options: [
      { id: 'hoch', label: 'Großzügiger Abschluss', short: 'Stimmung steigt, Marge sinkt etwas', cost: 0, later: { p: 1, level: -0.008, mood: 12 } },
      { id: 'mittel', label: 'Abschluss in der Mitte', short: 'üblicher Abschluss', cost: 0, later: { p: 1, level: -0.004, mood: 4 } },
      { id: 'null', label: 'Nullrunde', short: 'spart Geld, kann Streik auslösen', cost: 0, later: { p: 0.5, cost: 0.4, mood: -12 }, worst: true },
    ],
  },
};
/** Erwartete Kosten einer Option in Quartalsgewinnen (Niveau mit vq bewertet, ohne Marke und Stimmung) */
export function optionCost(o, vq = 60) {
  const l = o.later ?? {};
  return (o.cost ?? 0) + (l.p ?? 0) * ((l.cost ?? 0) - (l.level ?? 0) * vq);
}
/** Krisen je Quartal (ohne Tarifrunde) und Mindestabstand in Handelstagen */
export const CRISIS_GAP = 10;
/** Krisentakt in Handelstagen: ein Quartal, höchstens zwei Spielmonate (Echtzeit: 42 statt 63 Handelstage) – so gibt es
 *  auch in einer Echtzeit-Saison (91 Tage) im Mittel etwa eine Krise je Firma, nicht nur alle vier Monate */
export const CRISIS_PERIOD_MAX = 42;
/**
 * Firmenmonat: ein Drittel des Quartals (Echtzeit 21 Handelstage, wie der Zwischenstand). Bewerberliste und Abwerben
 * gelten je Firmenmonat statt je Quartal, damit Gründer in einer Echtzeit-Saison regelmäßig etwas zu entscheiden haben.
 * Schlüssel: „Bericht.Monat“ (Monat 0–2 seit dem letzten Quartalsbericht).
 */
export function monthKey(pf, day, qd) {
  const step = Math.max(2, Math.round(Math.max(1, qd) / 3));
  const since = Math.max(0, (day ?? 0) - (pf.lastReportDay ?? pf.foundedDay ?? day ?? 0));
  return `${pf.reports ?? 0}.${Math.min(2, Math.floor(since / step))}`;
}
export function crisisPeriod(qd) { return Math.max(1, Math.min(Math.max(1, qd), CRISIS_PERIOD_MAX)); }
/** Gewichte der Krisenarten nach Firma (Branche, Preisstrategie, Stimmung, Lieferverträge) */
export function crisisWeights({ sector, price = 'masse', mood = 60, supplied = false, supplier = false } = {}) {
  return {
    rueckruf: (['consumer', 'auto', 'pharma', 'health', 'industry'].includes(sector) ? 1.4 : 0.7) * (price === 'masse' ? 1.2 : 0.9),
    datenleck: ['tech', 'telecom', 'banks', 'media', 'health'].includes(sector) ? 1.4 : 0.6,
    streik: mood < 45 ? 1.6 : mood > 70 ? 0.4 : 0.9,
    grosskunde: supplier ? 0.5 : 1,
    abwerbung: mood < 45 ? 1.4 : mood > 70 ? 0.5 : 1,
    lieferengpass: supplied ? 0.4 : (['industry', 'auto', 'materials', 'logistics', 'consumer'].includes(sector) ? 1.3 : 0.7),
  };
}
export function drawCrisis(w, rnd = Math.random) {
  const keys = Object.keys(w).filter((k) => w[k] > 0);
  const sum = keys.reduce((a, k) => a + w[k], 0);
  let x = rnd() * sum;
  for (const k of keys) { x -= w[k]; if (x <= 0) return k; }
  return keys.at(-1);
}

// ====================================================================== 3. Personal & Belegschaft
export const WAGES = {
  niedrig: { label: 'unter Tarif', short: 'spart Kosten, schlechte Stimmung', mood: -15, margin: 0.012 },
  markt: { label: 'Tarif', short: 'üblicher Lohn', mood: 0, margin: 0 },
  hoch: { label: 'über Tarif', short: 'teurer, gutes Arbeitgeberimage', mood: 15, margin: -0.015 },
};
/** Zielstimmung (0–100): Lohn, Stimmung der Beschäftigten im Land, Sparprogramm, Marke */
export function moodTarget({ wage = 'markt', popWork = 0, focus = 'ausgewogen', brand = 50 } = {}) {
  return clamp(58 + (WAGES[wage]?.mood ?? 0) + 18 * clamp(popWork, -1, 1) + (focus === 'effizienz' ? -10 : 0) + 0.1 * (brand - 50), 5, 95);
}
/** Streikrisiko je Quartal bei schlechter Stimmung (verstärkt, wenn die Beschäftigten im Land unzufrieden sind) */
export function strikeP(mood, popWork = 0) { return mood >= 35 ? 0 : clamp(((35 - mood) / 50) * (1 + Math.max(0, -popWork)), 0, 0.8); }
export const STRIKE_HIT = 0.35;           // Kosten eines Streiks (Quartalsgewinne)

// ====================================================================== 4. Standorte, Energie & Absicherung
/** Regionen Wiboriens: cost = Lohn- und Mietniveau, energy = Netzentgelte und Energiepreise, sub = Fördergebiet */
export const REGIONS = {
  wiborg: { label: 'Hauptstadtregion Wiborg', cost: 1.06, energy: 1.0, sub: false },
  nordhafen: { label: 'Nordhafen (Küste)', cost: 1.0, energy: 0.9, sub: false },
  talheim: { label: 'Talheimer Mittelland', cost: 0.98, energy: 1.0, sub: false },
  kesselbach: { label: 'Kesselbacher Industriegürtel', cost: 0.96, energy: 0.95, sub: false },
  oberwald: { label: 'Oberwälder Bergland', cost: 0.93, energy: 1.08, sub: true },
  rotenmoor: { label: 'Rotenmoor-Ebene', cost: 0.92, energy: 1.05, sub: true },
};
export const SITE_MAX = 3;
export const SITE_OPEN = 0.6, SITE_CLOSE = 0.3, SITE_G = 0.004;
/** laufende Fixkosten je weiterem Standort (Anteil am Gewinnniveau): der Markt preist sie ein wie Löhne (BALANCING 36) */
export const SITE_RUN = 0.006;
/** Gewinnniveau aus den Standortkosten (Mittel der Regionen, schwach gewichtet) */
export function siteMargin(sites) {
  const list = (sites ?? []).filter((x) => REGIONS[x.region]);
  if (!list.length) return { margin: 1, energy: 1 };
  const c = list.reduce((a, x) => a + REGIONS[x.region].cost, 0) / list.length;
  const e = list.reduce((a, x) => a + REGIONS[x.region].energy, 0) / list.length;
  return { margin: 1 - 0.15 * (c - 1), energy: e };
}
/** Energiebedarf (Anteil an den Kosten) und Mischung Strom/Gas/Öl, Dollar-Anteil (Ein- und Verkauf in Dollar) */
export const ENERGY = {
  materials: { need: 0.14, strom: 0.5, gas: 0.5, oel: 0, usd: 0.25 }, utilities: { need: 0.12, strom: 0.3, gas: 0.7, oel: 0, usd: 0.05 },
  industry: { need: 0.1, strom: 0.6, gas: 0.4, oel: 0, usd: 0.25 }, energy: { need: 0.1, strom: 0.2, gas: 0.3, oel: 0.5, usd: 0.3 },
  logistics: { need: 0.1, strom: 0.1, gas: 0, oel: 0.9, usd: 0.1 }, auto: { need: 0.08, strom: 0.6, gas: 0.4, oel: 0, usd: 0.3 },
  consumer: { need: 0.06, strom: 0.6, gas: 0.4, oel: 0, usd: 0.15 }, defense: { need: 0.06, strom: 0.7, gas: 0.3, oel: 0, usd: 0.2 },
  pharma: { need: 0.05, strom: 0.6, gas: 0.4, oel: 0, usd: 0.25 }, telecom: { need: 0.05, strom: 1, gas: 0, oel: 0, usd: 0.05 },
  tech: { need: 0.04, strom: 1, gas: 0, oel: 0, usd: 0.3 }, health: { need: 0.04, strom: 0.7, gas: 0.3, oel: 0, usd: 0.1 },
  realestate: { need: 0.04, strom: 0.4, gas: 0.6, oel: 0, usd: 0 }, media: { need: 0.02, strom: 1, gas: 0, oel: 0, usd: 0.05 },
  banks: { need: 0.01, strom: 1, gas: 0, oel: 0, usd: 0.05 },
};
/** Kostenbasis je Quartal in Quartalsgewinnen (Umsatz minus Gewinn) */
export const COST_BASE = 3;
/** Mehr- oder Minderkosten für Energie im Quartal (Quartalsgewinne): Bedarf × Kostenbasis × Preisabweichung × Region */
export function energyCost(sector, dev, regionK = 1) {
  const e = ENERGY[sector] ?? ENERGY.industry;
  const mix = e.strom * (dev.strom ?? 0) + e.gas * (dev.gas ?? 0) + e.oel * (dev.oel ?? 0);
  return clamp(e.need * COST_BASE * mix * regionK, -0.5, 0.5);
}
/** Dollar: Exporteure gewinnen bei teurem Dollar (positiv = Ertrag) */
export function usdGain(sector, devUsd) { return clamp((ENERGY[sector]?.usd ?? 0.1) * COST_BASE * 0.3 * devUsd, -0.3, 0.3); }
/** Absicherung: Instrumente, Bezugsgröße und Rückkehr zum Mittel (Halbwertszeit in Handelstagen) */
export const HEDGE = {
  strom: { label: 'Strom', half: 20 }, gas: { label: 'Erdgas', half: 45 }, oel: { label: 'Rohöl', half: 45 }, usd: { label: 'US-Dollar', half: 60 },
};
// Gebühr der Bank je Quartal Laufzeit (Anteil am Nennwert, der Jahresbezugsgröße); bis 0.117 einmalig 0,8 % für jede
// Laufzeit. Absicherung schützt jetzt vor Preisschocks und verbessert Bonität und Bewertung (firmrisk.js) – dafür kostet
// sie etwa so viel, wie die Schocks im Mittel kosten (docs/BALANCING.md, Abschnitt 36)
export const HEDGE_FEE = 0.012;
export const HEDGE_MAX_Q = 4;                // Laufzeit höchstens 4 Quartale
export const HEDGE_PNL_CAP = 0.5;            // Gewinn/Verlust höchstens 50 % des Nennwerts
/** Terminpreis = erwarteter Preis bei Fälligkeit (Rückkehr zum Mittel und Jahreszeit), damit es keine sichere Wette gibt */
export function forward(ref, base, days, half, season = 0) {
  const w = 0.5 ** (Math.max(0, days) / Math.max(1, half));
  return base ** (1 - w) * ref ** w * Math.exp(season);
}
/** Gewinn/Verlust einer Absicherung (Anteil am Nennwert): long = gegen steigende Preise */
export function hedgePnl(side, lock, now) {
  if (!(lock > 0) || !(now > 0)) return 0;
  const x = side === 'long' ? now / lock - 1 : 1 - now / lock;
  return clamp(x, -HEDGE_PNL_CAP, HEDGE_PNL_CAP);
}
/** Jährliche Bezugsgröße je Instrument (Quartalsgewinne × 4): wie viel Absicherung zur Firma passt */
export function exposure(sector, inst) {
  return Math.max(EXPOSURE_MIN, exposureShare(sector, inst)) * COST_BASE * 4;
}
/** Mindestgröße: Auch ohne eigenen Bedarf (z. B. Öl 0 % der Energiekosten) lässt sich ein kleiner Betrag absichern */
export const EXPOSURE_MIN = 0.02;
function exposureShare(sector, inst) {
  const e = ENERGY[sector] ?? ENERGY.industry;
  return inst === 'usd' ? e.usd * 0.3 : e.need * (e[inst] ?? 0);
}
/** Bezugsgröße nur aus der Mindestgröße (kein bzw. kaum eigener Bedarf) – zur ehrlichen Anzeige */
export function exposureIsMin(sector, inst) { return exposureShare(sector, inst) < EXPOSURE_MIN; }

// ====================================================================== 5. Staat & Politik
/** Förderprogramme (Wiborisches Ministerium für Wirtschaft): amount in Quartalsgewinnen, Auflage für so viele Quartale */
export const SUBSIDIES = {
  forschung: { label: 'Forschungszulage', amount: 0.6, quarters: 4, cond: 'Mindestens normal investieren und ein laufendes Projekt' },
  struktur: { label: 'Strukturhilfe Bergland und Ebene', amount: 0.8, quarters: 6, cond: 'Ein Standort im Oberwälder Bergland oder in der Rotenmoor-Ebene bleibt bestehen' },
  ausbildung: { label: 'Ausbildungsprämie', amount: 0.4, quarters: 4, cond: 'Lohn mindestens nach Tarif und kein Sparprogramm' },
  effizienz: { label: 'Effizienzprogramm Energie', amount: 0.5, quarters: 4, cond: 'Keine Absicherung als Wette (höchstens die eigene Bezugsgröße) und mindestens normal investieren' },
};
export const SUB_CLAWBACK = 1.1;            // Rückforderung bei verletzter Auflage (110 %)
export const SUB_LOBBY_DAYS_Q = 2;          // Karenzzeit nach Lobbyarbeit (Quartale)
/** Ausschreibungen: Bezeichnungen je Branche (Beschaffungsamt Wiborien) */
export const TENDERS = {
  industry: 'Sanierung der Talbrücken', tech: 'Digitales Bürgeramt', health: 'Ausstattung der Kreiskliniken', defense: 'Küstenwache: Patrouillenboote',
  logistics: 'Postlogistik der Landesverwaltung', telecom: 'Glasfaser für den ländlichen Raum', utilities: 'Netzausbau Nordküste', materials: 'Schutzbeton für Deiche',
  auto: 'Elektrobusse für Wiborg', pharma: 'Impfstoffreserve des Landes', media: 'Kampagne zur Energiesparwoche', consumer: 'Kantinenversorgung der Behörden',
  energy: 'Speicherkraftwerk Oberwald', realestate: 'Neubau von drei Schulen', banks: 'Abwicklung der Förderkredite',
};
export const BIDS = { knapp: { label: 'knapp kalkuliert', m: 0.03 }, mittel: { label: 'solide kalkuliert', m: 0.06 }, hoch: { label: 'mit Puffer', m: 0.1 } };
/** Wertungspunkte eines Angebots (niedriger = besser): Preis, abzüglich Qualität (Marke, Bonität, Belegschaft) */
export function bidScore(m, { brand = 50, notch = 9, mood = 60 } = {}) {
  const q = clamp(0.4 * (brand - 50) / 50 + 0.3 * (9 - notch) / 9 + 0.3 * (mood - 60) / 40, -1, 1);
  return Math.round((1 + m) * (1 - 0.04 * q) * 10000) / 10000;
}
/** Ausführung je Quartal: Marge + Kostenabweichung (Mittel −1 %) */
export const TENDER_Q = 4;
export const TENDER_OVERRUN = { mean: -0.01, sd: 0.025 };

// ====================================================================== 6. Firmenanleihen
export const BOND_TERMS = [2, 3, 4, 5];       // Laufzeit in Spieljahren
export const BOND_MIN = 5000;                 // Mindestvolumen (€ Spielerkonto)
export const BOND_SPREAD_BA = 0.005;          // Geld/Brief der Emissionsbank (je Seite)
export const BOND_MAX_LIVE = 2;
/** Kupon bei Ausgabe: Staatsrendite der Laufzeit + Aufschlag der Note, auf 1/8 gerundet */
export function bondCoupon(yGov, spread) { return Math.max(0.125, Math.round((yGov + spread) * 8) / 8); }
/** Erlösquote im Insolvenzverfahren: höher, wenn noch Eigenkapital hinter den Schulden steht */
export function bondRecovery(eq, debt) { return Math.round(clamp(0.2 + 0.3 * clamp((eq + debt) / Math.max(1, debt) - 1, 0, 1), 0.15, 0.5) * 100) / 100; }

// ====================================================================== 7. Partner
export const JV_SHARE = [0.3, 0.4, 0.5, 0.6, 0.7];
export const SUPPLY_PRICE = [-0.02, 0, 0.02];    // Auf-/Abschlag gegenüber dem Marktpreis (zwischen Freunden nur 0)
export const SUPPLY_Q = [2, 4, 6];
export const SUPPLY_VOL = 0.5;                   // Volumen je Quartal höchstens so viele Quartalsgewinne der kleineren Firma
export const SUPPLY_LEVEL = 0.004;               // Effizienz: Gewinnniveau beider Seiten für die Laufzeit
export const PARTNER_MAX = 2;
export const PRICEWAR = { cost: 0.3, gain: 0.005, hit: 0.005, gapQ: 2 };
export const BOARD_SEATS = 3;
export const BOARD_DAYS = 2;
/** Was der Aufsichtsrat genehmigen muss */
export const BOARD_ITEMS = { project: 'Großprojekt', bond: 'Anleihe', jv: 'Joint Venture', site: 'Neuer Standort' };

// ====================================================================== 7b. Paket 5: Aufsichtsrat, Geschäftsordnung, Personalplan
/**
 * Aufsichtsrat ab der Gründung (§ 95 AktG: mindestens drei Mitglieder): drei erfundene Mitglieder (Computer), Vergütung je
 * Mitglied und Jahr nach Umsatzklasse (wie KEY_BANDS), Vorsitz +KEY_CHAIR. Nach dem Börsengang übernehmen die größten
 * menschlichen Aktionäre Sitze der Anteilseigner (firmmarket.boardMembers). Mitbestimmung nach Beschäftigten (Hauptbuch N):
 * ab 500 ein Drittel der Sitze für die Arbeitnehmer (1 von 3), ab 2.000 paritätisch (3 von 6, Vorsitz mit Zweitstimme
 * bei den Anteilseignern).
 */
export const AR_SEATS = 3;
export const AR_PAY = [24_000, 40_000, 80_000];   // je Mitglied und Jahr in €, Index wie KEY_BANDS
export const MB = { drittel: 500, paritaet: 2000 };
export function arPay(revYear, chair = false) { const i = Math.max(0, KEY_BANDS.indexOf(keyBand(revYear))); return Math.round(AR_PAY[i] * (chair ? 1 + KEY_CHAIR : 1)); }
/** Mitbestimmung nach Beschäftigten: Sitze gesamt und davon Arbeitnehmer */
export function mbOf(N) {
  const n = Number(N) || 0;
  if (n >= MB.paritaet) return { kind: 'paritaet', label: 'paritätisch (ab 2.000 Beschäftigten)', seats: 6, emp: 3 };
  if (n >= MB.drittel) return { kind: 'drittel', label: 'Drittelbeteiligung (ab 500 Beschäftigten)', seats: 3, emp: 1 };
  return { kind: 'keine', label: 'keine (unter 500 Beschäftigten)', seats: AR_SEATS, emp: 0 };
}
/**
 * Geschäftsordnung: je Art von Anlass eine Vorgabe, die gilt, wenn der Vorstand die Frist verpasst. Ohne Geschäftsordnung
 * bleibt alles wie bisher (Krise: schlechteste Antwort, Anlass: Standardantwort, Projekt: wie geplant, Tarif:
 * Zwangsschlichtung) und die verpasste Krisenfrist zählt in der Quartalsnote. Mit Geschäftsordnung zählt sie nicht – die
 * Vorgabe wählt aber nur unter den Antworten, die auch der Vorstand hätte (die Vertretung durch eine Führungskraft spart nur wenige Prozent der Sofortkosten), und nur selbst gelöste Krisen zählen in der Quartalsnote positiv.
 */
export const GO_STYLES = {
  vorsichtig: { label: 'vorsichtig', short: 'die sichere, meist teurere Antwort' },
  ausgewogen: { label: 'ausgewogen', short: 'die mittlere Antwort (bei Vorstandsanlässen die Standardantwort)' },
  mutig: { label: 'mutig', short: 'die günstigste, riskanteste Antwort' },
};
export const GO_CATS = {
  krise: { label: 'Krisen', short: 'Rückruf, Datenleck, Streikdrohung, Großkunde, Abwerbung, Lieferengpass' },
  anlass: { label: 'Vorstandsanlässe', short: 'die wöchentlichen kleinen Entscheidungen mit Frist bis zum Abend' },
  projekt: { label: 'Projektstufen', short: 'wie es nach einer bestandenen Stufe weitergeht' },
  tarif: { label: 'Tarifrunde', short: 'Angebot an die Gewerkschaft und Antwort nach einem Warnstreik' },
};
/** Krisen: Optionen stehen von sicher-teuer nach billig-riskant (die letzte ist die schlechteste Antwort) */
const GO_IDX = { vorsichtig: 0, ausgewogen: 1, mutig: 2 };
/**
 * Vorstandsanlässe (firmanlass.js): ausgewogen = die Standardantwort (wie ohne Geschäftsordnung), vorsichtig = die Antwort
 * ohne Streuung, mutig = die mit dem höchsten Erwartungswert (und meist der größten Streuung). So ist die Vorgabe nie
 * besser als ein Vorstand, der selbst die beste Antwort wählt.
 */
export const GO_ANLASS = {
  lieferant: { vorsichtig: 'wechseln', ausgewogen: 'abwarten', mutig: 'vorkasse' },
  rabatt: { vorsichtig: 'nachgeben', ausgewogen: 'nachgeben', mutig: 'hart' },
  kraft: { vorsichtig: 'halten', ausgewogen: 'ziehen', mutig: 'ziehen' },
  gelegenheit: { vorsichtig: 'nein', ausgewogen: 'nein', mutig: 'gross' },
  eilauftrag: { vorsichtig: 'ablehnen', ausgewogen: 'ablehnen', mutig: 'annehmen' },
};
export const GO_PROJ = { vorsichtig: 'gruendlich', ausgewogen: 'plan', mutig: 'zuegig' };
export const GO_TARIF = { offen: { vorsichtig: 'annehmen', ausgewogen: 'kompromiss', mutig: 'hart' }, warnstreik: { vorsichtig: 'nachbessern', ausgewogen: 'schlichtung', mutig: 'hart' } };
/** Vertretung: welcher Schlüsselvorstand eine Anlassart nach Vorgabe entscheidet (sonst die Sprecherin bzw. der Sprecher) */
export const GO_ROLE = {
  rueckruf: 'technik', datenleck: 'technik', abwerbung: 'technik', grosskunde: 'vertrieb', lieferengpass: 'vertrieb', streik: 'finanzen', tarif: 'finanzen',
  lieferant: 'finanzen', rabatt: 'vertrieb', kraft: 'technik', gelegenheit: 'finanzen', eilauftrag: 'vertrieb', projekt: 'technik',
};
/** kleine Verbesserung, wenn ein Schlüsselvorstand vertritt: Sofort- und Folgekosten × (1 − GO_REP_K × wirksame Stärke) */
export const GO_REP_K = 0.03;
export function goRepK(pow) { return pow > 0 ? clamp(1 - GO_REP_K * pow, 0.85, 1) : 1; }
export function goStyle(go, cat) { const v = go?.[cat]; return GO_STYLES[v] ? v : null; }
/** Antwort nach Geschäftsordnung (null = keine Vorgabe, es bleibt beim bisherigen Weg) */
export function goCrisisOpt(kind, style) {
  const o = CRISES[kind]?.options;
  if (!o || GO_IDX[style] == null) return null;
  return o[Math.min(o.length - 1, GO_IDX[style])]?.id ?? null;
}
export function goAnlassOpt(kind, style) { return GO_ANLASS[kind]?.[style] ?? null; }
/** Vertretung: zuständige Person (Rolle der Anlassart, sonst Sprecher/in), sonst null */
export function goRep(pf, kind) {
  const keys = pf?.keys ?? [];
  return keyOf(pf, GO_ROLE[kind]) ?? keys.find((k) => k.chair) ?? null;
}
/**
 * Personalplan (Hauptbuch N): Belegschaft gegenüber dem Bedarf. schlank 95 % (Lohn −5 %, davon fressen Überstunden und
 * Ausschuss HR_OVER wieder auf; Stimmung und Fluktuation leiden), Bedarf 100 %, Puffer 105 % (Lohn +5 %, bessere Stimmung,
 * weniger Fluktuation). Abbau kostet Abfindung (HR_SEVER Jahreslöhne je Kopf, mit Mitbestimmung Sozialplan ×HR_SOZ),
 * Aufbau Einarbeitung (HR_RAMP Jahreslöhne je Kopf; die neuen Leute sind erst nach einem Quartal voll da).
 */
export const HR_PLAN = {
  schlank: { label: 'schlank (95 %)', hc: 0.95, short: 'spart Lohn, aber Überstunden, Ausschuss und schlechtere Stimmung', mood: -6, turn: 0.03 },
  bedarf: { label: 'nach Bedarf (100 %)', hc: 1, short: 'so viele Leute, wie Absatz und Fertigung brauchen', mood: 0, turn: 0 },
  puffer: { label: 'mit Puffer (105 %)', hc: 1.05, short: 'kostet Lohn, dafür Luft für Urlaub, Krankheit und Spitzen', mood: 5, turn: -0.02 },
};
export const HR_OVER = 0.8;
export const HR_SEVER = 0.5;
export const HR_SOZ = 1.25;
export const HR_RAMP = 0.25;
/** Lohn-Wirkung eines Plans als Faktor auf die Lohnsumme (schlank: −5 % + 80 % davon zurück = −1 %) */
export function hrWageK(plan) { const h = HR_PLAN[plan]?.hc ?? 1; return h < 1 ? 1 - (1 - h) * (1 - HR_OVER) : h; }
/** Weiterbildung: Budget je Beschäftigtem und Jahr; wirkt auf Fluktuation, Stimmung und Projektchancen (Qualität) */
export const HR_TRAIN = {
  keine: { label: 'keine', eur: 0, turn: 0, mood: 0, dp: 0, short: 'nur die Pflichtschulungen' },
  basis: { label: 'Grundprogramm', eur: 500, turn: -0.01, mood: 2, dp: 0.01, short: '500 € je Kopf und Jahr: weniger Fluktuation, etwas bessere Projekte' },
  stark: { label: 'Akademie', eur: 1500, turn: -0.03, mood: 4, dp: 0.02, short: '1.500 € je Kopf und Jahr: deutlich weniger Fluktuation, bessere Projekte' },
};

// ====================================================================== 8. Marke & Kommunikation
/**
 * Werbung: cost = laufende Kosten als Anteil am Gewinnniveau (der Markt preist sie ein wie Löhne). Bis 0.117 liefen sie
 * als Barbuchung (0,06 bzw. 0,16 Quartalsgewinne) – die wirkte 1 : 1, die Marke aber über das Gewinnniveau etwa
 * 60-fach, Werbung war deshalb fast immer gut (BALANCING 36). Jetzt lohnt sie sich in Endkundenbranchen knapp, sonst kaum.
 */
export const ADS = {
  keins: { label: 'keine Werbung', cost: 0, lift: 0 },
  wenig: { label: 'wenig Werbung', cost: 0.02, lift: 10 },
  viel: { label: 'viel Werbung', cost: 0.05, lift: 22 },
};
/** Markenwert-Ziel: Werbung wirkt stärker, wenn die Leute gern einkaufen (Konsumklima −1 … +1) */
export function brandTarget(ads, climate = 0) { return clamp(50 + (ADS[ads]?.lift ?? 0) * (1 + 0.5 * clamp(climate, -1, 1)) + 10 * clamp(climate, -1, 1), 10, 95); }
/** Gewinnniveau aus dem Markenwert (50 = neutral) */
export function brandMult(brand, sector) { return 1 + (CONSUMER_FACING.has(sector) ? 1.5 : 0.6) * 0.08 * (clamp(brand, 0, 100) - 50) / 50; }
export const IDAY_TONES = {
  nuechtern: { label: 'nüchtern', short: 'Zahlen und Pläne, ohne Schönfärberei' },
  zuversichtlich: { label: 'zuversichtlich', short: 'Chancen betonen' },
  selbstkritisch: { label: 'selbstkritisch', short: 'Fehler einräumen, Kurs erklären' },
};
export const IDAY_DAYS = 2;            // Fragen sammeln, dann Bericht
export const IDAY_Q_MAX = 12;

/** Anzeigeliste für den Client */
export function ctlCatalog() {
  const list = (t) => Object.entries(t).map(([id, v]) => ({ id, label: v.label, short: v.short ?? '' }));
  return {
    sizes: list(PROJ_SIZE), budgets: list(PROJ_BUDGET), wages: list(WAGES), regions: Object.entries(REGIONS).map(([id, v]) => ({ id, label: v.label, cost: v.cost, energy: v.energy, sub: v.sub })),
    hedges: list(HEDGE), hedgeFee: HEDGE_FEE, stageChoices: list(STAGE_CHOICE), signals: list(STAGE_SIGNAL), subsidies: Object.entries(SUBSIDIES).map(([id, v]) => ({ id, label: v.label, cond: v.cond, quarters: v.quarters })), bids: list(BIDS),
    terms: BOND_TERMS, jvShares: JV_SHARE, supplyPrices: SUPPLY_PRICE, supplyQ: SUPPLY_Q, ads: list(ADS), tones: list(IDAY_TONES),
    stageQ: STAGE_Q, stageT: { size: STAGE_T_SIZE, budget: STAGE_T_BUDGET, jitter: STAGE_JITTER },
  };
}

// ====================================================================== 9. Tiefe: Produkte, Marktanteil, Schlüsselpersonen, Meilensteine, Firmenkauf
// (Logik in firmdepth.js und firmbuy.js). Maßeinheit wie oben: Quartalsgewinn E der Firma bzw. relative Änderung des
// Gewinnniveaus. Alles wirkt über die Unternehmenszahlen, nie direkt auf den Kurs.

/** Produkte: Höchstwirkung aufs Gewinnniveau je Art (× Umfang). Ersetzt den einmaligen Sprung plus abklingendes Wachstum. */
export const PROD_PEAK = { std: 0.05, pharma: 0.11 };
export const PROD_EV_K = 0.7;               // mittlere Wirkung über den Lebenszyklus (Anteil an der Höchstwirkung) für den Erwartungswert (Reife 6 Quartale: etwa 0,7 über drei Jahre)
export const PROD_MAX = 4;                   // aktive Produkte je Firma (das schwächste läuft beim fünften aus)
export const PROD_MATURE = 6;                // Reife endet nach so vielen Quartalen seit der Einführung (ohne Pflege); 10 → 6 siehe BALANCING Abschnitt 24
export const PROD_DECLINE = 0.15;            // Rückgang je Quartal (Anteil an der Höchstwirkung)
export const PROD_RESIDUAL = 0.25;           // bleibt nach dem Auslaufen dauerhaft (Stammkundschaft)
/** Relaunch/Pflege: Kosten in Quartalsgewinnen (× Umfang), Verlängerung der Reife, höchstens so oft je Produkt */
export const PROD_CARE = { cost: 0.3, ext: 4, max: 2 };
export const PHASES = { anlauf: 'Anlauf', wachstum: 'Wachstum', reife: 'Reife', rueckgang: 'Rückgang' };
/** Lebenszyklus: Phase und Anteil an der Höchstwirkung nach age Quartalen (care = Zahl der Relaunches) */
export function prodCurve(age, care = 0) {
  const a = Math.max(0, Math.floor(age));
  const end = PROD_MATURE + PROD_CARE.ext * Math.max(0, care);
  if (a <= 1) return { phase: 'anlauf', w: a === 0 ? 0.4 : 0.55, left: null };
  if (a <= 4) return { phase: 'wachstum', w: [0.75, 0.9, 1][a - 2], left: null };
  if (a <= end) return { phase: 'reife', w: 1, left: end - a };
  return { phase: 'rueckgang', w: Math.max(PROD_RESIDUAL, 1 - PROD_DECLINE * (a - end)), left: null };
}
/** ausgelaufen: der Rückgang hat den dauerhaften Rest erreicht */
export function prodOver(age, care = 0) { const c = prodCurve(age, care); return c.phase === 'rueckgang' && c.w <= PROD_RESIDUAL + 1e-9; }
/**
 * Startprodukte (firmdepth.starters): Eine neu gegründete Firma bringt ihr Stammgeschäft als 2–3 Produkte mit – eines in
 * der Reife, eines im Wachstum, ab genug Kapital (cap3 × Mindestkapital, nicht Pharma) eines im Anlauf. ages: Alter in
 * Quartalen je Phase (fester Zufall wählt eines), size: Umfang (Höchstwirkung PROD_PEAK × Umfang, Relaunch-Kosten).
 * Ihr ungepflegter Lebenszyklus ist im Gewinnniveau eingeplant (Plan-Kurve, x.plan): Ohne Entscheidung bleibt das
 * Gewinnniveau genau wie bei einer Gründung ohne Produkte; Relaunch, Nachfolger und Preisklasse wirken gegenüber diesem Plan.
 */
export const START_PROD = { ages: { reife: [5, 6], wachstum: [2, 3], anlauf: [0, 1] }, size: 'klein', cap3: 2 };
/** Startbonus: das erste Projekt einer Firma läuft je Stufe so viel schneller (Kosten und Chancen unverändert) */
export const FIRST_PROJ_T = 0.75;

/** Marktanteil: Umsatz (wie in den Quartalszahlen abgeleitet), bei Spielerfirmen gewichtet mit dem Absatz */
export const SHARE_PRICE = { masse: 1.12, premium: 0.92 };
export const SHARE_HIST = 16;
export function salesWeight({ price = null, brand = 50, sales = 0, war = false } = {}) {
  return (SHARE_PRICE[price] ?? 1) * (1 + 0.15 * (clamp(brand, 0, 100) - 50) / 50) * (1 + 0.03 * sales) * (war ? 1.08 : 1);
}

/** Schlüsselpersonen (erfundene Namen aus Bausteinen) */
export const KEY_ROLES = {
  technik: { label: 'Technik', title: 'Technikvorstand', short: 'Projektstufen gelingen eher' },
  finanzen: { label: 'Finanzen', title: 'Finanzvorstand', short: 'günstigere Finanzierung: Zinsen, Kupon, Absicherung' },
  vertrieb: { label: 'Vertrieb', title: 'Vertriebsvorstand', short: 'mehr Absatz und eine stärkere Marke' },
};
export const KEY_MAX = 3;
/** Bewerber je Rolle und Firmenmonat (Einstellung firmKeyCands, 1 bis KEY_CANDS_MAX) */
export const KEY_CANDS = 3;
export const KEY_CANDS_MAX = 5;
export function keyCandsN(cfg) { const n = Math.round(Number(cfg?.firmKeyCands ?? KEY_CANDS)); return Number.isFinite(n) ? clamp(n, 1, KEY_CANDS_MAX) : KEY_CANDS; }
/**
 * Paket 5 „Personal und Führung in Euro“: Gehaltsband je Jahr nach Umsatzklasse der Firma (Jahresumsatz in €). Stärke 1
 * verdient den unteren Rand, Stärke 3 den oberen; dazu Schwerpunkt (KEY_TRAITS sal) und persönliche Forderung (salK).
 * Vorher waren Gehälter ein Anteil des Gewinnniveaus (0,2–0,8 % je Quartal, 44–104 Tsd. € im Jahr) – eine Firma mit
 * Verlust hatte billige Vorstände.
 */
export const KEY_BANDS = [
  { max: 50e6, lo: 180_000, hi: 300_000, label: 'Jahresumsatz unter 50 Mio. €' },
  { max: 250e6, lo: 300_000, hi: 600_000, label: 'Jahresumsatz 50 bis 250 Mio. €' },
  { max: Infinity, lo: 500_000, hi: 1_200_000, label: 'Jahresumsatz über 250 Mio. €' },
];
/** Vorsitz (Sprecherin bzw. Sprecher des Vorstands, Vorsitz im Aufsichtsrat): Aufschlag aufs Gehalt bzw. die Vergütung */
export const KEY_CHAIR = 0.3;
/** Personalberater: Honorar beim Einstellen, Anteil am ersten Jahresgehalt */
export const KEY_HUNTER = 0.3;
/** Steuersatz der Buchhaltung (accrules.TAX): Gehälter sind Aufwand vor Steuern, das Gewinnniveau zählt nach Steuern */
export const KEY_TAX = 0.25;
export function keyBand(revYear) { const r = Number(revYear) || 0; return KEY_BANDS.find((b) => r < b.max) ?? KEY_BANDS.at(-1); }
/** Mitte des Bandes (Maßstab der Wirkungen) */
export function keyBandMid(revYear) { const b = keyBand(revYear); return (b.lo + b.hi) / 2; }
/** Jahresgehalt in € nach Stärke (1 unterer, 3 oberer Rand des Bandes) */
export function keySalary(str, revYear) { const b = keyBand(revYear); return b.lo + (b.hi - b.lo) * clamp(((Number(str) || 1) - 1) / 2, 0, 1); }
/** Antrittsgeld als Anteil am Jahresgehalt: 25 % je Stärkestufe, mit Schwerpunkt („Bodenständig“ +25 %), höchstens 100 % */
export function keyFeeK(str, trait = null) { return clamp(0.25 * (Number(str) || 1) * (KEY_TRAITS[trait]?.fee ?? 1), 0, 1); }
/**
 * Wirkung aufs Ergebnis in € je Jahr (vor Steuern): Anteil KEY_EFF × wirksame Stärke × Mitte des Gehaltsbandes. Geeicht
 * mit firmsim (docs/BALANCING.md, Paket 5): bei Stärke 2 trägt die Wirkung etwa das Gehalt, schwächere Personen kosten
 * netto etwas, stärkere bringen etwas – dafür sind Antrittsgeld und Personalberater höher. Technik wirkt vor allem über
 * die Projektchancen (keyStageBonus), Finanzen über Kupon und Absicherung, Vertrieb über Marke und Absatz.
 */
export const KEY_EFF = { technik: 0.3, finanzen: 0.55, vertrieb: 0.5 };
export function keyEffEur(role, pow, revYear) { return (KEY_EFF[role] ?? 0) * (Number(pow) || 0) * keyBandMid(revYear); }
/** Jahresbetrag in € (vor Steuern) als Anteil am Quartalsgewinn E (nach Steuern), höchstens 50 % */
export function eurToLevel(yearEur, E) { return E > 0 ? clamp(((Number(yearEur) || 0) / 4) * (1 - KEY_TAX) / E, 0, 0.5) : 0; }
/**
 * Schwerpunkt einer Bewerbung: je ein Vor- und ein Nachteil, damit keine Wahl offensichtlich die beste ist.
 * sal/fee: Faktor auf Gehalt bzw. Antrittsgeld, x: Faktor auf die Wirkung (wirksame Stärke = Stärke × x),
 * loyal: Verschiebung der Loyalität (Start und Ziel), crisis: Faktor auf die Sofortkosten einer Krise.
 */
export const KEY_TRAITS = {
  sparsam: { label: 'Kostenbewusst', pro: '25 % weniger Gehalt', con: '15 % weniger Wirkung', sal: 0.75, fee: 1, x: 0.85, loyal: 0, crisis: 1 },
  wachstum: { label: 'Wachstum', pro: '20 % mehr Wirkung', con: '20 % mehr Gehalt, wechselt eher', sal: 1.2, fee: 1, x: 1.2, loyal: -12, crisis: 1 },
  krise: { label: 'Krisenerfahren', pro: 'Krisen kosten sofort 20 % weniger', con: '10 % mehr Gehalt', sal: 1.1, fee: 1, x: 1, loyal: 0, crisis: 0.8 },
  treu: { label: 'Bodenständig', pro: 'bleibt der Firma eher treu', con: '25 % mehr Antrittsgeld', sal: 1, fee: 1.25, x: 1, loyal: 12, crisis: 1 },
};
/** Wechselbereitschaft (verdeckt bis zum Gespräch): Verschiebung der Loyalität */
export const KEY_WB = { gering: { label: 'gering', loyal: 8 }, mittel: { label: 'mittel', loyal: 0 }, hoch: { label: 'hoch', loyal: -10 } };
/** Gespräch führen: deckt die Wechselbereitschaft auf, kostet nichts (Zeit), höchstens KEY_TALKS je Firmenmonat */
export const KEY_TALK = 0;
export const KEY_TALKS = 1;
const traitOf = (k) => KEY_TRAITS[k?.trait] ?? null;
/** wirksame Stärke (Stärke × Schwerpunkt); Personen ohne Schwerpunkt (ältere Spielstände) wirken mit ihrer Stärke */
export function keyPow(k) { return k ? (k.str ?? 0) * (traitOf(k)?.x ?? 1) : 0; }
/** Jahresgehalt einer Bewerbung in €: Band nach Umsatzklasse, Stärke, Schwerpunkt und persönliche Forderung (salK) */
export function keyCandSal(c, revYear) { return Math.round(keySalary(c.str, revYear) * (traitOf(c)?.sal ?? 1) * (c.salK ?? 1)); }
/** Antrittsgeld einer Bewerbung in € (Anteil am Jahresgehalt) und Honorar des Personalberaters */
export function keyCandFee(c, revYear) { return Math.round(keyFeeK(c.str, c.trait) * keyCandSal(c, revYear)); }
export function keyCandHunter(c, revYear) { return Math.round(KEY_HUNTER * keyCandSal(c, revYear)); }
/** Loyalitätsverschiebung aus Schwerpunkt und Wechselbereitschaft */
export function keyLoyB(c) { return (traitOf(c)?.loyal ?? 0) + (KEY_WB[c?.wb]?.loyal ?? 0); }
/** Faktor auf die Sofortkosten einer Krise (bester krisenerfahrener Mensch im Vorstand) */
export function keyCrisis(pf) { return Math.min(1, ...(pf?.keys ?? []).map((k) => traitOf(k)?.crisis ?? 1)); }
/** dauerhafte Wirkung aufs Gewinnniveau (ohne Gehalt) als Anteil am Quartalsgewinn E: Euro-Wirkung (keyEffEur) ÷ E */
export function keyLevel(role, pow, revYear, E) { return eurToLevel(keyEffEur(role, pow, revYear), E); }
/** Gewinnniveau netto (Wirkung und Gehalt, beide als Anteil an E) – so wird es beim Einstellen verbucht */
export function keyNet(effK, salK) { return (1 + effK) * (1 - salK) - 1; }
export const keyStageBonus = (str) => 0.025 * str;
export const keyBrandLift = (str) => 2 * str;
export const keyCouponCut = (str) => 0.125 * str;          // Prozentpunkte weniger Kupon bei neuen Anleihen
export const keyHedgeK = (str) => 1 - 0.15 * str;           // Faktor auf die Bankgebühr der Absicherung
/** Abwerbung: Frist für das Gegenangebot (Handelstage), Gehaltsaufschlag, Ablöse höchstens capE × Stärke × E der kleineren Firma */
export const KEY_POACH = { days: 2, raise: 0.25, capE: 0.06, aiP: 0.06 };
/** Ziel der Loyalität: Stimmung der Belegschaft, Gehaltserhöhungen (Gegenangebote), Erfolg der Firma */
export function loyalTarget({ mood = 60, raises = 0, growing = false } = {}) { return clamp(45 + 0.5 * (mood - 55) + 8 * raises + (growing ? 8 : 0), 5, 95); }
/** Wahrscheinlichkeit, dass eine Person ohne Gegenangebot geht */
export function leaveP(loyal) { return clamp(0.85 - loyal / 100, 0.1, 0.75); }
export function keyOf(pf, role) { return (pf?.keys ?? []).find((k) => k.role === role) ?? null; }
export function keyBonus(pf) { const k = keyOf(pf, 'technik'); return k ? keyStageBonus(keyPow(k)) : 0; }
export function keyBrand(pf) { const k = keyOf(pf, 'vertrieb'); return k ? keyBrandLift(keyPow(k)) : 0; }
export function keySales(pf) { return keyPow(keyOf(pf, 'vertrieb')); }
export function keyCoupon(pf) { const k = keyOf(pf, 'finanzen'); return k ? keyCouponCut(keyPow(k)) : 0; }
export function keyHedge(pf) { const k = keyOf(pf, 'finanzen'); return k ? keyHedgeK(keyPow(k)) : 1; }
const FIRST = ['Anna', 'Jonas', 'Lea', 'Felix', 'Mira', 'Paul', 'Ida', 'Ben', 'Nora', 'Emil', 'Greta', 'Theo', 'Lina', 'Oskar', 'Frida', 'Moritz', 'Hanna', 'Karl', 'Ella', 'Jakob', 'Wiebke', 'Till'];
const LAST_A = ['Brem', 'Hall', 'Lind', 'Ost', 'Wend', 'Kalt', 'Rau', 'Sten', 'Grau', 'Hol', 'Mar', 'Fren', 'Tal', 'Wil', 'Dorn', 'Kess', 'Ulm', 'Ried'];
const LAST_B = ['inger', 'hagen', 'berg', 'dorf', 'eck', 'wald', 'hausen', 'loh', 'stein', 'feld', 'au', 'brink', 'mann', 'rode'];
const PAST = ['aus dem Mittelstand', 'aus einem Konzern', 'aus der Forschung', 'aus einem Startup', 'aus der Beratung', 'aus dem Ausland zurück', 'aus der Verwaltung'];
/** erfundener Name aus Bausteinen (keine realen Personen) und Werdegang */
export function keyName(rnd = Math.random) {
  const pick = (a) => a[Math.floor(rnd() * a.length) % a.length];
  return { name: `${pick(FIRST)} ${pick(LAST_A)}${pick(LAST_B)}`, past: pick(PAST) };
}

/** Meilensteine: Abzeichen im Firmenporträt, Punkte in der Unternehmer-Rangliste (gedeckelt) */
export const MILESTONES = [
  { id: 'produkt', label: 'Erstes Produkt', text: 'Das erste eigene Produkt ist am Markt.', pts: 3, art: 'rocket' },
  { id: 'dividende', label: 'Erste Dividende', text: 'Die Firma hat zum ersten Mal Gewinn ausgeschüttet.', pts: 3, art: 'coins' },
  { id: 'staat', label: 'Erster Staatsauftrag', text: 'Das Beschaffungsamt Wiborien hat der Firma einen Auftrag erteilt.', pts: 3, art: 'parliament' },
  { id: 'boerse', label: 'Börsengang', text: 'Die Aktie ist an der Börse Wiborien notiert.', pts: 4, art: 'bell' },
  { id: 'wert100', label: 'Börsenwert über 100 Mio. €', text: 'Der Börsenwert hat 100 Mio. € überschritten.', pts: 4, art: 'chart' },
  { id: 'serie4', label: 'Vier Quartale Gewinnsteigerung', text: 'Vier Quartale in Folge mehr Gewinn je Aktie.', pts: 5, art: 'levelup' },
  { id: 'marke70', label: 'Starke Marke', text: 'Der Markenwert liegt über 70.', pts: 3, art: 'star' },
  { id: 'krisenfest', label: 'Krisenfest', text: 'Drei Krisen gemeistert, keine Frist verpasst.', pts: 4, art: 'check' },
  { id: 'portfolio', label: 'Drei Produkte am Markt', text: 'Drei eigene Produkte gleichzeitig im Verkauf.', pts: 3, art: 'sparkles' },
  { id: 'team', label: 'Volle Führungsmannschaft', text: 'Technik, Finanzen und Vertrieb sind besetzt.', pts: 2, art: 'users' },
  { id: 'zukauf', label: 'Erster Firmenkauf', text: 'Die Firma hat ein anderes Unternehmen übernommen.', pts: 3, art: 'briefcase' },
];
export const MILE_RANK_CAP = 25;
export function milePoints(miles) { return Math.min(MILE_RANK_CAP, MILESTONES.reduce((a, m) => a + (miles?.[m.id] ? m.pts : 0), 0)); }

/** Firmenkauf: Aufschläge, Grenzen, Integration */
export const BUY = {
  prems: [0, 0.1, 0.2, 0.3, 0.4, 0.5],   // Aufschlag auf den fairen Wert (Startup) bzw. den Kurs (Computerfirma)
  aiMin: 0.1,                            // Computerfirma: mindestens 10 % über dem Kurs
  friendMax: 0.1,                        // Freunde/Clan: höchstens 10 % (keine Fantasiepreise)
  days: 3,                               // Frist für die Antwort eines Gründers
  integK: 0.5,                           // Integrationskosten in Quartalsgewinnen der Zielfirma
  synSame: [0.02, 0.12], synNear: [-0.04, 0.08],   // Synergien (Anteil am Gewinn der Zielfirma), verteilt auf synQ Quartale
  synQ: 2,
};
/** Annahme durch die Aktionäre einer Computerfirma: höher bei mehr Aufschlag */
export function buyAcceptP(prem) { return Math.round(clamp(0.35 + prem, 0.3, 0.85) * 100) / 100; }

/** Anzeigeliste für den Client (Tiefe) */
export function depthCatalog() {
  return {
    roles: Object.entries(KEY_ROLES).map(([id, v]) => ({ id, label: v.label, title: v.title, short: v.short })),
    traits: Object.entries(KEY_TRAITS).map(([id, v]) => ({ id, label: v.label, pro: v.pro, con: v.con })),
    phases: PHASES, prodMax: PROD_MAX, keyMax: KEY_MAX, prems: BUY.prems, careMax: PROD_CARE.max, firstProjT: FIRST_PROJ_T,
    milestones: MILESTONES.map((m) => ({ id: m.id, label: m.label, text: m.text, pts: m.pts, art: m.art })), mileCap: MILE_RANK_CAP,
    sc: scCatalog(),   // Lieferkette Stufe 0: Preisklassen, Lagerarten, Einkaufsindizes
  };
}
