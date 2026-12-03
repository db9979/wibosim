// Spielwelt: fiktive Unternehmen, Sektoren, Makroökonomie, Zentralbank, Gesetzesvorlagen.
// Alle Firmen und Institutionen sind frei erfunden – Kurse entstehen ausschließlich im Orderbuch.
import { gauss, clamp } from './util.js';

export const SECTORS = {
  // rateEps: Gewinnwirkung je Prozentpunkt Zins (Banken verdienen an Zinsmarge) · gdpSens: Konjunkturbeta
  // pe: typisches KGV · payout: Ausschüttungsquote · pricing/cost: Preissetzungsmacht bzw. Kostenanteil bei Inflation
  tech:     { name: 'Technologie',  rateEps: 0,     gdpSens: 1.4, pe: 28, payout: 0.15, pricing: 0.6, cost: 0.3 },
  energy:   { name: 'Energie',      rateEps: 0,     gdpSens: 0.8, pe: 12, payout: 0.60, pricing: 1.0, cost: 0.5 },
  auto:     { name: 'Automobil',    rateEps: -0.02, gdpSens: 1.5, pe: 8,  payout: 0.40, pricing: 0.4, cost: 0.8 },
  banks:    { name: 'Banken',       rateEps: 0.08,  gdpSens: 1.1, pe: 10, payout: 0.50, pricing: 0.5, cost: 0.3 },
  pharma:   { name: 'Pharma',       rateEps: 0,     gdpSens: 0.3, pe: 18, payout: 0.45, pricing: 0.7, cost: 0.4 },
  consumer: { name: 'Konsum',       rateEps: -0.01, gdpSens: 0.9, pe: 16, payout: 0.50, pricing: 0.5, cost: 0.7 },
  industry: { name: 'Industrie',    rateEps: -0.01, gdpSens: 1.3, pe: 14, payout: 0.45, pricing: 0.5, cost: 0.8 },
  defense:  { name: 'Verteidigung', rateEps: 0,     gdpSens: 0.2, pe: 22, payout: 0.35, pricing: 0.8, cost: 0.4 },
};

export const COMPANIES = [
  // growth: erwartetes Gewinnwachstum p. a. (läuft langfristig auf ~3 % zurück) · payout überschreibt die Sektorquote
  { symbol: 'NVLT', name: 'Novalith Systems AG',   sector: 'tech',     price: 142.5, shares: 4.2e8, vol: 0.38, growth: 0.18,
    desc: 'Entwickelt KI-Beschleuniger und Rechenzentrumschips.', founded: 2004, hq: 'Dresden', employees: 18400 },
  { symbol: 'QBIT', name: 'Quantbit Software SE',  sector: 'tech',     price: 61.2,  shares: 3.1e8, vol: 0.45, growth: 0.25, payout: 0,
    desc: 'Cloud-Software für Logistik und Quantensimulation.', founded: 2011, hq: 'Berlin', employees: 6200 },
  { symbol: 'HLIO', name: 'Helion Energie AG',     sector: 'energy',   price: 38.9,  shares: 9.0e8, vol: 0.30, growth: 0.03,
    desc: 'Versorger mit Gas-, Wind- und Solarkraftwerken.', founded: 1952, hq: 'Essen', employees: 41000 },
  { symbol: 'VOLT', name: 'Voltwerk Motoren AG',   sector: 'auto',     price: 87.3,  shares: 5.5e8, vol: 0.33, growth: 0.04,
    desc: 'Autobauer im Umbau vom Verbrenner zum E-Antrieb.', founded: 1937, hq: 'Stuttgart', employees: 132000 },
  { symbol: 'RHBK', name: 'Rheinbank Holding',     sector: 'banks',    price: 24.6,  shares: 1.8e9, vol: 0.28, growth: 0.05,
    desc: 'Universalbank mit Privat- und Firmenkundengeschäft.', founded: 1870, hq: 'Frankfurt am Main', employees: 52000 },
  { symbol: 'MEDX', name: 'Medexa Pharma SE',      sector: 'pharma',   price: 112.0, shares: 2.4e8, vol: 0.25, growth: 0.07,
    desc: 'Onkologie- und Impfstoffhersteller mit starker Pipeline.', founded: 1898, hq: 'Mannheim', employees: 29000 },
  { symbol: 'KRMA', name: 'Kaufrausch Retail AG',  sector: 'consumer', price: 19.4,  shares: 7.0e8, vol: 0.29, growth: 0.03,
    desc: 'Warenhaus- und Onlinehandelskette.', founded: 1961, hq: 'Köln', employees: 38000 },
  { symbol: 'STHL', name: 'Stahlhafen Industrie',  sector: 'industry', price: 45.1,  shares: 6.3e8, vol: 0.27, growth: 0.02,
    desc: 'Stahl- und Anlagenbau, Zulieferer für Auto und Energie.', founded: 1891, hq: 'Duisburg', employees: 47000 },
  { symbol: 'AEGS', name: 'Aegis Defence Group',   sector: 'defense',  price: 203.8, shares: 1.2e8, vol: 0.31, growth: 0.12,
    desc: 'Radar-, Luftabwehr- und Fahrzeugsysteme.', founded: 1979, hq: 'München', employees: 14500 },
  { symbol: 'GRNH', name: 'Grünhain Wasserstoff',  sector: 'energy',   price: 9.85,  shares: 4.0e8, vol: 0.55, growth: 0.40, payout: 0,
    desc: 'Elektrolyseure und Wasserstoff-Infrastruktur, noch kaum profitabel.', founded: 2016, hq: 'Hamburg', employees: 1900 },
];

