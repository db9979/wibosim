// Spielerfirmen: Expansion in die Nachbarländer Wiboriens (alle erfunden).
//
// Je Land: Marktgröße, Wachstum, eigene Währung (Kurs schwankt als Rückkehr-zum-Mittel-Prozess um 1, F.plus.fx) und
// Zollrisiko (Politik: Strafzölle im Land, Handelsstreit in den Meldungen). Markteintritt kostet Budget und Kasse und
// läuft über drei Stufen an (30 / 70 / 100 % der Wirkung). Der Auslandsanteil am Umsatz bringt ein kleineres Gewinnplus
// (geringere Marge im Ausland) und etwas Wachstum. Der Wechselkurs verschiebt den Auslandsgewinn je Quartal – eine
// Absicherung (wie Energie in firmops.js) kostet eine Gebühr und schreibt den Kurs fest. Zölle senken die Auslands-
// wirkung, solange sie gelten. Rückzug: Abfindung, die Wirkung fällt weg; dasselbe Land frühestens nach einem Jahr.
import * as C from './firmops.js';
import * as A from './firmai.js';
import { clamp, r2, gauss, plural } from './util.js';
import { VQ_REF, on as onK, founderOnly, spend, news, mio, pctS, qdOf, front, seeded, normal } from './firmstrat.js';

const KEY = 'firmAbroad', LABEL = 'Die Auslandsexpansion';
export const on = (F) => onK(F, KEY);

/** Nachbarländer (fiktiv). size: Umsatzanteil bei voller Wirkung (Anteil am Heimatumsatz), vol: Kursschwankung je
 *  Quartal, tariff: Zollrisiko je Quartal, grow: Wachstumsimpuls */
export const COUNTRIES = {
  nordmark: { name: 'Nordmark', cur: 'Nordmark-Krone', code: 'NMK', size: 0.1, grow: 0.0004, vol: 0.03, tariff: 0.04, text: 'reifer Markt im Norden, stabile Krone, wenig Zollstreit' },
  valdoria: { name: 'Valdoria', cur: 'Valdorischer Gulden', code: 'VGU', size: 0.14, grow: 0.0003, vol: 0.025, tariff: 0.06, text: 'großer Binnenmarkt im Westen, Gulden schwankt wenig, gelegentlich Schutzzölle' },
  ostravien: { name: 'Ostravien', cur: 'Ostravischer Taler', code: 'OTA', size: 0.09, grow: 0.0009, vol: 0.06, tariff: 0.1, text: 'schnell wachsend im Osten, Taler schwankt kräftig, Zollrisiko' },
  suedmeer: { name: 'Südmeer-Inseln', cur: 'Südmeer-Dollar', code: 'SMD', size: 0.06, grow: 0.0012, vol: 0.08, tariff: 0.14, text: 'kleiner, sehr dynamischer Inselmarkt, Dollar der Inseln unruhig, hohe Zölle möglich' },
};
export const AB = {
  entryK: 6,          // Eintritt: entryK × size Quartalsgewinne (Nordmark 0,6, Valdoria 0,84)
  exitK: 1.5,         // Rückzug: exitK × size Quartalsgewinne Abfindung
  margin: 0.03,       // Gewinn aus Auslandsumsatz: Umsatz 4 E × Anteil × 3 % Marge (nach Fracht, Vertrieb und Gemeinkosten) / E
  ramp: [0.3, 0.7, 1],
  hedgeFee: 0.008,    // Gebühr je Quartal auf den abgesicherten Auslandsumsatz
  natural: 0.5,       // Kosten teils im Land: die Hälfte des Umsatzes ist natürlich abgesichert
  reentryQ: 4, minReports: 2, revBase: 4,
};
const maxMarkets = (F) => Math.max(0, Math.round(F.cfg.firmAbroadMax ?? 2));
const theta = 0.03;   // Rückkehr zum Mittel je Handelstag

