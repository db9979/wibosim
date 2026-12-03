// Unternehmenszahlen & Bewertung: Quartalsberichte, Konsens, Dividenden, Analysten, Politikeffekte.
// Bewertung: Fundamentalwert = erwarteter Jahresgewinn × KGV (Wachstum, Zinsniveau über „Duration“)
//            × dauerhafte Politikeffekte × eingepreiste Erwartungen + aufgelaufene Dividende.
import { SECTORS, NEUTRAL_RATE, TREND_GDP, INFL_TARGET } from './world.js';
import { gauss, clamp, r2 } from './util.js';

const FIRMS = ['Bergmann & Co.', 'Nordbank Research', 'Alpenkapital', 'Hanse Securities', 'Main Equity', 'Isar Invest', 'Elbe Analytics', 'Rhein Capital'];
const G_STAR = 0.03;    // langfristiges nominales Gewinnwachstum, auf das alle Firmen zulaufen
const ERP = 0.06;       // Aktienrisikoprämie

export function payoutOf(s) { return s.payout ?? SECTORS[s.sector].payout; }

/** KGV aus Sektor-Basis, Wachstum und Zinsniveau (Wachstumswerte reagieren stärker auf Zinsen) */
export function valuationPe(s, rateEff) {
  const g = s.fund?.g ?? s.growth;
  const growthPrem = clamp(1 + (g - 0.05) * 2, 0.6, 1.8);
  const gl = clamp(0.3 * g + 0.021, 0, 0.045);
  const r0 = NEUTRAL_RATE / 100, r = Math.max(0, rateEff) / 100;
  const duration = ((r0 + ERP - gl) / (r + ERP - gl)) ** 0.35;   // ≈ 1,5–2 % Wertänderung je 25 Bp.
  return SECTORS[s.sector].pe * growthPrem * duration;
}

/** Aufgelaufene, noch nicht ausgeschüttete Dividende (fällt am Ex-Tag aus dem Wert heraus) */
export function accruedDividend(s, day, quarterDays) {
  const f = s.fund;
  const next = Math.max(0, f.consensus) * payoutOf(s);
  return next * clamp((day - (f.divAccStart ?? day)) / quarterDays, 0, 1);
}

/**
 * Fundamentalwert. ctx: { rateEff, expect: {sector: Faktor}, day, quarterDays }
 * Wird NICHT an Spieler ausgeliefert – sichtbar sind nur Analystenziele (gestreut).
 */
export function fundamentalValue(s, ctx) {
  const f = s.fund;
  const sec = SECTORS[s.sector];
  // Zinsmarge hängt am Leitzins (inkl. erwarteter Änderung), nicht am Risikoaufschlag der Staatsanleihen:
  // der Aufschlag erhöht nur den Diskontsatz (valuationPe) und belastet Halter von Staatsanleihen (sov)
  const fwdEps = f.consensus * 4 * (1 + sec.rateEps * ((ctx.baseRate ?? ctx.rateEff) - NEUTRAL_RATE));
  const policy = Math.exp((f.policy ?? []).reduce((a, p) => a + p.log, 0));
  const expect = ctx.expect?.[s.sector] ?? 1;
  // Öl und Dollar wirken auf die Gewinne (Kosten bzw. Exporterlöse), der Länderrisikoaufschlag auf Banken (Anleihebestände, Refinanzierung)
  const ext = Math.exp((sec.oil ?? 0) * (ctx.oil ?? 0) + (sec.fx ?? 0) * (ctx.usd ?? 0) + (sec.sov ?? 0) * Math.max(0, ctx.risk ?? 0));
  return Math.max(0.5, fwdEps * valuationPe(s, ctx.rateEff) * policy * expect * ext) + accruedDividend(s, ctx.day, ctx.quarterDays);
}

/** Startwerte: vier Quartale Historie passend zum Startkurs. */
export function initFundamentals(s, idx, day) {
  const annualEps = s.price / (SECTORS[s.sector].pe * clamp(1 + (s.growth - 0.05) * 2, 0.6, 1.8));
  const q = annualEps / 4;
  const quarters = [];
  for (let i = 4; i >= 1; i--) {
    const eps = (q / (1 + s.growth) ** (i / 4)) * (1 + gauss() * 0.03);
    const est = eps * (1 - gauss() * 0.03);
    quarters.push({ label: `Q-${i}`, eps: r2(eps), est: r2(est), surprise: eps / est - 1, revenue: Math.round((eps * s.shares) / 0.12 / 1e6), day: 0 });
  }
  return {
    quarters, g: s.growth,
    consensus: r2(q * (1 + s.growth / 4)),
    nextEarningsDay: day + 2 + (idx % 5),          // Berichtssaison: Firmen gestaffelt über eine Woche
    exDivDay: null, pendingDividend: 0, lastDividend: r2(q * payoutOf(s)), divAccStart: day,
    policy: [],                                      // [{log, startDay, days, bill}] dauerhafte Politikeffekte
    analysts: null, warningIssued: false,
  };
}