export const NEUTRAL_RATE = 2.5;   // Leitzins, bei dem die Sektor-KGVs kalibriert sind
export const TREND_GDP = 1.0;
export const INFL_TARGET = 2.0;

export function createMacro() {
  const m = {
    rate: 2.5, inflation: 2.3, gdp: 1.0, unemployment: 5.8,
    sentiment: 0,
    sectorMood: Object.fromEntries(Object.keys(SECTORS).map((k) => [k, 0])),
    regime: 'expansion',
    eqShift: { gdp: 0, inflation: 0, unemployment: 0 },   // dauerhafte Politikeffekte (klingen langsam ab)
    published: null,                                       // zuletzt veröffentlichte Konjunkturdaten
    history: [],
  };
  m.published = { inflation: m.inflation, gdp: m.gdp, unemployment: m.unemployment, ts: Date.now(), surprise: null };
  return m;
}

/**
 * Makrodynamik (dt in Spieljahren). Mean-Reversion zu Gleichgewichten, die vom Realzins, der Stimmung,
 * dem Konjunkturregime und Politikeffekten abhängen; Rauschen ist mit √dt skaliert.
 */
export function stepMacro(m, dtYears, sentimentHalfLifeYears) {
  const sq = Math.sqrt(dtYears);
  // Regimewechsel (Markov): Aufschwung dauert im Mittel ~6 Spieljahre, Rezession ~1,2
  if (m.regime === 'expansion' && Math.random() < 0.16 * dtYears) m.regime = 'recession';
  else if (m.regime === 'recession' && Math.random() < 0.8 * dtYears) m.regime = 'expansion';
  const realGap = (m.rate - (m.published?.inflation ?? m.inflation)) - 0.5;   // Realzins vs. neutral
  const trend = m.regime === 'recession' ? -1.2 : 1.3;
  const gdpEq = trend - realGap * 0.4 + m.sentiment * 0.6 + m.eqShift.gdp;
  m.gdp += 1.5 * (gdpEq - m.gdp) * dtYears + 0.9 * sq * gauss();
  const inflEq = INFL_TARGET + 0.2 - realGap * 0.3 + (m.gdp - TREND_GDP) * 0.3 + m.eqShift.inflation;
  m.inflation += 1.0 * (inflEq - m.inflation) * dtYears + 0.5 * sq * gauss();
  const uEq = 5.8 - (m.gdp - TREND_GDP) * 0.5 + m.eqShift.unemployment;
  m.unemployment += 0.8 * (uEq - m.unemployment) * dtYears + 0.2 * sq * gauss();
  m.unemployment = clamp(m.unemployment, 2, 15);
  m.gdp = clamp(m.gdp, -6, 8);
  m.inflation = clamp(m.inflation, -2, 12);
  // Politikeffekte klingen mit ~1 Spieljahr Halbwertszeit ab
  const pd = Math.exp(-Math.LN2 * dtYears);
  for (const k in m.eqShift) m.eqShift[k] *= pd;
  const decay = Math.exp((-Math.LN2 * dtYears) / sentimentHalfLifeYears);
  m.sentiment *= decay;
  for (const k in m.sectorMood) m.sectorMood[k] *= decay;
}

