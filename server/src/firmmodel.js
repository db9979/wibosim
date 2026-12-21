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
  // masse: niedrigere Preise kosten Marge (cost 0,025 des Gewinns, Abschnitt 20 in docs/FIRMA-BUCHHALTUNG.md)
  masse: { label: 'Masse', short: 'Viel Absatz zu günstigen Preisen, weniger Marge', cost: 0.025, boost: 0.01, gdpK: 1.3, pcAdd: -0.3, energyK: 1.3, recK: 1.15, volK: 1.05 },
  premium: { label: 'Premium', short: 'Hohe Preise, treue Kundschaft', cost: 0, boost: -0.005, gdpK: 0.75, pcAdd: 0.3, energyK: 0.8, recK: 0.85, volK: 0.95 },
};
/** Investitionen und Forschung: kosten heute Marge (cost: Anteil am Gewinn), bringen später Wachstum (boost, mit Zufall) */
export const INVEST = {
  gewinn: { label: 'Gewinn mitnehmen', short: 'Kaum investieren, Marge schonen', cost: 0, boost: 0, sd: 0 },
  normal: { label: 'Normal investieren', short: 'Laufende Forschung und Investitionen', cost: 0.03, boost: 0.012, sd: 0.012 },
  // offensiv: Kosten 0,08 → 0,05 (docs/BALANCING.md, Abschnitt 36) – mit 8 % Marge holte das Wachstum die Kosten in typischer Spieldauer nie ein
  // Kosten 0,05 auf 0,07 (FIRMA-BUCHHALTUNG.md, Abschnitt 20): Der Vorsprung läuft aus (LB), die Kosten entsprechen seinem Wert
  offensiv: { label: 'Offensiv investieren', short: 'Viel Forschung: teuer, unsicher, mehr Wachstum', cost: 0.07, boost: 0.03, sd: 0.025 },
};
/** Ausrichtung */
export const FOCUS = {
  ausgewogen: { label: 'Ausgewogen', short: 'Keine besondere Ausrichtung', cost: 0, boost: 0, volK: 1 },
  wachstum: { label: 'Wachstum', short: 'Marktanteile vor Marge', cost: 0.035, boost: 0.015, volK: 1.1 },
  effizienz: { label: 'Effizienz (Sparprogramm)', short: 'Kosten senken, weniger Wachstum', cost: -0.03, boost: -0.012, volK: 0.95 },
};
/** Verschuldungsziel (Nettoschulden je EBITDA, wie credit.js): mehr Kredit finanziert Wachstum, kostet Bonität */
export const DEBT = {
  netcash: { label: 'Schuldenfrei', short: 'Mehr Kasse als Schulden', levT: -0.5, boost: 0 },
  niedrig: { label: 'Wenig Kredit', short: 'Nettoschulden bis knapp ein EBITDA', levT: 0.8, boost: 0.004 },
  // mittel/hoch: mehr Wachstum (0,009 → 0,013, 0,016 → 0,025), dafür echtes Ausfallrisiko über Zinsaufschlag und
  // Kreditauflagen (firmrisk.js, docs/BALANCING.md, Abschnitt 36)
  mittel: { label: 'Mittlerer Kredit', short: 'Nettoschulden etwa zwei EBITDA', levT: 2, boost: 0.013 },
  hoch: { label: 'Viel Kredit', short: 'Nettoschulden dreieinhalb EBITDA – riskant: Kreditauflagen der Bank', levT: 3.5, boost: 0.025 },
};
export const DEBT_ORDER = ['netcash', 'niedrig', 'mittel', 'hoch'];
/** Dividendenquote (Anteil am Gewinn) */
export const PAYOUTS = [0, 0.25, 0.5, 0.75];
/** Wachstum je Jahr aus einbehaltenem Gewinn: PAYOUT_BOOST × (0,4 − Quote); 0,02 → 0,04 (BALANCING Abschnitt 36) */
export const PAYOUT_BOOST = 0.04;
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
/**
 * Kapitalerhöhung um den Anteil k neuer Aktien mit Abschlag disc – eine Formel für Server (firm.js #capitalIncrease) und
 * Anzeige (Vorstandssitzung, Hauptversammlung). factor: Faktor auf den Konsens je Aktie; der Erlös arbeitet in der Firma
 * mit der Gewinnrendite zum Ausgabekurs weiter, darum sinkt die Gewinnerwartung je Aktie nur um dil = factor − 1.
 * plain: rein rechnerische Verwässerung, derselbe Gewinn auf mehr Aktien (1 / (1 + k) − 1, bei 10 % etwa −9,1 %).
 * proceeds: Erlös in € (nur mit shares und price).
 */
