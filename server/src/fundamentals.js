// Unternehmenszahlen: Quartalsberichte, Konsensschätzungen, Dividenden, Analysten.
import { SECTORS } from './world.js';

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r2 = (x) => Math.round(x * 100) / 100;

const FIRMS = ['Bergmann & Co.', 'Nordbank Research', 'Alpenkapital', 'Hanse Securities', 'Main Equity', 'Isar Invest', 'Elbe Analytics', 'Rhein Capital'];

export function payoutOf(s) { return s.payout ?? SECTORS[s.sector].payout; }

/** Fairer Wert laut Fundamentaldaten: Gewinn × Branchen-KGV, angepasst an Wachstum und Zinsniveau. */
export function fundamentalValue(s, macro) {
  const f = s.fund;
  const fwdEps = f.consensus * 4;
  const pe = SECTORS[s.sector].pe * (1 + (s.growth - 0.05) * 2) * (1 - (macro.rate - 2.5) * 0.04);
  return Math.max(0.5, fwdEps * pe);
}

/** Startwerte: vier Quartale Historie passend zum Startkurs. */
export function initFundamentals(s, idx, day, quarterDays) {
  const annualEps = s.price / (SECTORS[s.sector].pe * (1 + (s.growth - 0.05) * 2));
  const q = annualEps / 4;
  const quarters = [];
  for (let i = 4; i >= 1; i--) {
    const eps = q / (1 + s.growth) ** (i / 4) * (1 + gauss() * 0.03);
    const est = eps * (1 - gauss() * 0.03);
    quarters.push({ label: `Q-${i}`, eps: r2(eps), est: r2(est), surprise: eps / est - 1, revenue: Math.round((eps * s.shares) / 0.12 / 1e6), day: 0 });
  }
  return {
    quarters,
    consensus: r2(q * (1 + s.growth / 4)),
    nextEarningsDay: day + 1 + (idx % quarterDays),
    exDivDay: null,
    pendingDividend: 0,
    lastDividend: r2(q * payoutOf(s)),
    analysts: null,
    warningIssued: false,
  };
}

export function epsTTM(f) { return f.quarters.slice(-4).reduce((a, q) => a + q.eps, 0); }

/** Analystenurteile werden täglich neu gebildet (8 Häuser mit eigener Tendenz). */
export function updateAnalysts(s, macro) {
  const value = fundamentalValue(s, macro);
  const upside = value / s.last - 1;
  const ratings = FIRMS.map((firm, i) => {
    const bias = ((i * 37) % 11 - 5) / 100;          // feste Hausmeinung je Bank
    const view = upside + bias + gauss() * 0.04;
    const rating = view > 0.08 ? 'Kaufen' : view < -0.08 ? 'Verkaufen' : 'Halten';
    return { firm, rating, target: r2(s.last * (1 + view)) };
  });
  const count = (r) => ratings.filter((x) => x.rating === r).length;
  s.fund.analysts = {
    buy: count('Kaufen'), hold: count('Halten'), sell: count('Verkaufen'),
    target: r2(ratings.reduce((a, x) => a + x.target, 0) / ratings.length),
    fairValue: r2(value), ratings,
  };
}

/**
 * Wird zu Beginn jedes Handelstags aufgerufen. Liefert Ereignisse, die die Engine verarbeitet:
 * { kind: 'earnings'|'warning'|'exdiv', ... }
 */
export function dailyFundamentals(s, day, macro, quarterDays) {
  const f = s.fund;
  const out = [];
  const sec = SECTORS[s.sector];

  // Ex-Dividende am Tag nach den Zahlen
  if (f.exDivDay === day && f.pendingDividend > 0) {
    out.push({ kind: 'exdiv', amount: f.pendingDividend });
    f.lastDividend = f.pendingDividend;
    f.pendingDividend = 0;
    f.exDivDay = null;
  }

  // Gewinnwarnung: kleine Chance in der Woche vor den Zahlen, wenn die Lage schlecht ist
  const daysLeft = f.nextEarningsDay - day;
  if (!f.warningIssued && daysLeft > 0 && daysLeft <= 3) {
    const stress = -(macro.sectorMood[s.sector] ?? 0) - (macro.gdp - 1) * sec.gdpSens * 0.3;
    if (Math.random() < 0.04 + Math.max(0, stress) * 0.15) {
      const cut = clamp(0.08 + Math.random() * 0.12, 0.05, 0.25);
      f.consensus = r2(f.consensus * (1 - cut));
      f.warningIssued = true;
      out.push({ kind: 'warning', cut });
    }
  }

  // Quartalszahlen
  if (day >= f.nextEarningsDay) {
    const drift = (macro.sectorMood[s.sector] ?? 0) * 0.06 + (macro.gdp - 1) * sec.gdpSens * 0.03 - (macro.rate - 2.5) * 0.005;
    const surprise = clamp(gauss() * 0.07 + drift + 0.005, -0.45, 0.45); // leichte „Beat“-Tendenz wie real
    const est = f.consensus;
    const eps = r2(est * (1 + surprise));
    const n = f.quarters.length;
    const revenue = Math.round(((eps * s.shares) / 0.12 / 1e6) * (1 + gauss() * 0.02));
    const q = { label: `Q${((n) % 4) + 1}/${Math.floor(n / 4) + 1}`, eps, est, surprise, revenue, day };
    f.quarters.push(q);
    if (f.quarters.length > 12) f.quarters.shift();
    // Ausblick: neuer Konsens, getrieben von Trend + Überraschung (Analysten passen Schätzungen an)
    const guidance = clamp(gauss() * 0.03 + surprise * 0.3, -0.1, 0.1);
    f.consensus = r2(Math.max(0.01, eps * (1 + s.growth / 4 + guidance)));
    f.nextEarningsDay = day + quarterDays;
    f.warningIssued = false;
    const div = r2(Math.max(0, eps) * payoutOf(s));
    if (div > 0) { f.pendingDividend = div; f.exDivDay = day + 1; }
    out.push({ kind: 'earnings', quarter: q, guidance, dividend: div });
  }
  return out;
}