/**
 * Konjunkturdaten veröffentlichen: gemessene Werte (mit Messfehler) vs. Konsens der Volkswirte.
 * @returns {{inflation:number, gdp:number, unemployment:number, consensus:any, surprise:any}}
 */
export function releaseMacro(m) {
  const prev = m.published ?? m;
  const consensus = {};
  const surprise = {};
  const out = {};
  for (const k of ['inflation', 'gdp', 'unemployment']) {
    const measured = +(m[k] + gauss() * (k === 'gdp' ? 0.15 : 0.08)).toFixed(1);
    consensus[k] = +(prev[k] + (m[k] - prev[k]) * 0.6 + gauss() * 0.1).toFixed(1); // Prognosen liegen meist nah dran
    surprise[k] = +(measured - consensus[k]).toFixed(1);
    out[k] = measured;
  }
  m.published = { ...out, consensus, surprise, ts: Date.now() };
  m.history.push({ ts: Date.now(), rate: m.rate, ...out });
  if (m.history.length > 60) m.history.shift();
  return m.published;
}

/**
 * Zentralbankrat: 7 Mitglieder mit eigener Neigung (Falken/Tauben). Jedes Mitglied berechnet eine
 * Taylor-Regel mit Zinsglättung und eigenem Rauschen; entschieden wird mit dem Median.
 * @param {any} m Makrozustand @param {{useTrue?: boolean, noise?: number}} [opt]
 */
export const COUNCIL = [-0.5, -0.3, -0.15, 0, 0.15, 0.3, 0.5]; // + = Falke
export function councilVote(m, { useTrue = true, noise = 0.25 } = {}) {
  const d = useTrue ? m : (m.published ?? m);
  const votes = COUNCIL.map((bias) => {
    const neutral = 0.5 + d.inflation;
    const ideal = neutral + 0.5 * (d.inflation - INFL_TARGET) + 0.5 * (d.gdp - TREND_GDP) + bias * 0.5 + gauss() * noise;
    const step = 0.5 * (ideal - m.rate);                  // Zinsglättung (ρ = 0,5)
    return clamp(Math.round(step / 0.25) * 0.25, -0.5, 0.5);
  });
  votes.sort((a, b) => a - b);
  return { decision: votes[3], votes };
}

/** Markterwartung für die nächste Sitzung (Monte-Carlo mit öffentlichen Daten) */
export function cbExpectation(m, samples = 300) {
  const count = new Map();
  for (let i = 0; i < samples; i++) {
    const { decision } = councilVote(m, { useTrue: false, noise: 0.35 });
    count.set(decision, (count.get(decision) ?? 0) + 1);
  }
  const probs = Object.fromEntries([...count].sort((a, b) => a[0] - b[0]).map(([k, v]) => [k, v / samples]));
  const mean = [...count].reduce((a, [k, v]) => a + k * v, 0) / samples;
  return { probs, mean };
}

