// Lieferkette der Spielerfirmen – reine Regeln und Zahlen (ohne Spielzustand), docs/LIEFERKETTE.md Abschnitt 2 und 3.
//
// Stufe 0: Branchenkatalog (Vorprodukte, Einheiten, Lagerart), Preisklassen, Stückrechnung, Qualität, Einkaufsindizes
// (Parameter) und der Rahmen für Entscheidungen und Autopilot. Genutzt von firmsc.js, scindex.js, firmdepth.js, Tests.
//
// Grundsatz: Die Stückrechnung zerlegt die Wirkung eines Produkts nur in Menge × (Preis − Stückkosten). Bei Bezugspreisen
// ergibt sie genau die bisherige Höchstwirkung (Vpk · (P − k) = peak · E0) – an Kurve und Gewinnniveau ändert sich nichts.
// Preisklassen verschieben nur Menge und Marge (Risiko), nie den Erwartungswert. Alles wirkt über die Unternehmenszahlen,
// nie direkt auf den Kurs.
import { clamp } from './util.js';

const r3 = (x) => Math.round(x * 1000) / 1000;

// ====================================================================== Einkaufsindizes (Parameter, Abschnitt 2.3)
/**
 * hl: Halbwertszeit in Handelstagen, sd: Schwankung im Gleichgewicht, pUp/up: Wahrscheinlichkeit je Quartal und Höhe eines
 * Engpass-Sprungs; pDn: Wahrscheinlichkeit eines Überangebots – seine Höhe dn folgt aus pUp · up = pDn · dn (Mittel 0).
 * via: 'energie' bzw. 'makro' = Preis steckt schon in quarterEnergy bzw. in der Branchenempfindlichkeit; die Lieferkette
 * zeigt ihn nur an und bucht ihn nie (kein Preis zweimal). area: über welchen Bereich die Abweichung gebucht wird.
 */
const IDX = {
  stahl: { label: 'Stahl und Metalle', hl: 60, sd: 0.1, pUp: 0.05, up: 0.3, pDn: 0.075, area: 'einkauf' },
  chips: { label: 'Halbleiter und Elektronik', hl: 45, sd: 0.12, pUp: 0.06, up: 0.4, pDn: 0.09, area: 'einkauf' },
  chemie: { label: 'Chemie und Kunststoffe', hl: 45, sd: 0.1, pUp: 0.05, up: 0.3, pDn: 0.075, area: 'einkauf' },
  zellen: { label: 'Batteriezellen', hl: 60, sd: 0.12, pUp: 0.06, up: 0.35, pDn: 0.09, area: 'einkauf' },
  teile: { label: 'Komponenten und Zukaufteile', hl: 45, sd: 0.08, pUp: 0.04, up: 0.25, pDn: 0.06, couple: { to: 'stahl', k: 0.5 }, area: 'einkauf' },
  wirkstoff: { label: 'Wirkstoffe und Laborbedarf', hl: 90, sd: 0.06, pUp: 0.03, up: 0.3, pDn: 0.045, area: 'einkauf' },
  papier: { label: 'Papier und Verpackung', hl: 60, sd: 0.08, pUp: 0.04, up: 0.2, pDn: 0.06, area: 'einkauf' },
  bau: { label: 'Baustoffe', hl: 90, sd: 0.06, pUp: 0.03, up: 0.2, pDn: 0.045, area: 'einkauf' },
  lizenz: { label: 'Software, Lizenzen und Rechte', hl: 120, sd: 0.03, pUp: 0.02, up: 0.15, pDn: 0.03, area: 'einkauf' },
  rechen: { label: 'Rechenzentrum und Cloud', hl: 90, sd: 0.05, pUp: 0.03, up: 0.2, pDn: 0.045, area: 'einkauf' },
  netz: { label: 'Netzentgelte', season: 0.04, area: 'einkauf' },   // Stufe je Saisonstart ±0–4 % (fest aus Hash), Mittel 0
  fracht: { label: 'Frachtraten', hl: 30, sd: 0.15, pUp: 0.06, up: 0.5, pDn: 0.09, area: 'logistik' },
  agrar: { label: 'Agrarrohstoffe', via: 'makro', area: null },      // = Weizen, steckt schon in SECTORS.consumer.wheat
  strom: { label: 'Strom', via: 'energie', area: null },             // steckt schon in quarterEnergy
  gas: { label: 'Gas', via: 'energie', area: null },
  oel: { label: 'Öl und Diesel', via: 'energie', area: null },
};
for (const v of Object.values(IDX)) if (v.pUp) v.dn = (v.pUp * v.up) / v.pDn;
export const INDICES = IDX;
/** Indizes mit eigener Bewegung (Mittelwert-Rückkehr und Sprünge) */
export const DYN_INDICES = Object.keys(IDX).filter((k) => IDX[k].hl);
/** Wertebereich eines Index (relative Preisabweichung) */
export const X_MIN = -0.5, X_MAX = 0.8;
export const SHOCK_HL = 30, RSS_HL = 20;
/** Rückkehrfaktor je Handelstag */
export const decay = (hl) => 0.5 ** (1 / hl);
/** Abweichung aus den Teilen, gekappt */
export const xOf = (parts) => clamp(parts, X_MIN, X_MAX);