export function ensure(pf) {
  pf.abroad ??= { markets: [], left: [], log: [] };
  pf.abroad.markets ??= []; pf.abroad.left ??= []; pf.abroad.log ??= [];
  return pf.abroad;
}
/** Wechselkurse (F.plus.fx): 1 = Ausgangslage; Verlauf der letzten 40 Handelstage */
export function fxState(F) {
  F.plus.fx ??= {};
  for (const id of Object.keys(COUNTRIES)) F.plus.fx[id] ??= { rate: 1, hist: [] };
  F.plus.tariffs ??= {};
  return F.plus.fx;
}
const rateOf = (F, id) => fxState(F)[id]?.rate ?? 1;
/** Zolldruck aus Politik (Strafzölle in Kraft) und Meldungen (Handelsstreit) 0–1 */
export function tariffPressure(F) {
  const g = F.g;
  let x = g.pol?.inForceKey?.('tariff') ? 0.5 : 0;
  for (const n of (g.news ?? []).slice(0, 30)) x += Math.max(0, n.analysis?.topics?.tariffs ?? 0) * 0.08;
  return clamp(x, 0, 1);
}
/** Umsatzanteil (gewichtet mit Anlauf) und Gewinnwirkung eines Marktes */
const rampOf = (m) => AB.ramp[Math.min(AB.ramp.length - 1, m.stage)];
const revShare = (m) => COUNTRIES[m.id].size * m.q * rampOf(m);
export const gainOf = (share) => AB.revBase * share * AB.margin;

// ====================================================================== Aktionen
/** Spieleraktion: op enter | leave | hedge (quarters 1–4) | unhedge, id: Land */
export function act(F, p, o = {}) {
  const { pf, s } = founderOnly(F, p, KEY, LABEL);
  ensure(pf); fxState(F);
  const op = String(o.op ?? ''), id = String(o.id ?? '');
  const c = COUNTRIES[id];
  if (!c) throw new Error('Bitte ein Land wählen');
  if (op === 'enter') enter(F, pf, s, id, o);
  else if (op === 'leave') leave(F, pf, s, id);
  else if (op === 'hedge') hedge(F, pf, s, id, Number(o.quarters));
  else if (op === 'unhedge') { const m = pf.abroad.markets.find((x) => x.id === id); if (!m?.hedge) throw new Error('Keine Absicherung'); m.hedge = null; F.logDecision(pf, { kind: 'ausland', text: `${c.name}: Währungsabsicherung beendet` }); }
  else throw new Error('Unbekannte Aktion');
  F.touch();
  return F.view(p);
}
export function entryCost(F, pf, s, id) { return Math.round(AB.entryK * COUNTRIES[id].size * C.qE(s)); }
function enter(F, pf, s, id, o) {
  const g = F.g, c = COUNTRIES[id], ab = pf.abroad;
  if ((pf.reports ?? 0) < AB.minReports) throw new Error(`Auslandsmärkte erst nach ${AB.minReports} Quartalsberichten`);
  if (ab.markets.some((m) => m.id === id)) throw new Error(`Die Firma ist schon in ${c.name}`);
  if (ab.markets.length >= maxMarkets(F)) throw new Error(`Höchstens ${maxMarkets(F)} Auslandsmärkte gleichzeitig`);
  const gone = ab.left.find((x) => x.id === id);
  if (gone && pf.reports - gone.r < AB.reentryQ) throw new Error(`${c.name}: Wiedereintritt frühestens ${AB.reentryQ} Quartale nach dem Rückzug`);
  if (ab.enterQ === pf.reports) throw new Error('Höchstens ein Markteintritt je Quartal');
  const cost = entryCost(F, pf, s, id);
  spend(F, pf, s, cost, 'ausland', o, `Markteintritt ${c.name}`);
  // Qualität des Eintritts (verdeckt): Marke und Vertrieb helfen etwas, der Rest ist Zufall
  const q = r2(clamp(Math.exp(0.3 * gauss()) * (0.9 + 0.002 * ((pf.brand?.value ?? 50) - 50)), 0.4, 1.8));
  ab.markets.push({ id, day: g.day, r: pf.reports, stage: 0, q, applied: 0, ref: rateOf(F, id), hedge: null, tariffK: 0, cost, fxSum: 0 });
  ab.enterQ = pf.reports;
  step(F, pf, s, ab.markets.at(-1));
  F.logDecision(pf, { kind: 'ausland', text: `Markteintritt ${c.name}: ${mio(cost)}` });
  const n = news(F, pf, `${pf.name} expandiert nach ${c.name}`, 0, { short: `Markteintritt ${c.name}` });
  try { A.paper(F, pf, 'ausland', { headline: n.title, text: `${pf.name} tritt in den Markt ${c.name} ein (${c.text}). Bis das Geschäft dort voll läuft, vergehen zwei Quartale; der Kurs der Währung ${c.cur} verschiebt den Auslandsgewinn.`, land: c.name, waehrung: c.cur, beschreibung: c.text }, n); } catch (e) { console.warn('[firma/ki]', e.message); }
  F.tell(pf, `Markteintritt ${c.name}`, `Kosten ${mio(cost)}. Anlauf: ${AB.ramp.map((x) => pctS(x)).join(' → ')} der Wirkung, je Quartalsbericht eine Stufe.`);
}
/** Anlaufstufe anwenden: Gewinnniveau auf die neue Zielwirkung bringen, kleiner Wachstumsimpuls */
function step(F, pf, s, m) {
  const want = gainOf(revShare(m)) * (1 - m.tariffK);
  const k = (1 + want) / (1 + m.applied) - 1;
  if (Math.abs(k) > 1e-9) C.mut(F, pf, s, () => C.level(s, k), 'ausland');
  m.applied = Math.round(want * 1e6) / 1e6;
  pf.cg = (pf.cg ?? 0) + COUNTRIES[m.id].grow * rampOf(m) * m.q;
  F.regrow(pf);
}
/** Langzeitprojekt „Auslandsniederlassung“ (firmgrowth.js): Markt ohne weitere Eintrittskosten übernehmen – auch über
 *  der Höchstzahl, Anlauf ab Stufe stage, Qualität q. Schon vorhanden → null */