export function capIncreaseFx(k = CI_K, { shares = 0, price = 0, disc = CI_DISC } = {}) {
  const d = 1 - disc;
  const factor = (1 + k * d) / (1 + k);
  return { k, disc, factor, dil: Math.round((factor - 1) * 1e4) / 1e4, plain: Math.round((1 / (1 + k) - 1) * 1e4) / 1e4, proceeds: Math.round(shares * k * price * d), newShares: Math.round(shares * k) };
}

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

/**
 * Vorsprung aus dem Geschäft (FIRMA-BUCHHALTUNG.md, Abschnitt 20): Preis, Forschung, Ausrichtung und Expansion bringen
 * Wachstum, das der Wettbewerb einholt. Der Vorsprung läuft wie das Grundwachstum aus (fade: 10 % je Quartal, so wie die
 * Wachstumsprämie im KGV es annimmt, fundamentals.growthPrem); solange der Hebel bleibt, hält sich keep davon. Mehr als
 * cap zusätzliches Wachstum je Jahr verkraftet keine Organisation: darüber wirkt nur der Anteil over (abnehmender Ertrag),
 * die Kosten laufen voll weiter. Hebel der Finanzierung (Verschuldung, einbehaltener Gewinn) laufen nicht aus.
 */
export const LB = { fade: 0.1, keep: 0.25, cap: 0.04, over: 0.5 };

/** Anteil am Gewinn für Preis und Ausrichtung zusammen (Kostenart „Ausrichtung“ der Buchhaltung) */
export function alignCost(l) {
  return 1 - (1 - (FOCUS[l?.focus]?.cost ?? 0)) * (1 - (PRICE[l?.price]?.cost ?? 0));
}

/** Gewinnniveau (Faktor) aus den laufenden Kosten der Hebel */
export function levelOf(l) {
  return (1 - (INVEST[l.invest]?.cost ?? 0)) * (1 - alignCost(l));
}

/** Wachstum aus dem Geschäft (Preis, Forschung × Erfolg, Ausrichtung, Expansion) mit abnehmendem Ertrag über LB.cap */
export function opBoostOf(l, { rd = 1, expanded = false } = {}) {
  const raw = (PRICE[l.price]?.boost ?? 0) + (INVEST[l.invest]?.boost ?? 0) * rd + (FOCUS[l.focus]?.boost ?? 0) + (expanded ? EXPAND_BOOST : 0);
  return raw > LB.cap ? LB.cap + (raw - LB.cap) * LB.over : raw;
}

/** Wachstum aus der Finanzierung: Verschuldung und einbehaltener Gewinn (läuft nicht aus) */
export function finBoostOf(l) {
  return (DEBT[l.debt]?.boost ?? 0) + PAYOUT_BOOST * (0.4 - (l.payout ?? 0));     // einbehaltener Gewinn finanziert Wachstum
}

/** Zusätzliches Wachstum (pro Jahr) aus den Hebeln beim Beschluss; rd = Forschungserfolg (1 = wie geplant) */
export function boostOf(l, { rd = 1, expanded = false } = {}) {
  return opBoostOf(l, { rd, expanded }) + finBoostOf(l);
}

/**
 * Vorsprung aus dem Geschäft fortschreiben (firm.js): Änderungen von Hebeln, Forschungserfolg und Expansion wirken sofort in
 * voller Höhe (st.lb um die Differenz zu st.lbRef), danach läuft der Vorsprung am Zahlentag aus (fadeLb). Ohne st.lb (neue
 * Firma, älterer Spielstand) beginnt er beim heutigen Wert – ohne Sprung.
 */