// ====================================================================== Branchenkatalog (Abschnitt 3.2)
/**
 * loop: Kreislauf (voll | teilweise | lizenz | netz | eigen); inputs: Vorprodukte mit Anteil an den Materialkosten;
 * small/large: Einheit [Einzahl, Mehrzahl, Stückpreis „mittel“ in €]; matK: Materialanteil an den Stückkosten; logK:
 * Logistikanteil (null = Firma ist selbst Spediteur); pipe: Pipeline-Anteil (Stufe 3); days: Vorrat/Forderung/
 * Verbindlichkeit in Tagen (null = keine Vorräte); transport: übliche Wege (Stufe 2).
 */
export const SECTOR_SC = {
  industry: { loop: 'voll', inputs: { stahl: 0.45, teile: 0.3, chips: 0.15, chemie: 0.1 }, small: ['Baugruppe', 'Baugruppen', 6500], large: ['Maschine', 'Maschinen', 85000], matK: 0.55, logK: 0.06, pipe: 0.35, days: [75, 55, 40], transport: ['strasse'] },
  auto: { loop: 'voll', inputs: { teile: 0.3, zellen: 0.25, stahl: 0.25, chips: 0.2 }, small: ['Umbausatz', 'Umbausätze', 4500], large: ['Fahrzeug', 'Fahrzeuge', 34000], matK: 0.6, logK: 0.05, pipe: 0.2, days: [45, 30, 45], transport: ['schiene'] },
  consumer: { loop: 'voll', inputs: { agrar: 0.4, papier: 0.25, chemie: 0.2, teile: 0.15 }, small: ['Packung', 'Packungen', 4.2], large: ['Packung', 'Packungen', 4.2], matK: 0.5, logK: 0.08, pipe: 0.1, days: [35, 12, 40], transport: ['strasse'] },
  pharma: { loop: 'voll', inputs: { wirkstoff: 0.55, chemie: 0.25, papier: 0.2 }, small: ['Packung', 'Packungen', 38], large: ['Klinikpackung', 'Klinikpackungen', 380], matK: 0.3, logK: 0.03, pipe: 0.2, days: [120, 60, 50], transport: ['strasse', 'luft'] },
  materials: { loop: 'voll', inputs: { gas: 0.4, chemie: 0.3, stahl: 0.15, papier: 0.15 }, small: ['Tonne', 'Tonnen', 1150], large: ['Tonne', 'Tonnen', 1150], matK: 0.65, logK: 0.08, pipe: 0.3, days: [50, 45, 35], transport: ['schiene', 'schiff'] },
  defense: { loop: 'voll', inputs: { stahl: 0.35, chips: 0.35, teile: 0.3 }, small: ['Modul', 'Module', 120000], large: ['System', 'Systeme', 2400000], matK: 0.45, logK: 0.03, pipe: 0.5, days: [110, 75, 45], transport: ['schiene'] },
  health: { loop: 'teilweise', inputs: { wirkstoff: 0.35, teile: 0.25, chemie: 0.2, rechen: 0.2 }, small: ['Behandlung', 'Behandlungen', 1800], large: ['Gerät', 'Geräte', 24000], matK: 0.35, logK: 0.02, pipe: 0.15, days: [20, 40, 35], transport: ['strasse'] },
  tech: { loop: 'lizenz', inputs: { lizenz: 0.35, rechen: 0.35, chips: 0.3 }, small: ['Lizenzjahr', 'Lizenzjahre', 900], large: ['Hardwaregerät', 'Hardwaregeräte', 2400], matK: 0.25, logK: 0.01, pipe: 0.3, days: [5, 50, 30], transport: [] },
  banks: { loop: 'lizenz', fixed: true, inputs: { rechen: 0.45, lizenz: 0.4, strom: 0.15 }, small: ['Kontojahr', 'Kontojahre', 120], large: ['Firmenkredit', 'Firmenkredite', 9000], matK: 0.12, logK: 0, pipe: 0.2, days: null, transport: [] },
  media: { loop: 'lizenz', inputs: { lizenz: 0.5, rechen: 0.3, papier: 0.2 }, small: ['Abojahr', 'Abojahre', 96], large: ['Werbepaket', 'Werbepakete', 18000], matK: 0.4, logK: 0.02, pipe: 0.25, days: [10, 55, 40], transport: ['strasse'] },
  telecom: { loop: 'netz', fixed: true, inputs: { chips: 0.4, rechen: 0.25, strom: 0.2, bau: 0.15 }, small: ['Anschlussjahr', 'Anschlussjahre', 420], large: ['Firmennetz', 'Firmennetze', 36000], matK: 0.35, logK: 0, pipe: 0.25, days: [10, 35, 40], transport: ['netz'] },
  energy: { loop: 'netz', inputs: { oel: 0.3, gas: 0.3, netz: 0.25, teile: 0.15 }, small: ['MWh', 'MWh', 95], large: ['MWh', 'MWh', 95], matK: 0.55, logK: 0, pipe: 0.25, days: [20, 35, 30], transport: ['netz'] },
  utilities: { loop: 'netz', inputs: { gas: 0.35, netz: 0.3, bau: 0.2, chemie: 0.15 }, small: ['Haushaltsjahr', 'Haushaltsjahre', 1100], large: ['Gewerbejahr', 'Gewerbejahre', 14000], matK: 0.45, logK: 0, pipe: 0.15, days: [15, 40, 30], transport: ['netz'] },
  realestate: { loop: 'teilweise', inputs: { bau: 0.6, stahl: 0.2, gas: 0.2 }, small: ['Wohnungsjahr', 'Wohnungsjahre', 11000], large: ['Gewerbejahr', 'Gewerbejahre', 60000], matK: 0.3, logK: 0.01, pipe: 0.2, days: [5, 10, 40], transport: ['strasse'] },
  logistics: { loop: 'eigen', inputs: { oel: 0.5, teile: 0.2, rechen: 0.15, fracht: 0.15 }, small: ['Sendung', 'Sendungen', 14], large: ['Ladung', 'Ladungen', 1400], matK: 0.4, logK: null, pipe: 0.3, days: [3, 40, 35], transport: ['fuhrpark'] },
};
export const LOOP_LABEL = { voll: 'Einkauf, Lager, Transport und Vertrieb', teilweise: 'teilweise physisch', lizenz: 'Lizenzen, Rechenzentren und Energie, kaum Logistik', netz: 'Logistik ist das Netz', eigen: 'eigene Leistung (die Firma ist selbst Spediteur)' };
export const scOf = (sector) => SECTOR_SC[sector] ?? SECTOR_SC.industry;