export function grant(F, pf, s, id, { q = 1, stage = 1 } = {}) {
  const ab = ensure(pf); fxState(F);
  if (!COUNTRIES[id] || !s?.fund || ab.markets.some((m) => m.id === id)) return null;
  const m = { id, day: F.g.day, r: pf.reports, stage: Math.min(AB.ramp.length - 1, stage), q, applied: 0, ref: rateOf(F, id), hedge: null, tariffK: 0, cost: 0, fxSum: 0, long: true };
  ab.markets.push(m);
  step(F, pf, s, m);
  ab.log = front(ab.log, { day: F.g.day, id, what: 'Niederlassung eröffnet', v: 0 }, 12);
  return m;
}
function leave(F, pf, s, id) {
  const c = COUNTRIES[id], ab = pf.abroad;
  const m = ab.markets.find((x) => x.id === id);
  if (!m) throw new Error(`Die Firma ist nicht in ${c.name}`);
  const E = C.qE(s);
  const exit = Math.round(AB.exitK * c.size * E);
  C.mut(F, pf, s, () => { C.book(F, pf, s, -exit); C.level(s, 1 / (1 + m.applied) - 1); }, 'ausland');
  ab.markets = ab.markets.filter((x) => x !== m);
  ab.left = front(ab.left.filter((x) => x.id !== id), { id, r: pf.reports, day: F.g.day }, 6);
  ab.log = front(ab.log, { day: F.g.day, id, what: 'Rückzug', v: -exit }, 12);
  F.logDecision(pf, { kind: 'ausland', text: `Rückzug aus ${c.name}: Abfindung ${mio(exit)}, Eintrittskosten ${mio(m.cost ?? 0)} abgeschrieben` });
  news(F, pf, `${pf.name} zieht sich aus ${c.name} zurück`, 0, { short: `Rückzug aus ${c.name}` });
  F.tell(pf, `Rückzug aus ${c.name}`, `Abfindungen ${mio(exit)}; die Eintrittskosten sind abgeschrieben, die Auslandswirkung fällt weg.`);
}
function hedge(F, pf, s, id, quarters) {
  const c = COUNTRIES[id];
  const m = pf.abroad.markets.find((x) => x.id === id);
  if (!m) throw new Error(`Die Firma ist nicht in ${c.name}`);
  if (![1, 2, 3, 4].includes(quarters)) throw new Error('Laufzeit: ein bis vier Quartale');
  if (m.hedge && m.hedge.until > pf.reports) throw new Error('Die Währung ist schon abgesichert');
  const fee = Math.round(hedgeFee(s, m) * quarters);
  C.mut(F, pf, s, () => C.book(F, pf, s, -fee), 'ausland');
  m.hedge = { rate: rateOf(F, id), until: pf.reports + quarters, fee };
  m.ref = m.hedge.rate;
  F.logDecision(pf, { kind: 'ausland', text: `${c.name}: ${c.cur} für ${quarters} ${plural(quarters, 'Quartal', 'Quartale')} abgesichert (Gebühr ${mio(fee)})` });
}
const hedgeFee = (s, m) => AB.hedgeFee * AB.revBase * revShare(m) * C.qE(s);