export function epsTTM(f) { return f.quarters.slice(-4).reduce((a, q) => a + q.eps, 0); }

/** Analystenurteile (8 Häuser mit eigener Hausmeinung und Streuung). Es wird nur die Spanne veröffentlicht. */
export function updateAnalysts(s, fv) {
  const ratings = FIRMS.map((firm, i) => {
    const bias = (((i * 37) % 11) - 5) / 100;
    const target = r2(fv * (1 + (s.fund.g ?? 0.05) * 0.5) * (1 + bias + gauss() * 0.07));
    const view = target / s.last - 1;
    const rating = view > 0.1 ? 'Kaufen' : view < -0.05 ? 'Verkaufen' : 'Halten';
    return { firm, rating, target };
  });
  const t = ratings.map((r) => r.target).sort((a, b) => a - b);
  const count = (r) => ratings.filter((x) => x.rating === r).length;
  s.fund.analysts = {
    buy: count('Kaufen'), hold: count('Halten'), sell: count('Verkaufen'),
    target: r2((t[3] + t[4]) / 2), low: t[0], high: t[t.length - 1], ratings,
  };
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
export function dailyFundamentals(s, day, macro, quarterDays) {
  const f = s.fund;
  const out = [];
  const sec = SECTORS[s.sector];

  // Politikeffekte wandern schrittweise in den Konsens (Wert bleibt dabei unverändert)
  for (const p of f.policy) {
    if (day < p.startDay) continue;
    const part = p.log / Math.max(1, p.days - (day - p.startDay));
    f.consensus = r2(f.consensus * Math.exp(part));
    p.log -= part;
  }
  f.policy = f.policy.filter((p) => Math.abs(p.log) > 1e-4);

  // Ex-Dividende am Tag nach den Zahlen
  if (f.exDivDay === day && f.pendingDividend > 0) {
    out.push({ kind: 'exdiv', amount: f.pendingDividend });
    f.lastDividend = f.pendingDividend;
    f.pendingDividend = 0;
    f.exDivDay = null;
    f.divAccStart = day;
  }

  // Gewinnwarnung: kleine Chance kurz vor den Zahlen, wenn die Lage schlecht ist
  const daysLeft = f.nextEarningsDay - day;
  if (!f.warningIssued && daysLeft > 0 && daysLeft <= 3) {
    const stress = -(macro.sectorMood[s.sector] ?? 0) - (macro.gdp - TREND_GDP) * sec.gdpSens * 0.3 + (macro.regime === 'recession' ? 0.3 : 0);
    if (Math.random() < 0.03 + Math.max(0, stress) * 0.12) {
      const cut = clamp(0.06 + Math.random() * 0.12, 0.05, 0.25);
      f.consensus = r2(f.consensus * (1 - cut));
      f.warningIssued = true;
      out.push({ kind: 'warning', cut });
    }
  }

  // Quartalszahlen: Konjunktur, Inflation (Preissetzungsmacht vs. Kosten) und Stimmung treiben die Überraschung
  if (day >= f.nextEarningsDay) {
    const infl = macro.inflation - INFL_TARGET;
    const drift = sec.gdpSens * (macro.gdp - TREND_GDP) * 0.02 + (sec.pricing - sec.cost) * infl * 0.01
      + (macro.sectorMood[s.sector] ?? 0) * 0.04 + (macro.regime === 'recession' ? -0.02 : 0);
    const surprise = clamp(gauss() * 0.04 + drift + 0.005, -0.4, 0.4);
    const est = f.consensus;
    const eps = r2(est * (1 + surprise));
    const n = f.quarters.length;
    const revenue = Math.round(((eps * s.shares) / 0.12 / 1e6) * (1 + gauss() * 0.02));
    const q = { label: `Q${(n % 4) + 1}/${Math.floor(n / 4) + 1}`, eps, est, surprise, revenue, day };
    f.quarters.push(q);
    if (f.quarters.length > 12) f.quarters.shift();
    f.g = f.g - 0.1 * (f.g - G_STAR);                                  // Wachstum läuft langfristig zurück
    const outlook = sec.gdpSens * (macro.gdp - TREND_GDP) * 0.005 + (sec.pricing - sec.cost) * infl * 0.003;
    const guidance = clamp(gauss() * 0.025 + surprise * 0.3, -0.1, 0.1);
    f.consensus = r2(Math.max(0.01, eps * (1 + f.g / 4 + guidance + outlook)));
    f.nextEarningsDay = day + quarterDays;
    f.warningIssued = false;
    const div = r2(Math.max(0, eps) * payoutOf(s));
    if (div > 0) { f.pendingDividend = div; f.exDivDay = day + 1; }
    out.push({ kind: 'earnings', quarter: q, guidance, dividend: div });
  }
  return out;
}