// ====================================================================== Preisklassen (Abschnitt 3.3)
/**
 * price: Faktor auf den Stückpreis „mittel“, m: Stückmarge (P − k)/P, cyc: Konjunkturempfindlichkeit des Absatzes,
 * pi: Weitergabe von Kostensteigerungen (Stufe 1, × Preissetzungsmacht der Branche), claim: Qualitätsanspruch.
 * Der geplante Beitrag ist in allen Klassen gleich – nur Menge, Marge und damit das Risiko verschieben sich.
 */
export const CLASSES = {
  guenstig: { label: 'günstig', price: 0.75, m: 0.14, cyc: 1.3, pi: 0.25, claim: 40, short: 'mehr Menge, dünne Marge – stark von Vorproduktpreisen abhängig' },
  mittel: { label: 'mittel', price: 1, m: 0.2, cyc: 1, pi: 0.4, claim: 55, short: 'übliche Menge und Marge' },
  hochwertig: { label: 'hochwertig', price: 1.5, m: 0.28, cyc: 0.75, pi: 0.55, claim: 70, short: 'weniger Menge, dicke Marge – empfindlich bei der Qualität' },
};
/** gültige Preisklasse (nur eigene Schlüssel – „__proto__“, „toString“ usw. aus Anfragen zählen nicht) */
export const isCls = (c) => typeof c === 'string' && Object.hasOwn(CLASSES, c);
const clsOf = (c) => (isCls(c) ? CLASSES[c] : CLASSES.mittel);
/** Vorgabe aus dem Preishebel der Firma (bewusst nie „günstig“) */
export const defaultCls = (price) => (price === 'premium' ? 'hochwertig' : 'mittel');
/** Weitergabe von Kostensteigerungen (Stufe 1): Klasse × Preissetzungsmacht der Branche, höchstens 0,8 */
export const passOn = (cls, pricing = 0.5) => Math.min(0.8, clsOf(cls).pi * (Number(pricing) || 0.5) / 0.5);