// ====================================================================== Takt
/** täglich: Wechselkurse bewegen sich, Zollereignisse je Land */
export function dayAll(F) {
  if (!on(F)) return;
  const g = F.g, fx = fxState(F), qd = qdOf(F);
  const press = tariffPressure(F);
  // eigene, je Handelstag feste Zufallsquelle: die Weltlage der Nachbarländer zieht nichts aus Math.random (gleicher
  // Startwert → gleicher Spielverlauf mit und ohne Spielerfirmen im Ausland)
  const R = seeded(`ausland:${g.day}`);
  for (const [id, c] of Object.entries(COUNTRIES)) {
    const x = fx[id];
    const sd = c.vol / Math.sqrt(qd);
    x.rate = Math.round(Math.exp((1 - theta) * Math.log(x.rate) + sd * normal(R)) * 1e5) / 1e5;
    x.hist = [...(x.hist ?? []), Math.round(x.rate * 1e4) / 1e4].slice(-40);
    const t = F.plus.tariffs[id];
    if (t && g.day >= t.until) { delete F.plus.tariffs[id]; tariffEnd(F, id); }
    else if (!t && R() < c.tariff * (0.5 + press) / qd * (F.cfg.firmAbroadTariff ?? 1)) tariffStart(F, id, press, R);
  }
}
function tariffStart(F, id, press, R = Math.random) {
  const g = F.g, c = COUNTRIES[id];
  const k = r2((0.15 + 0.2 * R()) * (0.8 + press * 0.4));
  F.plus.tariffs[id] = { k, day: g.day, until: g.day + 2 * qdOf(F) };
  const hit = F.active().filter((pf) => pf.abroad?.markets?.some((m) => m.id === id));
  g.addNews({ id: `zoll-${id}-${g.day}`, title: `${c.name} erhebt Zölle auf Waren aus Wiborien – Auslandsgeschäft dort wird teurer`, source: 'Wiborien Aktuell', real: false, sentiment: 0, sectors: [], ts: Date.now() }, false);
  for (const pf of hit) {
    const s = F.stockOf(pf), m = pf.abroad.markets.find((x) => x.id === id);
    if (!s?.fund || !m) continue;
    m.tariffK = k;
    step(F, pf, s, m);
    F.tell(pf, `Zölle in ${c.name}`, `${c.name} erhebt Zölle: Die Wirkung des Auslandsgeschäfts dort sinkt um etwa ${pctS(k)}, voraussichtlich bis Handelstag ${F.plus.tariffs[id].until}.`);
  }
}
function tariffEnd(F, id) {
  const c = COUNTRIES[id];
  for (const pf of F.active()) {
    const m = pf.abroad?.markets?.find((x) => x.id === id);
    const s = F.stockOf(pf);
    if (!m || !m.tariffK || !s?.fund) continue;
    m.tariffK = 0;
    step(F, pf, s, m);
    F.tell(pf, `Zölle in ${c.name} aufgehoben`, 'Das Auslandsgeschäft dort wirkt wieder voll.');
  }
}
/** Quartalsbericht: Anlauf, Wechselkurseffekt (abgesichert: kein Effekt), Absicherung läuft aus */
export function quarter(F, pf, s) {
  if (!on(F)) return;
  const ab = ensure(pf); fxState(F);
  const E = C.qE(s);
  for (const m of ab.markets) {
    const c = COUNTRIES[m.id];
    if (m.stage < AB.ramp.length - 1 && pf.reports > m.r) { m.stage++; step(F, pf, s, m); }
    const now = rateOf(F, m.id);
    const hedged = m.hedge && m.hedge.until >= pf.reports;
    const ref = hedged ? m.hedge.rate : m.ref;
    const pnl = Math.round((1 - AB.natural) * AB.revBase * revShare(m) * E * (now / ref - 1));
    if (pnl && !hedged) { C.mut(F, pf, s, () => C.bookRun(F, pf, s, pnl), 'ausland'); m.fxSum = Math.round((m.fxSum ?? 0) + pnl); ab.log = front(ab.log, { day: F.g.day, id: m.id, what: `Wechselkurs ${c.code}`, v: pnl }, 12); }
    m.ref = now;
    if (m.hedge && m.hedge.until <= pf.reports) { m.hedge = null; F.tell(pf, `Währungsabsicherung ${c.cur} ausgelaufen`, 'Ab jetzt wirkt der Wechselkurs wieder auf den Auslandsgewinn.'); }
  }
}
export function shiftDays(pf, d) {
  const ab = pf.abroad;
  if (!ab) return;
  for (const x of [...(ab.markets ?? []), ...(ab.left ?? []), ...(ab.log ?? [])]) if (Number.isFinite(x.day)) x.day += d;
}
export function shiftAll(F, d) { for (const t of Object.values(F.plus?.tariffs ?? {})) { if (Number.isFinite(t.day)) t.day += d; if (Number.isFinite(t.until)) t.until += d; } }

