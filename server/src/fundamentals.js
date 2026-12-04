// Unternehmenszahlen & Bewertung: Quartalsberichte, Konsens, Dividenden, Analysten, Politikeffekte.
// Bewertung: Fundamentalwert = erwarteter Jahresgewinn × KGV (Wachstum, Zinsniveau über „Duration“)
//            × dauerhafte Politikeffekte × eingepreiste Erwartungen + aufgelaufene Dividende.
import { SECTORS, NEUTRAL_RATE, TREND_GDP, INFL_TARGET } from './world.js';
import { gauss, clamp, r2, rnd } from './util.js';

const FIRMS = ['Bergmann & Co.', 'Nordbank Research', 'Alpenkapital', 'Hanse Securities', 'Main Equity', 'Isar Invest', 'Elbe Analytics', 'Rhein Capital'];
const G_STAR = 0.03;    // langfristiges nominales Gewinnwachstum, auf das alle Firmen zulaufen
const ERP = 0.06;       // Aktienrisikoprämie
// Konjunkturabhängiger Teil der Gewinne (Margen im Auf- und Abschwung) kehrt zum Normalniveau zurück: Anteil je Quartal.
// Ohne diese Rückkehr summierten sich Rezessions- und Kostendellen über viele Spieljahre dauerhaft auf (siehe docs/BALANCING.md).
const CYC_REVERT = 0.15;
// Gewinnwarnung: nur wenn das (schon feststehende) Quartal deutlich unter der Erwartung liegt; Chance je Tag der letzten drei Tage
const WARN_BELOW = -0.04, WARN_P = 0.5;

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
  // Öl, Gas und Dollar wirken auf die Gewinne (Kosten bzw. Exporterlöse), der Länderrisikoaufschlag auf Banken (Anleihebestände, Refinanzierung)
  const ext = Math.exp((sec.oil ?? 0) * (ctx.oil ?? 0) + (s.gasSens ?? sec.gas ?? 0) * (ctx.gas ?? 0) + (sec.fx ?? 0) * (ctx.usd ?? 0) + (sec.sov ?? 0) * Math.max(0, ctx.risk ?? 0));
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
    cyc: 0,                                          // konjunkturbedingte Abweichung des Gewinns vom Normalniveau (log)
    pre: null,                                       // kurz vor den Zahlen feststehendes Quartalsergebnis (für Gewinnwarnungen)
    policy: [],                                      // [{log, startDay, days, bill}] dauerhafte Politikeffekte
    analysts: null, warningIssued: false,
  };
}

/** Ergebnis des laufenden Quartals relativ zur Erwartung: Zufall + Konjunkturteil (drift) */
function drawQuarter(s, macro) {
  const sec = SECTORS[s.sector];
  const infl = macro.inflation - INFL_TARGET;
  const drift = sec.gdpSens * (macro.gdp - TREND_GDP) * 0.02 + (sec.pricing - sec.cost) * infl * 0.01
    + (macro.sectorMood[s.sector] ?? 0) * 0.04 + (macro.regime === 'recession' ? -0.06 : 0);
  return { surprise: clamp(gauss() * 0.04 + drift + 0.005, -0.4, 0.4), drift, cutF: 1 };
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

  // Das Quartal steht kurz vor den Zahlen im Unternehmen fest (Konjunktur, Inflation, Stimmung treiben die Abweichung).
  // Eine Gewinnwarnung nimmt einen Teil dieser Abweichung vorweg – sie ist Information über das Quartal, kein zusätzlicher Verlust.
  // (Früher kam die Warnung obendrauf: der Konsens sank, die Zahlen streuten danach wie immer um den gesenkten Konsens –
  //  über viele Spieljahre kostete das den Index rund 8 % je Spieljahr.)
  const daysLeft = f.nextEarningsDay - day;
  if (!f.pre && daysLeft <= 3) f.pre = drawQuarter(s, macro);
  if (f.pre && !f.warningIssued && daysLeft > 0 && f.pre.surprise <= WARN_BELOW && Math.random() < WARN_P) {
    const cut = clamp(-f.pre.surprise * rnd(0.7, 1), 0.04, 0.3);
    f.consensus = r2(f.consensus * (1 - cut));
    f.pre.cutF = (f.pre.cutF ?? 1) * (1 - cut);
    f.warningIssued = true;
    out.push({ kind: 'warning', cut });
  }

  // Quartalszahlen
  if (day >= f.nextEarningsDay) {
    const pre = f.pre ?? drawQuarter(s, macro);
    f.pre = null;
    const infl = macro.inflation - INFL_TARGET;
    // Erwartung vor einer etwaigen Warnung: daran bemisst sich das Ergebnis; gemeldet wird die Überraschung ggü. dem aktuellen Konsens
    const est = f.consensus;
    const eps = r2((est / (pre.cutF ?? 1)) * (1 + pre.surprise));
    const surprise = est > 0 ? eps / est - 1 : 0;
    const n = f.quarters.length;
    const revenue = Math.round(((eps * s.shares) / 0.12 / 1e6) * (1 + gauss() * 0.02));
    const q = { label: `Q${(n % 4) + 1}/${Math.floor(n / 4) + 1}`, eps, est, surprise, revenue, day };
    f.quarters.push(q);
    if (f.quarters.length > 12) f.quarters.shift();
    f.g = f.g - 0.1 * (f.g - G_STAR);                                  // Wachstum läuft langfristig zurück
    const outlook = sec.gdpSens * (macro.gdp - TREND_GDP) * 0.005 + (sec.pricing - sec.cost) * infl * 0.003;
    const noise = gauss() * 0.025;
    const guidance = clamp(noise + pre.surprise * 0.3, -0.1, 0.1);
    // Konjunkturteil (log) fortschreiben: Abstand zum Pfad ohne Konjunktureinfluss (Überraschung, Nachhall in der Prognose,
    // Ausblick). Analysten erwarten, dass sich davon CYC_REVERT je Quartal zurückbildet.
    const base = (est / (pre.cutF ?? 1)) * (1 + pre.surprise - pre.drift) * (1 + f.g / 4 + clamp(noise + (pre.surprise - pre.drift) * 0.3, -0.1, 0.1));
    const full = eps * (1 + f.g / 4 + guidance + outlook);
    const cyc = (f.cyc ?? 0) + (base > 0 && full > 0 ? Math.log(full / base) : 0);
    f.cyc = cyc * (1 - CYC_REVERT);
    f.consensus = r2(Math.max(0.01, full * Math.exp(-CYC_REVERT * cyc)));
    f.nextEarningsDay = day + quarterDays;
    f.warningIssued = false;
    const div = r2(Math.max(0, eps) * payoutOf(s));
    if (div > 0) { f.pendingDividend = div; f.exDivDay = day + 1; }
    out.push({ kind: 'earnings', quarter: q, guidance, dividend: div });
  }
  return out;
}
