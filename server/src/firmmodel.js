// Spielerfirmen – reine Rechenregeln (ohne Spielzustand): Geschäftsmodell-Hebel, Vorstandsentscheidungen, Prognose und
// Glaubwürdigkeit. Genutzt von firm.js (Spiel), firm.test.js und scripts/firmsim.mjs (Simulation über viele Spieljahre).
//
// Grundsatz: Keine Entscheidung wirkt direkt auf den Kurs. Jede Entscheidung verändert nur Unternehmenszahlen:
//   – Niveau des erwarteten Gewinns (Marge: Kosten für Forschung, Wachstum, Sparprogramm) → f.consensus,
//   – Wachstumsrate (f.g, wirkt über das KGV und über die künftigen Gewinne),
//   – Empfindlichkeit gegenüber Konjunktur, Inflation, Energie und Rezession (s.sens, s.gasSens),
//   – Bilanz (Verschuldungsziel, Rückkauf, Kapitalerhöhung über credit.js) und Ausschüttung (s.payout).
// Der Markt bewertet die öffentliche Entscheidung sofort (fundamentals.js): Wer etwas beschließt, kann daran nicht
// vorab verdienen. Erst später zeigt sich mit Zufall, ob Investitionen aufgehen (Forschungserfolg pf.rd, Expansion).
// Die Prognose des Vorstands verschiebt nur den Konsens der Analysten (f.gbias), nie das echte Ergebnis. Verfehlte
// optimistische Prognosen kosten Glaubwürdigkeit (f.credLog, dauerhafter Bewertungsabschlag, klingt langsam ab).
import { SECTORS } from './world.js';
import { ADJACENT } from './corporate.js';
import { clamp, gauss } from './util.js';

/** Langfristiges Gewinnwachstum, auf das alle Firmen zulaufen (wie fundamentals.js) */
export const G_STAR = 0.03;

/** Preisstrategie: Masse (konjunkturabhängiger, mehr Wachstum) oder Premium (Preissetzungsmacht, stabiler) */
export const PRICE = {
  masse: { label: 'Masse', short: 'Viel Absatz zu günstigen Preisen', boost: 0.01, gdpK: 1.3, pcAdd: -0.3, energyK: 1.3, recK: 1.15, volK: 1.05 },
  premium: { label: 'Premium', short: 'Hohe Preise, treue Kundschaft', boost: -0.005, gdpK: 0.75, pcAdd: 0.3, energyK: 0.8, recK: 0.85, volK: 0.95 },
};
/** Investitionen und Forschung: kosten heute Marge (cost: Anteil am Gewinn), bringen später Wachstum (boost, mit Zufall) */
export const INVEST = {
  gewinn: { label: 'Gewinn mitnehmen', short: 'Kaum investieren, Marge schonen', cost: 0, boost: 0, sd: 0 },
  normal: { label: 'Normal investieren', short: 'Laufende Forschung und Investitionen', cost: 0.03, boost: 0.012, sd: 0.012 },
  offensiv: { label: 'Offensiv investieren', short: 'Viel Forschung: teuer, unsicher, mehr Wachstum', cost: 0.08, boost: 0.03, sd: 0.025 },
};
/** Ausrichtung */
export const FOCUS = {
  ausgewogen: { label: 'Ausgewogen', short: 'Keine besondere Ausrichtung', cost: 0, boost: 0, volK: 1 },
  wachstum: { label: 'Wachstum', short: 'Marktanteile vor Marge', cost: 0.03, boost: 0.015, volK: 1.1 },
  effizienz: { label: 'Effizienz (Sparprogramm)', short: 'Kosten senken, weniger Wachstum', cost: -0.03, boost: -0.012, volK: 0.95 },
};
/** Verschuldungsziel (Nettoschulden je EBITDA, wie credit.js): mehr Kredit finanziert Wachstum, kostet Bonität */
export const DEBT = {
  netcash: { label: 'Schuldenfrei', short: 'Mehr Kasse als Schulden', levT: -0.5, boost: 0 },
  niedrig: { label: 'Wenig Kredit', short: 'Nettoschulden bis knapp ein EBITDA', levT: 0.8, boost: 0.004 },
  mittel: { label: 'Mittlerer Kredit', short: 'Nettoschulden etwa zwei EBITDA', levT: 2, boost: 0.009 },
  hoch: { label: 'Viel Kredit', short: 'Nettoschulden dreieinhalb EBITDA – riskant', levT: 3.5, boost: 0.016 },
};
export const DEBT_ORDER = ['netcash', 'niedrig', 'mittel', 'hoch'];
/** Dividendenquote (Anteil am Gewinn) */
export const PAYOUTS = [0, 0.25, 0.5, 0.75];
/** Prognose des Vorstands: Abstand des Analystenkonsens von der wahren Erwartung */
export const GUIDE = {
  vorsichtig: { label: 'Vorsichtig', short: 'Lieber übertreffen – Analysten merken es mit der Zeit', bias: -0.04 },
  realistisch: { label: 'Realistisch', short: 'Was wir wirklich erwarten', bias: 0 },
  optimistisch: { label: 'Optimistisch', short: 'Mehr versprechen – verfehlt kostet Glaubwürdigkeit', bias: 0.05 },
};
/** Kapitalmaßnahme je Vorstandssitzung (nur nach dem Börsengang) */
export const CAPITAL = {
  keine: { label: 'Keine' },
  rueckkauf: { label: 'Aktienrückkauf', short: 'Eigene Aktien kaufen (gedeckelt, kostet Firmenkasse)' },
  kapitalerhoehung: { label: 'Kapitalerhöhung', short: 'Neue Aktien mit Abschlag (verwässert, stärkt die Bilanz)' },
};