// ====================================================================== Ansichten
export function view(F, pf, s) {
  const ab = ensure(pf), fx = fxState(F), E = C.qE(s);
  const markets = ab.markets.map((m) => {
    const c = COUNTRIES[m.id];
    return { id: m.id, name: c.name, cur: c.cur, code: c.code, stage: m.stage, ramp: rampOf(m), rev: r2(revShare(m) * 1000) / 1000, gain: m.applied, gainE: Math.round(m.applied * E), rate: fx[m.id].rate, ref: m.ref,
      hedge: m.hedge ? { rate: m.hedge.rate, until: m.hedge.until, left: m.hedge.until - pf.reports } : null, tariff: F.plus.tariffs?.[m.id] ? { k: F.plus.tariffs[m.id].k, until: F.plus.tariffs[m.id].until } : null,
      cost: m.cost ?? 0, fxSum: m.fxSum ?? 0, hedgeFee: Math.round(hedgeFee(s, m)), exit: Math.round(AB.exitK * c.size * E), day: m.day };
  });
  const rev = markets.reduce((a, m) => a + m.rev, 0);
  return {
    on: on(F), max: maxMarkets(F), minReports: AB.minReports, canEnter: (pf.reports ?? 0) >= AB.minReports && ab.markets.length < maxMarkets(F) && ab.enterQ !== pf.reports,
    markets, foreignShare: r2((rev / (1 + rev)) * 1000) / 1000, revQ: s?.fund ? C.revenueOf(s).q : null, pressure: r2(tariffPressure(F)), log: ab.log.slice(0, 8),
    countries: Object.entries(COUNTRIES).map(([id, c]) => {
      const gone = ab.left.find((x) => x.id === id);
      const evK = gainOf(c.size);
      return { id, name: c.name, cur: c.cur, code: c.code, text: c.text, size: c.size, vol: c.vol, tariffRisk: c.tariff, rate: fx[id].rate, hist: fx[id].hist.slice(-20),
        cost: entryCost(F, pf, s, id), gainFull: Math.round(evK * E), payback: r2((AB.entryK * c.size) / Math.max(1e-6, evK)), inside: ab.markets.some((m) => m.id === id),
        blocked: gone && pf.reports - gone.r < AB.reentryQ ? `Wiedereintritt ab Quartal ${gone.r + AB.reentryQ}` : null, tariff: F.plus.tariffs?.[id] ? { k: F.plus.tariffs[id].k, until: F.plus.tariffs[id].until } : null };
    }),
    vqRef: VQ_REF,
  };
}
export function publicView(F, pf) {
  if (!on(F) || !pf.abroad?.markets?.length) return null;
  const rev = pf.abroad.markets.reduce((a, m) => a + revShare(m), 0);
  return { countries: pf.abroad.markets.map((m) => COUNTRIES[m.id].name), foreignShare: r2((rev / (1 + rev)) * 1000) / 1000 };
}
export function adminRow(pf) { return pf.abroad?.markets?.length ? { abroad: pf.abroad.markets.map((m) => `${COUNTRIES[m.id].name} (Stufe ${m.stage + 1})`).join(', ') } : {}; }
export function calendar(F, pf, add) {
  if (!on(F)) return;
  for (const m of pf.abroad?.markets ?? []) {
    const t = F.plus?.tariffs?.[m.id];
    if (t) add(t.until, 'ausland', `Zölle in ${COUNTRIES[m.id].name} enden voraussichtlich`, `Auslandswirkung dort derzeit −${pctS(t.k)}.`);
  }
}
export function todo(F, pf, add) {
  if (!on(F)) return;
  for (const m of pf.abroad?.markets ?? []) {
    const c = COUNTRIES[m.id];
    if (!m.hedge && c.vol >= 0.05 && m.stage >= 1) add(`fx-${m.id}`, 'idea', `${c.cur} nicht abgesichert`, `Der Kurs schwankt stark; eine Absicherung kostet etwa ${pctS(AB.hedgeFee, 1)} des Auslandsumsatzes je Quartal.`, null, 'strategie/ausland');
  }
}