// ====================================================================== Lagerarten (Abschnitt 3.6)
/** hold: Lagerkosten je Quartal (Anteil am Bestandswert), spoil: Verderb je Quartal, modes: mögliche Transportwege */
export const STORES = {
  normal: { label: 'normal', hold: 0.02, spoil: 0, modes: ['strasse', 'schiene', 'schiff', 'luft'], note: '' },
  verderblich: { label: 'verderblich', hold: 0.03, holdCold: 0.025, spoil: 0.06, spoilCold: 0.02, modes: ['strasse', 'luft'], note: 'Kühlkette; Sicherheitsbestand höchstens 10 Tage, Schiff nur mit Kühllager im Hafen' },
  sperrig: { label: 'sperrig', hold: 0.035, spoil: 0, modes: ['strasse', 'schiene', 'schiff'], note: 'Luftfracht nicht möglich' },
  digital: { label: 'digital', hold: 0, spoil: 0, modes: [], note: 'kein Lager, keine Logistik' },
};
export const MODE_LABEL = { strasse: 'Straße', schiene: 'Schiene', schiff: 'Schiff', luft: 'Luft', netz: 'Netz', fuhrpark: 'eigener Fuhrpark' };

/** Lagerart eines Produkts aus Branche, Stückliste und Einheit (Abschnitt 3.2, Spalte „Lagerart“) */
export function storeOf(sector, bill = [], big = false) {
  const has = (id) => bill.some((b) => b.in === id);
  const share = (id) => bill.find((b) => b.in === id)?.share ?? 0;
  switch (sector) {
    case 'industry': case 'auto': case 'materials': case 'defense': case 'realestate': return 'sperrig';
    case 'consumer': return has('agrar') ? 'verderblich' : 'normal';
    case 'pharma': return share('wirkstoff') >= 0.6 ? 'verderblich' : 'normal';   // Kühlkette bei hohem Wirkstoffanteil
    case 'health': return has('wirkstoff') ? 'verderblich' : 'normal';
    case 'tech': return big ? 'normal' : 'digital';                                // Hardware braucht ein Lager
    case 'media': return has('papier') ? 'normal' : 'digital';                     // Druck braucht ein Lager
    case 'energy': case 'utilities': return 'normal';
    default: return 'digital';                                                     // Banken, Telekommunikation, Logistik
  }
}

// ====================================================================== Stückliste und Stückrechnung (Abschnitt 3.2, 3.5)
/**
 * Stückliste: das Vorprodukt mit dem größten Anteil immer, dazu ein bis zwei weitere gewichtet nach Anteil; Anteile auf 1
 * normiert. u(slot) liefert festen Zufall in [0, 1). Banken und Telekommunikation: alle Positionen (fest).
 */
export function pickBill(sector, u = () => 0.5) {
  const sc = scOf(sector);
  const all = Object.entries(sc.inputs).sort((a, b) => b[1] - a[1]);
  let pick;
  if (sc.fixed) pick = all;
  else {
    pick = [all[0]];
    let rest = all.slice(1);
    const n = Math.min(rest.length, u('n') < 0.5 ? 1 : 2);
    for (let i = 0; i < n; i++) {
      const tot = rest.reduce((a, [, w]) => a + w, 0);
      let x = u(`w${i}`) * tot, j = 0;
      for (; j < rest.length - 1; j++) { x -= rest[j][1]; if (x < 0) break; }
      pick.push(rest[j]);
      rest = rest.filter((_, k) => k !== j);
    }
  }
  const tot = pick.reduce((a, [, w]) => a + w, 0);
  const bill = pick.map(([id, w]) => ({ in: id, share: r3(w / tot), via: IDX[id]?.via ?? null }));
  // Rundung: Summe genau 1 (Rest auf die größte Position)
  bill[0].share = r3(1 - bill.slice(1).reduce((a, b) => a + b.share, 0));
  return bill;
}
/** Einheit eines Produkts: klein (Startup, Mittelstand) oder groß (ab Konzern) */
export function unitOf(sector, big = false) {
  const [one, many, P0] = scOf(sector)[big ? 'large' : 'small'];
  return { unit: one, units: many, P0 };
}
/**
 * Stückrechnung beim Markteintritt: P = Einheitspreis × Klasse, k = P · (1 − m), Vpk = peak · E0 / (P − k) – so ergibt die
 * volle Reife genau die bisherige Höchstwirkung peak (Anteil am Gewinnniveau E0 ohne die laufenden Produkte).
 */