/** Übergangskosten eines Strategiewechsels (Anteil am Gewinn eines Quartals) und der Expansion */
export const SWITCH_COST = 0.03;
export const EXPAND_COST = 0.06;
export const EXPAND_BOOST = 0.01;
/** Sparprogramm: Risiko eines Streiks (zusätzliche einmalige Kosten) */
export const STRIKE_P = 0.15, STRIKE_COST = 0.04;
/** Rückkauf: höchstens so viel des Grundkapitals je Quartal; Kapitalerhöhung: Umfang und Abschlag */
export const BUYBACK_MAX = 0.03, CI_K = 0.1, CI_DISC = 0.08;

/** Standard-Hebel einer neuen Firma */
export function defaultLevers() {
  return { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig', payout: 0, guidance: 'realistisch' };
}

/** Hebel prüfen und auf erlaubte Werte setzen (fehlende: bisherige bzw. Standard) */
export function cleanLevers(raw, prev = defaultLevers()) {
  const o = { ...prev };
  const pick = (k, table) => { if (raw?.[k] !== undefined) { if (!Object.hasOwn(table, raw[k])) throw new Error('Ungültige Auswahl'); o[k] = raw[k]; } };
  pick('price', PRICE); pick('invest', INVEST); pick('focus', FOCUS); pick('debt', DEBT); pick('guidance', GUIDE);
  if (raw?.payout !== undefined) {
    const p = Number(raw.payout);
    if (!PAYOUTS.includes(p)) throw new Error('Ungültige Dividendenquote');
    o.payout = p;
  }
  return o;
}

/** Gewinnniveau (Faktor) aus den laufenden Kosten der Hebel */
export function levelOf(l) {
  return (1 - (INVEST[l.invest]?.cost ?? 0)) * (1 - (FOCUS[l.focus]?.cost ?? 0));
}

/** Zusätzliches Wachstum (pro Jahr) aus den Hebeln; rd = Forschungserfolg (1 = wie geplant) */
export function boostOf(l, { rd = 1, expanded = false } = {}) {
  const payoutBoost = 0.02 * (0.4 - (l.payout ?? 0));     // einbehaltener Gewinn finanziert Wachstum
  return (PRICE[l.price]?.boost ?? 0) + (INVEST[l.invest]?.boost ?? 0) * rd + (FOCUS[l.focus]?.boost ?? 0)
    + (DEBT[l.debt]?.boost ?? 0) + payoutBoost + (expanded ? EXPAND_BOOST : 0);
}

/**
 * Empfindlichkeiten der Firma (fundamentals.drawQuarter liest s.sens): Konjunktur (gdp), Preissetzung gegen Inflation (pc),
 * Rezession (rec) – Preisstrategie, dazu 30 % Nachbarbranche nach einer Expansion. gas: Gasempfindlichkeit (s.gasSens).
 */
export function sensOf(sector, l, second = null) {
  const sec = SECTORS[sector], pr = PRICE[l.price] ?? PRICE.masse;
  const mix = (k, f = (x) => x) => { const a = f(sec?.[k] ?? 0); if (!second || !SECTORS[second]) return a; return 0.7 * a + 0.3 * f(SECTORS[second][k] ?? 0); };
  const gdp = mix('gdpSens') * pr.gdpK;
  const pc = mix('pricing') - mix('cost') + pr.pcAdd;
  const gas = mix('gas') * pr.energyK;
  return { gdp: Math.round(gdp * 1000) / 1000, pc: Math.round(pc * 1000) / 1000, rec: pr.recK, gas: Math.round(gas * 1000) / 1000 };
}

/** Volatilität der Aktie (Jahr) aus Branche und Hebeln */
export function volOf(baseVol, l) {
  const inv = { gewinn: 0.97, normal: 1, offensiv: 1.1 }[l.invest] ?? 1;
  const debt = { netcash: 0.95, niedrig: 1, mittel: 1.05, hoch: 1.15 }[l.debt] ?? 1;
  return Math.round(baseVol * (PRICE[l.price]?.volK ?? 1) * (FOCUS[l.focus]?.volK ?? 1) * inv * debt * 1000) / 1000;
}

/** Wirksamer Abstand des Konsens zur wahren Erwartung: Prognose × Vertrauen der Analysten */
export function biasOf(guidance, trust) { return (GUIDE[guidance]?.bias ?? 0) * clamp(trust ?? 1, 0, 1); }

/**
 * Glaubwürdigkeit nach einem Quartalsbericht fortschreiben. q: {surprise (ggü. Konsens), under (ggü. wahrer Erwartung)}.
 * Liefert {trust, credLog, missed, beatCautious}. Nur verfehlte OPTIMISTISCHE Prognosen kosten Glaubwürdigkeit –
 * ehrliche Prognosen verfehlen zufällig, das bestraft niemand. Bei vorsichtigen Prognosen lernen die Analysten: das
 * Vertrauen in die Prognose sinkt, ihr Abstand zur Wahrheit schrumpft.
 */
export function updateCredibility({ trust = 0.8, credLog = 0 }, guidance, q) {
  const s = Number(q?.surprise) || 0;
  let missed = false, beatCautious = false;
  if (guidance === 'optimistisch' && s < -0.02) {
    missed = true;
    credLog = Math.min(0.15, credLog + 0.02 + 0.5 * Math.min(0.1, -s));
    trust = Math.max(0.2, trust - 0.25);
  } else {
    credLog *= 0.92;   // klingt langsam ab (Halbwertszeit gut zwei Spieljahre in Quartalen)
    if (credLog < 1e-4) credLog = 0;
    if (guidance === 'vorsichtig' && s > 0.01) { beatCautious = true; trust = Math.max(0.2, trust - 0.1); }
    else if (guidance === 'realistisch') trust = Math.min(1, trust + 0.1);
  }
  return { trust: Math.round(trust * 1000) / 1000, credLog: Math.round(credLog * 1e5) / 1e5, missed, beatCautious };
}

/** Forschungserfolg eines Quartals (lognormal um 1): wie gut die Investitionen in 2–4 Quartalen aufgehen */
export function drawResearch(rnd = Math.random) {
  const z = gauss();
  return { s: Math.exp(0.5 * z - 0.125), due: 2 + Math.floor(rnd() * 3) };
}

/** Wählbare Nachbarbranchen für eine Expansion */
export function neighbors(sector) { return (ADJACENT[sector] ?? []).filter((x) => x !== sector && SECTORS[x]); }

/** Anzeigeliste aller Hebel (Client) */
export function leverCatalog() {
  const list = (t) => Object.entries(t).map(([id, v]) => ({ id, label: v.label, short: v.short ?? '' }));
  return { price: list(PRICE), invest: list(INVEST), focus: list(FOCUS), debt: DEBT_ORDER.map((id) => ({ id, label: DEBT[id].label, short: DEBT[id].short })), guidance: list(GUIDE), capital: list(CAPITAL), payouts: PAYOUTS };
}