// Gesetzesvorlagen. effects: dauerhafte Gewinnwirkung je Sektor · macro: Verschiebung der Gleichgewichte
// axis: politische Richtung (für ausgewogene Auswahl) · Institutionen sind fiktiv.
export const BILLS = [
  { id: 'chips',   title: 'Halbleiter-Förderprogramm (20 Mrd.)',      axis: 'staat',   effects: { tech: 0.05, industry: 0.02 }, macro: { gdp: 0.1, inflation: 0.05 } },
  { id: 'evtax',   title: 'Kaufprämie für E-Autos',                    axis: 'oeko',    effects: { auto: 0.04, energy: 0.02, consumer: 0.01 }, macro: { gdp: 0.05 } },
  { id: 'banktax', title: 'Übergewinnsteuer für Banken',               axis: 'staat',   effects: { banks: -0.06 }, macro: {} },
  { id: 'defense', title: 'Verteidigungsetat auf 3 % des BIP',         axis: 'staat',   effects: { defense: 0.07, industry: 0.02 }, macro: { inflation: 0.05 } },
  { id: 'h2',      title: 'Wasserstoff-Strategie 2035',                axis: 'oeko',    effects: { energy: 0.06, industry: 0.02 }, macro: { gdp: 0.05 } },
  { id: 'drugprc', title: 'Preisdeckel für Arzneimittel',              axis: 'staat',   effects: { pharma: -0.06, consumer: 0.01 }, macro: { inflation: -0.05 } },
  { id: 'vat',     title: 'Mehrwertsteuer-Senkung auf 16 %',           axis: 'markt',   effects: { consumer: 0.05, auto: 0.01 }, macro: { inflation: -0.2, gdp: 0.15 } },
  { id: 'tariff',  title: 'Strafzölle auf Industrieimporte',           axis: 'staat',   effects: { industry: 0.03, auto: -0.04, consumer: -0.02 }, macro: { inflation: 0.15, gdp: -0.1 } },
  { id: 'debt',    title: 'Lockerung der Schuldenbremse',              axis: 'staat',   effects: { industry: 0.03, banks: 0.01, tech: 0.02 }, macro: { gdp: 0.2, inflation: 0.15 } },
  { id: 'aiact',   title: 'Strenge KI-Regulierung',                    axis: 'staat',   effects: { tech: -0.05 }, macro: { gdp: -0.03 } },
  { id: 'bureau',  title: 'Bürokratieabbau-Gesetz',                    axis: 'markt',   effects: { industry: 0.02, consumer: 0.02, tech: 0.01 }, macro: { gdp: 0.1 } },
  { id: 'co2',     title: 'Höherer CO₂-Preis ab nächstem Jahr',        axis: 'oeko',    effects: { energy: -0.03, auto: -0.03, industry: -0.03, tech: 0.01 }, macro: { inflation: 0.1 } },
  { id: 'minwage', title: 'Anhebung des Mindestlohns',                 axis: 'staat',   effects: { consumer: -0.02, auto: -0.01 }, macro: { inflation: 0.1, unemployment: 0.1 } },
  { id: 'corptax', title: 'Senkung der Unternehmenssteuer',            axis: 'markt',   effects: { tech: 0.03, industry: 0.03, banks: 0.03, consumer: 0.02, auto: 0.02 }, macro: { gdp: 0.1, inflation: 0.05 } },
  { id: 'bankreg', title: 'Lockerung der Eigenkapitalregeln für Banken', axis: 'markt', effects: { banks: 0.05 }, macro: { gdp: 0.05 } },
  { id: 'gridexp', title: 'Beschleunigter Netzausbau',                 axis: 'oeko',    effects: { energy: 0.03, industry: 0.03 }, macro: { gdp: 0.05 } },
  { id: 'pharmrd', title: 'Forschungszulage für Pharma',               axis: 'markt',   effects: { pharma: 0.05 }, macro: {} },
  { id: 'retire',  title: 'Rentenreform mit späterem Eintritt',        axis: 'markt',   effects: { consumer: -0.01, banks: 0.01 }, macro: { unemployment: -0.1, gdp: 0.05 } },
];