export function syncLb(st, cur) {
  if (!Number.isFinite(st.lb) || !Number.isFinite(st.lbRef)) { st.lb = cur; st.lbRef = cur; return cur; }
  if (cur !== st.lbRef) { st.lb = Math.round((st.lb + cur - st.lbRef) * 1e7) / 1e7; st.lbRef = cur; }
  return st.lb;
}
export function fadeLb(st) {
  if (!Number.isFinite(st.lb) || !Number.isFinite(st.lbRef)) return;
  const t = LB.keep * st.lbRef;
  st.lb = Math.round((t + (st.lb - t) * (1 - LB.fade)) * 1e7) / 1e7;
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
  return {
    price: list(PRICE), invest: list(INVEST), focus: list(FOCUS), debt: DEBT_ORDER.map((id) => ({ id, label: DEBT[id].label, short: DEBT[id].short })), guidance: list(GUIDE), capital: list(CAPITAL), payouts: PAYOUTS,
    adhoc: list(ADHOC), adhocSize: Object.entries(ADHOC_SIZE).map(([id, v]) => ({ id, label: v.label })),
    agmDiv: AGM_DIV, agmCap: AGM_CAP, agmSplits: AGM_SPLITS,
  };
}

// ====================================================================== Schritt B: Ad-hoc, Hauptversammlung, Lobby, Wertung
/**
 * Ad-hoc-Meldungen nur aus Bausteinen (kein Freitext). sign: Richtung der Aussage über das laufende Quartal. Die Meldung
 * verschiebt nur den Konsens der Analysten (wie die Prognose) – um Größe × Vertrauen –, nie das echte Ergebnis. Ob sie
 * gedeckt war, zeigen die nächsten Quartalszahlen (adhocCovered).
 */
export const ADHOC = {
  grossauftrag: { label: 'Großauftrag', sign: 1, head: 'gewinnt einen Großauftrag', short: 'Ein großer Auftrag hebt das Ergebnis im laufenden Quartal' },
  produkt: { label: 'Neues Produkt', sign: 1, head: 'bringt ein neues Produkt früher als geplant auf den Markt', short: 'Ein neues Produkt verkauft sich besser als geplant' },
  kooperation: { label: 'Kooperation', sign: 1, head: 'vereinbart eine Kooperation', short: 'Eine Zusammenarbeit senkt Kosten oder bringt Umsatz' },
  prognose_hoch: { label: 'Prognoseanhebung', sign: 1, head: 'hebt die Prognose für das laufende Quartal an', short: 'Das Quartal läuft besser als erwartet' },
  prognose_runter: { label: 'Prognosesenkung', sign: -1, head: 'senkt die Prognose für das laufende Quartal', short: 'Das Quartal läuft schwächer als erwartet' },
  warnung: { label: 'Gewinnwarnung', sign: -1, head: 'warnt vor einem niedrigeren Quartalsergebnis', short: 'Das Ergebnis liegt deutlich unter der Erwartung' },
};
/** Größe der Aussage (Abweichung des Quartalsergebnisses vom bisherigen Konsens) */
export const ADHOC_SIZE = { leicht: { label: 'leicht (etwa 5 %)', k: 0.05 }, deutlich: { label: 'deutlich (etwa 10 %)', k: 0.1 }, stark: { label: 'stark (etwa 20 %)', k: 0.2 } };
/** Zahlen so weit unter dem Konsens, ohne dass vorher gewarnt wurde (obwohl der Vorstand es wusste) → Hinweis der Aufsicht */
export const LATE_WARN = -0.1;
/** Höchstens so viele Ad-hoc-Meldungen je Quartal */
export const ADHOC_MAX = 2;

/**
 * Gedeckt? claim: zugesagte Abweichung (mit Vorzeichen), base: Konsens vor der Meldung, eps: tatsächliches Ergebnis.
 * Positive Meldungen sind gedeckt, wenn das Ergebnis mindestens die Hälfte der Zusage über dem alten Konsens liegt
 * (2 Prozentpunkte Spielraum), negative spiegelbildlich.
 */
