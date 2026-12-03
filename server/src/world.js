// Spielwelt: fiktive Unternehmen, Makroökonomie, Zentralbank, Parlament.
// Alle Firmen sind frei erfunden – Kurse entstehen ausschließlich im Orderbuch.

export const SECTORS = {
  // rateSens/gdpSens: Zins- bzw. Konjunkturempfindlichkeit · pe: typisches KGV · payout: Ausschüttungsquote
  tech:     { name: 'Technologie', rateSens: -1.6, gdpSens: 1.4, pe: 28, payout: 0.15 },
  energy:   { name: 'Energie',     rateSens: -0.4, gdpSens: 0.8, pe: 12, payout: 0.60 },
  auto:     { name: 'Automobil',   rateSens: -1.0, gdpSens: 1.5, pe: 8,  payout: 0.40 },
  banks:    { name: 'Banken',      rateSens:  0.9, gdpSens: 1.1, pe: 10, payout: 0.50 },
  pharma:   { name: 'Pharma',      rateSens: -0.5, gdpSens: 0.3, pe: 18, payout: 0.45 },
  consumer: { name: 'Konsum',      rateSens: -0.7, gdpSens: 0.9, pe: 16, payout: 0.50 },
  industry: { name: 'Industrie',   rateSens: -0.8, gdpSens: 1.3, pe: 14, payout: 0.45 },
  defense:  { name: 'Verteidigung',rateSens: -0.3, gdpSens: 0.2, pe: 22, payout: 0.35 },
};

export const COMPANIES = [
  // growth: erwartetes Gewinnwachstum p. a. · payout (optional): überschreibt die Sektor-Ausschüttungsquote
  // suppliers: Lieferanten (für Lieferketten-Effekte in Phase 3)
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

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

/**
 * Makrodynamik (dt in Jahren). Mean-Reversion zu Gleichgewichten, die von Zins, Wachstum
 * und Stimmung abhängen; Rauschen ist mit √dt skaliert, damit das Tempo unabhängig vom Tick ist.
 */
export function stepMacro(m, dtYears) {
  const sq = Math.sqrt(dtYears);
  const rateGap = m.rate - 2.5;
  // BIP: höhere Zinsen bremsen, gute Stimmung beflügelt
  const gdpEq = 1.0 - rateGap * 0.4 + m.sentiment * 0.6;
  m.gdp += 1.2 * (gdpEq - m.gdp) * dtYears + 1.0 * sq * gauss();
  // Inflation: Zinsen dämpfen, Überhitzung treibt
  const inflEq = 2.2 - rateGap * 0.5 + (m.gdp - 1) * 0.3;
  m.inflation += 1.0 * (inflEq - m.inflation) * dtYears + 0.6 * sq * gauss();
  // Arbeitslosigkeit nach Okun: Wachstum über Trend senkt sie
  const uEq = 5.8 - (m.gdp - 1) * 0.5;
  m.unemployment += 0.8 * (uEq - m.unemployment) * dtYears + 0.2 * sq * gauss();
  m.unemployment = Math.max(2, Math.min(15, m.unemployment));
  m.gdp = Math.max(-6, Math.min(8, m.gdp));
  m.inflation = Math.max(-2, Math.min(12, m.inflation));
  // Stimmung klingt mit ~2 Handelstagen Halbwertszeit ab
  const decay = Math.exp((-Math.LN2 * dtYears * 252) / 2);
  m.sentiment *= decay;
  for (const k in m.sectorMood) m.sectorMood[k] *= decay;
}