// ====================================================================== Bots
/** auslandzocker: so viele Länder wie erlaubt, nie absichern; macher/ehrlich/vorsichtig: ein Land mit wenig Risiko,
 *  schwankende Währungen abgesichert */
export function botAct(F, pf, p, strat, tryDo, s, free) {
  if (!on(F) || (pf.reports ?? 0) < AB.minReports) return;
  const ab = ensure(pf);
  if (strat === 'auslandzocker') {
    if (ab.markets.length < maxMarkets(F) && ab.enterQ !== pf.reports) {
      const id = Object.keys(COUNTRIES).sort((a, b) => COUNTRIES[b].grow - COUNTRIES[a].grow).find((k) => !ab.markets.some((m) => m.id === k) && !ab.left.some((x) => x.id === k && pf.reports - x.r < AB.reentryQ));
      if (id) tryDo('abroad', () => act(F, p, { op: 'enter', id, over: true }));
    }
    return;
  }
  const want = ['macher', 'ehrlich', 'vorsichtig', 'produktpfleger', 'personaljaeger', 'aufkaeufer', 'gruenbauer', 'holding', 'gierig'].includes(strat) ? 1 : 0;
  if (ab.markets.length < want && ab.enterQ !== pf.reports && (pf.reports ?? 0) >= 4) {
    const id = strat === 'gierig' ? 'ostravien' : strat === 'vorsichtig' ? 'nordmark' : 'valdoria';
    if (!ab.left.some((x) => x.id === id) && free >= entryCost(F, pf, s, id)) tryDo('abroad', () => act(F, p, { op: 'enter', id }));
  }
  if (strat === 'vorsichtig' || strat === 'macher') for (const m of ab.markets) if (!m.hedge && COUNTRIES[m.id].vol >= 0.03) tryDo('abroad-hedge', () => act(F, p, { op: 'hedge', id: m.id, quarters: 2 }));
}