export function adhocCovered(claim, base, eps) {
  if (!(base > 0) || !Number.isFinite(eps)) return true;
  const rel = eps / base - 1;
  return claim >= 0 ? rel >= 0.5 * claim - 0.02 : rel <= 0.5 * claim + 0.02;
}

/** Glaubwürdigkeit nach einer nicht gedeckten Meldung oder einem Hinweis der Aufsicht (k = Schwere) */
export function credPenalty({ trust = 0.8, credLog = 0 }, k = 1) {
  return { trust: Math.round(Math.max(0.2, trust - 0.2 * k) * 1000) / 1000, credLog: Math.round(Math.min(0.15, credLog + 0.03 * k) * 1e5) / 1e5 };
}

/**
 * Insiderinformationen: Ereignisse, die der Vorstand vor dem Markt kennt. x = echte Abweichung des laufenden Quartals
 * (im Mittel 0: positive und negative Ereignisse heben sich auf). Solange ein Ereignis nicht gemeldet ist, sind
 * Eigengeschäfte gesperrt; ein schweres negatives Ereignis ohne Warnung zählt als verspätete Meldung.
 */
export const INSIDE = {
  grossauftrag: { sign: 1, adhoc: 'grossauftrag', text: 'Ein Großkunde bestellt deutlich mehr als geplant' },
  produkt: { sign: 1, adhoc: 'produkt', text: 'Ein neues Produkt ist früher marktreif als geplant' },
  kooperation: { sign: 1, adhoc: 'kooperation', text: 'Ein Partner bietet eine Zusammenarbeit an, die Kosten spart' },
  auftragsverlust: { sign: -1, adhoc: 'warnung', text: 'Ein wichtiger Kunde springt ab' },
  lieferproblem: { sign: -1, adhoc: 'prognose_runter', text: 'Ein Zulieferer fällt aus, die Produktion stockt' },
};
/** Wahrscheinlichkeit eines Insider-Ereignisses je Handelstag (≈ 0,35 je Quartal bei 21 Handelstagen) */
export const INSIDE_P_DAY = 0.017;
export function drawInside(rnd = Math.random) {
  const keys = Object.keys(INSIDE);
  const kind = keys[Math.min(keys.length - 1, Math.floor(rnd() * keys.length))];
  const mag = 0.04 + rnd() * 0.1;
  // Mittel 0: drei positive und zwei negative Arten – negative sind dafür anderthalbmal so groß
  const x = INSIDE[kind].sign > 0 ? mag : -mag * 1.5;
  return { kind, x: Math.round(x * 1000) / 1000 };
}
/** passende Größe einer Meldung zu einer Abweichung */
export function sizeFor(x) { const a = Math.abs(x); return a >= 0.15 ? 'stark' : a >= 0.075 ? 'deutlich' : 'leicht'; }

/**
 * Hauptversammlung einer Spielerfirma: Anträge des Vorstands. Der Gründer stimmt über Vergütung und Entlastung nicht mit
 * (Interessenkonflikt) – dort entscheiden Mitgründer und Streubesitz.
 */
export const AGM_ITEMS = {
  dividend: { title: 'Sonderdividende', icon: 'euro' },
  capital: { title: 'Kapitalerhöhung', icon: 'plus' },
  split: { title: 'Aktiensplit', icon: 'pie' },
  pay: { title: 'Vergütung des Vorstands', icon: 'briefcase', conflict: true },
  discharge: { title: 'Entlastung des Vorstands', icon: 'check', conflict: true },
};
export const AGM_DIV = [0.01, 0.02, 0.03];          // Sonderdividende in % des Kurses
export const AGM_CAP = [0.05, 0.1];                  // Kapitalerhöhung (neue Aktien), Abschlag CI_DISC
export const AGM_SPLITS = [2, 3, 4, 5];

/**
 * Bewertung des Vorstands für die Entlastung (−1 … +1): Glaubwürdigkeit, Hinweise der Aufsicht, Lobby-Skandale und die
 * Kursentwicklung seit dem Börsengang. ≥ 0 → der Stimmrechtsberater empfiehlt die Entlastung.
 */