export function calcUnit({ sector, cls = 'mittel', big = false, peak = 0, E0 = 1 }) {
  const c = clsOf(cls);
  const { unit, units, P0 } = unitOf(sector, big);
  const P = P0 * c.price;
  const k = P * (1 - c.m);
  return { unit, units, big: !!big, P, k, mat: scOf(sector).matK, E0, Vpk: Math.max(0, peak) * E0 / (P - k) };
}
/** Absatz bei Anteil t des Gewinnniveaus (t = peak · w, plus Kundenübernahme) und Deckungsbeitrag in € */
export const volumeOf = (u, t) => (u && u.P > u.k ? (t * u.E0) / (u.P - u.k) : 0);
export const dbOf = (u, t) => (u ? t * u.E0 : 0);

// ====================================================================== Qualität (Abschnitt 3.6)
/** Befund der Projektstufen (firmrules.STAGE_SIGNAL): Wert und Wahrscheinlichkeit */
export const SIGNAL_V = { stark: 1, ordentlich: 0, schwach: -1 };
const SIGNAL_W = { stark: 0.3, ordentlich: 0.45, schwach: 0.25 };   // wie firmrules.STAGE_SIGNAL.w
/** Mittel des Befunds: wird abgezogen, damit die Qualität bei Standardwahl im Mittel genau 60 ist */
export const SIGNAL_MEAN = Object.entries(SIGNAL_W).reduce((a, [k, w]) => a + w * SIGNAL_V[k], 0);
const BUDGET_V = { hoch: 1, normal: 0, knapp: -1 };
export const Q_MEAN = 60, Q_MIN = 20, Q_MAX = 95, Q_NOISE = 4;
/**
 * Qualität beim Markteintritt: 60 + 8 · Ø Befund (zentriert) + 5 · (gründlich − zügig) + 4 · Budget + 3 · (Stärke
 * Technikvorstand − 2) + 4 · z, gekappt 20–95. sigs: Befunde der bestandenen Stufen, modes: Stufenentscheidungen.
 */
export function qualityOf({ sigs = [], modes = [], budget = 'normal', tech = null, z = 0 } = {}) {
  const sv = sigs.filter((x) => x in SIGNAL_V);
  const sig = sv.length ? sv.reduce((a, x) => a + SIGNAL_V[x], 0) / sv.length - SIGNAL_MEAN : 0;
  const md = modes.filter((x) => x === 'gruendlich').length - modes.filter((x) => x === 'zuegig').length;
  const q = Q_MEAN + 8 * sig + 5 * md + 4 * (BUDGET_V[budget] ?? 0) + 3 * (Number.isFinite(tech) ? tech - 2 : 0) + Q_NOISE * (Number(z) || 0);
  return Math.round(clamp(q, Q_MIN, Q_MAX));
}
/** Qualität des Nachfolgers: erbt 30 % des Abstands des Vorgängers zu 60 */
export const inheritQ = (q, predQ) => Math.round(clamp(q + 0.3 * ((Number(predQ) || Q_MEAN) - Q_MEAN), Q_MIN, Q_MAX));
/** Abschlag auf die Zufriedenheit, wenn die Qualität unter dem Anspruch der Klasse liegt (bis −6 bei 10 Punkten darunter) */
export const claimPen = (q, cls) => Math.min(6, 0.6 * Math.max(0, clsOf(cls).claim - q));
/**
 * Erwarteter Abschlag je Klasse bei Standardwahl (zwei Befunde, Budget normal, ohne Technikvorstand): wird wieder
 * hinzugezählt, damit die Qualität im Mittel nichts verschiebt – der Anspruch ist eingepreist, nur Abweichungen wirken.
 */
