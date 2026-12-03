// Spielwelt: fiktive Unternehmen, Makroökonomie, Zentralbank, Parlament.
// Alle Firmen sind frei erfunden – Kurse entstehen ausschließlich im Orderbuch.

export const SECTORS = {
  tech:     { name: 'Technologie', rateSens: -1.6, gdpSens: 1.4 },
  energy:   { name: 'Energie',     rateSens: -0.4, gdpSens: 0.8 },
  auto:     { name: 'Automobil',   rateSens: -1.0, gdpSens: 1.5 },
  banks:    { name: 'Banken',      rateSens:  0.9, gdpSens: 1.1 },
  pharma:   { name: 'Pharma',      rateSens: -0.5, gdpSens: 0.3 },
  consumer: { name: 'Konsum',      rateSens: -0.7, gdpSens: 0.9 },
  industry: { name: 'Industrie',   rateSens: -0.8, gdpSens: 1.3 },
  defense:  { name: 'Verteidigung',rateSens: -0.3, gdpSens: 0.2 },
};

export const COMPANIES = [
  { symbol: 'NVLT', name: 'Novalith Systems AG',   sector: 'tech',     price: 142.5, shares: 4.2e8, vol: 0.38 },
  { symbol: 'QBIT', name: 'Quantbit Software SE',  sector: 'tech',     price: 61.2,  shares: 3.1e8, vol: 0.45 },
  { symbol: 'HLIO', name: 'Helion Energie AG',     sector: 'energy',   price: 38.9,  shares: 9.0e8, vol: 0.30 },
  { symbol: 'VOLT', name: 'Voltwerk Motoren AG',   sector: 'auto',     price: 87.3,  shares: 5.5e8, vol: 0.33 },
  { symbol: 'RHBK', name: 'Rheinbank Holding',     sector: 'banks',    price: 24.6,  shares: 1.8e9, vol: 0.28 },
  { symbol: 'MEDX', name: 'Medexa Pharma SE',      sector: 'pharma',   price: 112.0, shares: 2.4e8, vol: 0.25 },
  { symbol: 'KRMA', name: 'Kaufrausch Retail AG',  sector: 'consumer', price: 19.4,  shares: 7.0e8, vol: 0.29 },
  { symbol: 'STHL', name: 'Stahlhafen Industrie',  sector: 'industry', price: 45.1,  shares: 6.3e8, vol: 0.27 },
  { symbol: 'AEGS', name: 'Aegis Defence Group',   sector: 'defense',  price: 203.8, shares: 1.2e8, vol: 0.31 },
  { symbol: 'GRNH', name: 'Grünhain Wasserstoff',  sector: 'energy',   price: 9.85,  shares: 4.0e8, vol: 0.55 },
];

export function createMacro() {
  return {
    rate: 2.5,          // Leitzins %
    inflation: 2.8,     // % p.a.
    gdp: 0.9,           // reales Wachstum % p.a.
    unemployment: 5.9,  // %
    sentiment: 0,       // -1 … +1 Marktstimmung
    sectorMood: Object.fromEntries(Object.keys(SECTORS).map((k) => [k, 0])),
  };
}

// Gesetzesvorlagen, über die Spieler im Parlament abstimmen.
export const BILLS = [
  { id: 'chips',   title: 'Halbleiter-Förderprogramm (20 Mrd.)',    effects: { tech: 0.05, industry: 0.02 }, macro: { gdp: 0.1, inflation: 0.05 } },
  { id: 'evtax',   title: 'Kaufprämie für E-Autos',                  effects: { auto: 0.04, energy: 0.02, consumer: 0.01 }, macro: { gdp: 0.05 } },
  { id: 'banktax', title: 'Übergewinnsteuer für Banken',             effects: { banks: -0.06 }, macro: {} },
  { id: 'defense', title: 'Verteidigungsetat auf 3 % des BIP',       effects: { defense: 0.07, industry: 0.02 }, macro: { inflation: 0.05 } },
  { id: 'h2',      title: 'Wasserstoff-Strategie 2035',              effects: { energy: 0.06, industry: 0.02 }, macro: { gdp: 0.05 } },
  { id: 'drugprc', title: 'Preisdeckel für Arzneimittel',            effects: { pharma: -0.06, consumer: 0.01 }, macro: { inflation: -0.05 } },
  { id: 'vat',     title: 'Mehrwertsteuer-Senkung auf 16 %',         effects: { consumer: 0.05, auto: 0.01 }, macro: { inflation: -0.2, gdp: 0.15 } },
  { id: 'tariff',  title: 'Strafzölle auf Industrieimporte',         effects: { industry: 0.03, auto: -0.04, consumer: -0.02 }, macro: { inflation: 0.15, gdp: -0.1 } },
  { id: 'debt',    title: 'Lockerung der Schuldenbremse',            effects: { industry: 0.03, banks: 0.01, tech: 0.02 }, macro: { gdp: 0.2, inflation: 0.15 } },
  { id: 'aiact',   title: 'Strenge KI-Regulierung',                  effects: { tech: -0.05 }, macro: { gdp: -0.03 } },
];

/** Taylor-Regel light: Zentralbank reagiert auf Inflation und Wachstum. */
export function centralBankDecision(m) {
  const target = 2.0;      // Inflationsziel
  const realNeutral = 0.5; // neutraler Realzins
  const trendGdp = 1.0;
  const ideal = realNeutral + m.inflation + 0.5 * (m.inflation - target) + 0.5 * (m.gdp - trendGdp);
  const diff = ideal - m.rate;
  if (Math.abs(diff) < 0.2) return 0;
  return Math.sign(diff) * (Math.abs(diff) > 0.6 ? 0.5 : 0.25);
}

/** Langsame Drift der Makrodaten (mean reversion + Rauschen). */
export function stepMacro(m, dtYears) {
  const n = () => (Math.random() - 0.5) * 2;
  m.inflation += (2.2 - m.inflation) * 0.3 * dtYears - (m.rate - 2.5) * 0.05 * dtYears + n() * 0.02;
  m.gdp += (1.0 - m.gdp) * 0.4 * dtYears - (m.rate - 2.5) * 0.08 * dtYears + n() * 0.02;
  m.unemployment += -(m.gdp - 1.0) * 0.1 * dtYears + n() * 0.005;
  m.unemployment = Math.max(2, Math.min(15, m.unemployment));
  m.sentiment *= 1 - 0.5 * dtYears * 12; // Stimmung klingt ab
  for (const k in m.sectorMood) m.sectorMood[k] *= 1 - 0.5 * dtYears * 12;
}