export function dischargeScore({ credLog = 0, misses = 0, notices = 0, scandals = 0, tsr = 0 } = {}) {
  return clamp(0.4 - 6 * credLog - 0.15 * misses - 0.35 * notices - 0.3 * scandals + 0.5 * clamp(tsr, -0.6, 0.6), -1, 1);
}

/** Lobbyarbeit: Kosten (Anteil des Eigenkapitals) und Wirkung auf die eigene Firma, wenn das Gesetz kommt */
export const LOBBY_COST = 0.004;             // 0,4 % des Eigenkapitals aus der Firmenkasse
/**
 * Kosten einer Lobbyarbeit in € (bs: Bilanz der Firma, fund.bs). Bezugsgröße ist das Eigenkapital vor Wertminderungen des
 * Firmenwerts (Paket 8): Eine Abschreibung ohne Zahlung macht Lobbyarbeit nicht billiger (bs.wmAdd, firmacc.impair6).
 * Computerfirmen und Firmen ohne Wertminderung: wie bisher 0,4 % des Eigenkapitals.
 */
export const lobbyCostOf = (bs) => LOBBY_COST * Math.max(0, (bs?.eq ?? 0) + Math.max(0, bs?.wmAdd ?? 0));
export const LOBBY_K = 0.3;                  // dämpft bzw. verstärkt die Wirkung für die eigene Firma um höchstens 30 %
export const LOBBY_CAP = 0.015;              // höchstens 1,5 Prozentpunkte Unterschied je Gesetz
export const LOBBY_SCANDAL_P = 0.12;         // Chance auf einen Skandal je Lobbyeintrag
export const LOBBY_SCANDAL_HIT = 0.03;       // Glaubwürdigkeitsabschlag (log.) bei einem Skandal

/**
 * Wirkung eines Gesetzes auf eine Firma mit Lobbyarbeit. eff: Wirkung für die Branche, dir: +1 (dafür) / −1 (dagegen).
 * Lobby gegen ein belastendes Gesetz holt eine Ausnahme heraus (Wirkung gedämpft), Lobby für ein günstiges Gesetz
 * schneidert es auf die Firma zu (Wirkung verstärkt). In die „falsche“ Richtung bewirkt Lobbyarbeit nichts.
 */
export function lobbyEffect(eff, dir) {
  if (!eff || !dir) return eff;
  const d = Math.min(Math.abs(eff) * LOBBY_K, LOBBY_CAP);
  if (dir < 0 && eff < 0) return eff + d;
  if (dir > 0 && eff > 0) return eff + d;
  return eff;
}

/**
 * Punkte der Unternehmer-Rangliste: Wertsteigerung je Aktie in der Saison (mit Dividenden, firmgov.tsrOf), Rating,
 * Meilensteine (firmdepth.js; schon gedeckelt, hier zur Sicherheit höchstens 25). Eigene Zählpunkte je Ausschüttung gibt
 * es nicht mehr: Die Dividende steckt schon in der Gesamtrendite und zählte sonst doppelt (BALANCING.md). divs bleibt
 * als 0 erhalten (Ansichten, Auswertungen).
 */
export function rankScore({ tsr = 0, notch = 9, miles = 0 } = {}) {
  const value = Math.round(clamp(tsr, -1, 5) * 100);
  const rating = Math.round(clamp(9 - (notch ?? 9), -12, 9) * 2);
  const mile = Math.round(clamp(Number(miles) || 0, 0, 25));
  return { value, divs: 0, rating, miles: mile, total: value + rating + mile };
}

/** Analysten-Einschätzung (Kursziel, Empfehlung) aus innerem Wert, Hausmeinung und Streuung */
export function analystView(fv, last, bias = 0, noise = 0) {
  const target = Math.max(0.01, Math.round(fv * (1 + bias + noise) * 100) / 100);
  const up = last > 0 ? target / last - 1 : 0;
  return { target, rating: up > 0.12 ? 'Kaufen' : up < -0.08 ? 'Verkaufen' : 'Halten', up: Math.round(up * 1000) / 1000 };
}