export const CLAIM_MEAN = (() => {
  const out = {};
  const sig = Object.entries(SIGNAL_W);
  for (const cls of Object.keys(CLASSES)) {
    let e = 0, wsum = 0;
    for (const [a, wa] of sig) for (const [b, wb] of sig) {
      for (let z = -6; z <= 6 + 1e-9; z += 0.01) {
        const w = wa * wb * Math.exp(-z * z / 2);
        const sv = (SIGNAL_V[a] + SIGNAL_V[b]) / 2 - SIGNAL_MEAN;
        const q = Math.round(clamp(Q_MEAN + 8 * sv + Q_NOISE * z, Q_MIN, Q_MAX));
        e += w * claimPen(q, cls); wsum += w;
      }
    }
    out[cls] = e / wsum;
  }
  return out;
})();
/**
 * Eingang „Qualität“ für die Zielzufriedenheit der Großkunden (firmclients.satTarget): K · (q̄ − 60) minus Abschlag unter
 * dem Anspruch (zentriert), gewichtet mit dem Beitrag der Produkte, gekappt ±6. Produkte von vor Stufe 0 (qOld) zählen
 * nicht – so ändert die Migration nichts an der Zufriedenheit.
 */
export function qualityInput(products = [], K = 0.15) {
  let w = 0, qs = 0, pen = 0;
  for (const p of products) {
    if (p.qOld || !Number.isFinite(p.q)) continue;
    const x = Math.max(0, p.cur ?? 0);
    if (!(x > 0)) continue;
    w += x; qs += x * p.q; pen += x * (claimPen(p.q, p.cls) - CLAIM_MEAN[isCls(p.cls) ? p.cls : 'mittel']);
  }
  if (!(w > 0)) return 0;
  return clamp(K * (qs / w - Q_MEAN) - pen / w, -6, 6);
}

// ====================================================================== Nachfolger (Abschnitt 3.6)
/**
 * Kundenübernahme: zusätzlicher Anteil am Gewinnniveau des Nachfolgers, läuft in vier Quartalen linear aus. Gerechnet
 * im selben Maß wie der Verlust des Vorgängers (Anteil am heutigen Gewinnniveau, ohne Umrechnung über E0): Sonst bekäme
 * eine seit dem Start des Vorgängers geschrumpfte Firma mehr zurück, als sie aufgibt (E0 alt ÷ E0 neu, ungedeckelt),
 * eine gewachsene weniger.
 */
export const CARRY_Q = 4;
export const carryFade = (age) => Math.max(0, 1 - Math.max(0, age) / CARRY_Q);
export function carryT({ predW = 0, residual = 0.25, predPeak = 0, K = 0.5 }) {
  const t = K * Math.max(0, (Number(predW) || 0) - residual) * (Number(predPeak) || 0);
  return Number.isFinite(t) ? Math.max(0, t) : 0;
}

// ====================================================================== Entscheidungen und Autopilot (Abschnitt 2.4, 2.5)
export const AREAS = { einkauf: 'Einkauf', logistik: 'Lager und Logistik', vertrieb: 'Vertrieb' };
export const AUTO_MODES = { vorschlag: 'Vorschlag (ein Tipp bestätigt)', ruhe: 'Ruhe (Autopilot entscheidet, Wochenzusammenfassung)' };
/** Vorrang beim Überlastungsschutz: Ausfälle vor Verträgen vor Angeboten (kleiner = wichtiger) */
export const DEC_PRIO = { ausfall: 0, unwetter: 0, streik: 0, ersatz: 1, vertragsende: 1, lager: 1, angebot: 2, gegenangebot: 2 };
export const prioOf = (kind) => DEC_PRIO[kind] ?? 1;
/** Empfehlung des Autopiloten: die vorgeschlagene Möglichkeit, sonst die erste (Regeln je Art kommen mit Stufe 1–3) */
export function autoRec(d) {
  const ids = (d?.opts ?? []).map((o) => o.id);
  return ids.includes(d?.rec) ? d.rec : ids[0] ?? null;
}

// ====================================================================== Anzeige
export function catalog() {
  return {
    classes: Object.entries(CLASSES).map(([id, c]) => ({ id, label: c.label, short: c.short, price: c.price, m: c.m, claim: c.claim })),
    stores: Object.entries(STORES).map(([id, s]) => ({ id, label: s.label, hold: s.hold, spoil: s.spoil, note: s.note })),
    indices: Object.entries(IDX).map(([id, x]) => ({ id, label: x.label, via: x.via ?? null })),
    areas: AREAS, autoModes: AUTO_MODES,
  };
}
