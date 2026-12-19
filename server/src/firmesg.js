// Spielerfirmen: Verantwortungs-Rating (A–E) – Nachhaltigkeit und Ruf.
//
// Eingänge (Ziel 0–100, je Quartal): Energie (Bedarf der Branche, nachhaltiger Umbau, Absicherung), Belegschaft
// (Stimmung, Lohn, Fluktuation, Streiks, Ausgang der Tarifrunde) und Krisen (Umweltschaden, Arbeitsunfall, verpasste
// oder schlechteste Reaktionen). Der Wert läuft verzögert auf das Ziel zu (cfg.firmEsgSpeed je Quartal) – das Rating
// folgt den Taten, nicht den Worten.
//
// Wirkungen (alle über die Unternehmenszahlen oder bestehende Mechaniken, nie direkt auf den Kurs):
//  – Förderprogramme (firmmarket.subsidy): A +15 %, B +5 %, D −15 %, E kein Zugang
//  – Bevölkerung: Ansehen der Firma; bei E und schlechter Stimmung droht ein Boykott (vorübergehend weniger Gewinn,
//    Ereignis „Boykott“ in der Bevölkerungsansicht)
//  – Bewerber für Schlüsselpersonen (firmdepth.cands): A stärker und günstiger, D/E schwächer und teurer
//  – Grünfonds Waldmark: kauft gut bewertete notierte Firmen stetig über das Orderbuch (bots.startInstitutional,
//    gedeckelt), verkauft bei D/E nur, was er hält
//
// Kein Greenwashing: Der Nachhaltigkeitsbericht „offensiv“ verbessert nur das öffentliche Bild (Marke, Boykott-
// Risiko). Liegt die Behauptung weit über dem Rating, deckt eine öffentliche Krise oder eine Prüfung der
// Verbraucherzentrale das auf: Ansehen, Glaubwürdigkeit der Angaben und Rating sinken, Meldung der Börsenzeitung.
import * as R from './firmrules.js';
import * as C from './firmops.js';
import * as A from './firmai.js';
import { startInstitutional } from './bots.js';
import { clamp, r2 } from './util.js';
import * as SR from './scrules.js';   // Lieferkette Stufe 2: Transport-CO₂
import { VQ_REF, on as onK, founderOnly, spend, news, mio, front, budgetFree } from './firmstrat.js';

const KEY = 'firmEsg', LABEL = 'Das Verantwortungs-Rating';
export const on = (F) => onK(F, KEY);

// Krisen zum Rating (gleiche Regeln wie alle Krisen in firmrules.js: genau eine Option bei verpasster Frist)
Object.assign(R.CRISES, {
  umwelt: {
    title: 'Umweltschaden', pub: true, text: 'An einem Standort sind Schadstoffe ausgetreten; Anwohner und Behörden verlangen Aufklärung.',
    options: [
      { id: 'sanieren', label: 'Sofort sanieren und offenlegen', short: 'teuer, das Vertrauen bleibt', cost: 0.3, later: { p: 1, rep: 3, brand: 2 } },
      { id: 'minimal', label: 'Nur das Nötigste tun', short: 'günstiger, Ärger möglich', cost: 0.1, later: { p: 0.4, cost: 0.35, brand: -6 } },
      { id: 'bestreiten', label: 'Verantwortung bestreiten', short: 'kostet nichts – solange es nicht herauskommt', cost: 0, later: { p: 0.6, cost: 0.7, brand: -12, rep: -10 }, worst: true },
    ],
  },
  unfall: {
    title: 'Arbeitsunfall', pub: true, text: 'Bei einem Arbeitsunfall wurden mehrere Beschäftigte verletzt; die Gewerbeaufsicht ermittelt.',
    options: [
      { id: 'aufklaeren', label: 'Aufklären und Schutz nachrüsten', short: 'kostet, die Belegschaft sieht es', cost: 0.15, later: { p: 1, mood: 6 } },
      { id: 'versicherung', label: 'Über die Versicherung regeln', short: 'günstig, die Stimmung leidet', cost: 0.05, later: { p: 0.5, mood: -6 } },
      { id: 'schweigen', label: 'Intern halten', short: 'kostet nichts – kommt es heraus, wird es teuer', cost: 0, later: { p: 0.6, cost: 0.3, mood: -12, rep: -8 }, worst: true },
    ],
  },
});
const OWN_CRISES = new Set(['umwelt', 'unfall']);

export const ESG = {
  letters: [[75, 'A'], [60, 'B'], [45, 'C'], [30, 'D'], [-Infinity, 'E']],
  /** nachhaltiger Umbau: Kosten in Quartalsgewinnen, Punkte im Energieteil, Ertrag später (zwei Quartale) */
  umbau: { klein: { label: 'kleiner Umbau', k: 0.15, pts: 5 }, gross: { label: 'großer Umbau', k: 0.4, pts: 12 } },
  payQ: 2, payK: 0.85, greenDecay: 0.9, greenCap: 40,
  penDecay: 0.75, credMax: 100,
  /** Faktor auf Förderprogramme (0 = kein Zugang) */
  subsidy: { A: 1.15, B: 1.05, C: 1, D: 0.85, E: 0 },
  /** Grünfonds: Stärke des gestreckten Auftrags je Firmenmonat */
  fund: { A: 0.35, B: 0.2, sell: 0.35 },
  boycottK: { consumer: 0.03, other: 0.015 },
  gapExpose: 10, claimQ: 2, auditP: 0.15,
};
export const letterOf = (score) => ESG.letters.find(([m]) => score >= m)[1];

/** Zustand an der Firma (ältere Firmen ziehen nach; Startwert = heutiges Ziel, damit kein Sprung entsteht) */
export function ensure(pf, F = null) {
  if (!pf.esg) {
    pf.esg = { score: 50, green: 0, pen: 0, cred: 70, hist: [], pay: [], claim: null, umbauQ: -1, reportQ: -1, seen: null, crisisKey: null, boyQ: -1, fundM: null, exposed: 0 };
    if (F) { try { pf.esg.score = Math.round(target(F, pf).total); } catch { /* ohne Zahlen: 50 */ } }
  }
  pf.esg.pay ??= []; pf.esg.hist ??= [];
  return pf.esg;
}

/** Ziel des Ratings mit Bestandteilen (Erklärung in der Oberfläche) */
export function target(F, pf) {
  const e = pf.esg ?? { green: 0, pen: 0 };
  const need = R.ENERGY[pf.sector]?.need ?? 0.06;
  const hedged = (pf.hedges ?? []).some((h) => ['strom', 'gas', 'oel'].includes(h.inst));
  const energy = -80 * need + 0.9 * (e.green ?? 0) + (hedged ? 3 : 0);
  const st = pf.staff ?? { mood: 60, wage: 'markt' };
  const lab = pf.labor ?? {};
  const staff = clamp((st.mood - 60) * 0.35, -14, 12) + (st.wage === 'hoch' ? 3 : st.wage === 'niedrig' ? -5 : 0) - 40 * Math.max(0, (lab.turnover ?? 0.08) - 0.1);
  const pen = e.pen ?? 0;
  const parts = [
    { k: 'energie', label: 'Energie und Umbau', v: r2(energy) },
    { k: 'personal', label: 'Belegschaft', v: r2(staff) },
    { k: 'krisen', label: 'Krisen, Tarifrunde, Glaubwürdigkeit', v: r2(pen) },
  ];
  // Lieferkette Stufe 2: Transport-CO₂ gegenüber den Standardwegen der Branche (nur mit angelegter Logistik)
  const tr = Number(F?.cfg?.firmScStage ?? 0) >= 2 && pf.sc?.lplan?.co2Ratio != null && (pf.sc.lplan.w?.out ?? 0) > 0 ? r2(SR.esgTransport(pf.sc.lplan.co2Ratio, Number(F.cfg.firmScEsgK ?? 6))) : 0;
  if (tr) parts.push({ k: 'transport', label: 'Transport (CO₂ der Wege)', v: tr });
  return { total: clamp(50 + energy + staff + pen + tr, 0, 100), parts };
}
/** Strafpunkte bzw. Pluspunkte (klingen je Quartal ab) */
export function addPen(pf, v) { ensure(pf); pf.esg.pen = r2(clamp((pf.esg.pen ?? 0) + v, -40, 20)); }

// ====================================================================== Aktionen
/** Spieleraktion: op umbau (size klein|gross) | bericht (tone sachlich|offensiv) */
export function act(F, p, o = {}) {
  const { pf, s } = founderOnly(F, p, KEY, LABEL);
  ensure(pf, F);
  const op = String(o.op ?? '');
  if (op === 'umbau') umbau(F, pf, s, String(o.size ?? ''), o);
  else if (op === 'bericht') report(F, pf, s, String(o.tone ?? ''));
  else throw new Error('Unbekannte Aktion');
  F.touch();
  return F.view(p);
}
function umbau(F, pf, s, size, o) {
  const U = ESG.umbau[size];
  if (!U) throw new Error('Bitte „kleiner“ oder „großer Umbau“ wählen');
  if (pf.esg.umbauQ === pf.reports) throw new Error('Höchstens ein Umbau je Quartal');
  const E = C.qE(s);
  const real = Math.round(U.k * E);
  spend(F, pf, s, real, 'verantwortung', o, U.label);
  const sk = clamp(0.6 + 5 * (R.ENERGY[pf.sector]?.need ?? 0.06), 0.6, 1.4);
  pf.esg.pay.push({ due: pf.reports + ESG.payQ, k: Math.round((ESG.payK * U.k * sk / VQ_REF) * 1e6) / 1e6, label: U.label });
  pf.esg.green = r2(Math.min(ESG.greenCap, (pf.esg.green ?? 0) + U.pts * (1 - (pf.esg.green ?? 0) / ESG.greenCap)));
  pf.esg.umbauQ = pf.reports;
  F.logDecision(pf, { kind: 'esg', text: `Nachhaltiger Umbau (${U.label}): ${mio(real)} – Energiekosten sinken in etwa ${ESG.payQ} Quartalen` });
}
function report(F, pf, s, tone) {
  if (!['sachlich', 'offensiv'].includes(tone)) throw new Error('Bitte einen Ton wählen');
  if (pf.esg.reportQ === pf.reports) throw new Error('Höchstens ein Nachhaltigkeitsbericht je Quartal');
  pf.esg.reportQ = pf.reports;
  const L = letterOf(pf.esg.score);
  const consumer = R.CONSUMER_FACING.has(pf.sector);
  if (tone === 'offensiv') {
    const gap = Math.max(0, 75 - pf.esg.score);
    pf.esg.claim = { day: F.g.day, report: pf.reports, gap: Math.round(gap) };
    if (consumer && pf.brand) pf.brand.value = clamp(pf.brand.value + 3, 0, 100);
    news(F, pf, `${pf.name} nennt sich in ihrem Nachhaltigkeitsbericht „Vorreiter für Klima und Belegschaft“`, 0, { short: 'Nachhaltigkeitsbericht' });
    F.logDecision(pf, { kind: 'esg', text: `Nachhaltigkeitsbericht offensiv (Rating ${L})` });
  } else {
    pf.esg.claim = null;
    pf.esg.cred = clamp((pf.esg.cred ?? 70) + 5, 0, ESG.credMax);
    if (consumer && pf.brand && pf.esg.score >= 60) pf.brand.value = clamp(pf.brand.value + 1, 0, 100);
    news(F, pf, `${pf.name} legt einen nüchternen Nachhaltigkeitsbericht vor (Verantwortungs-Rating ${L})`, 0, { short: 'Nachhaltigkeitsbericht' });
    F.logDecision(pf, { kind: 'esg', text: `Nachhaltigkeitsbericht sachlich (Rating ${L})` });
  }
}
const claimOn = (pf) => !!pf.esg?.claim && pf.reports - pf.esg.claim.report < ESG.claimQ;
/** Behauptung trifft auf Wirklichkeit: Greenwashing aufgedeckt */
function expose(F, pf, why) {
  const e = pf.esg;
  const gap = e.claim?.gap ?? 0;
  e.claim = null;
  e.exposed = (e.exposed ?? 0) + 1;
  e.cred = clamp((e.cred ?? 70) - 30, 0, ESG.credMax);
  addPen(pf, -10);
  e.score = r2(clamp(e.score - 6, 0, 100));
  pf.rep = clamp((pf.rep ?? 60) - 8, 0, 100);
  if (pf.brand) pf.brand.value = clamp(pf.brand.value - 8, 0, 100);
  const t = `Greenwashing-Vorwurf gegen ${pf.name}: ${why}`;
  const n = news(F, pf, t, -0.1, { source: 'Börsenzeitung', chronicle: 'warning', short: 'Greenwashing-Vorwurf' });
  try { A.paper(F, pf, 'verantwortung', { headline: t, rating: letterOf(e.score), luecke: `${gap} Punkte` }, n); } catch (err) { console.warn('[firma/ki]', err.message); }
  F.tell(pf, `Greenwashing aufgedeckt: ${pf.name}`, `${why}. Ansehen −8, Marke −8, Glaubwürdigkeit der Nachhaltigkeitsangaben −30, das Verantwortungs-Rating sinkt.`);
  F.adminNote(`${pf.name}: Greenwashing aufgedeckt (${why})`, pf.id);
}

// ====================================================================== Takt
/** täglich je Firma: Krisen beobachten (Aufdeckung, Reaktion), Boykott je Firmenmonat */
export function day(F, pf, s) {
  if (!on(F)) return;
  const e = ensure(pf, F);
  // neue Krise: Behauptung prüfen
  if (pf.crisis && e.seen !== pf.crisis.id) {
    e.seen = pf.crisis.id;
    const Cx = R.CRISES[pf.crisis.kind];
    if (Cx?.pub && claimOn(pf) && (e.claim?.gap ?? 0) >= ESG.gapExpose) expose(F, pf, `Während die Firma sich als Vorreiter darstellt, meldet sie: ${Cx.title}`);
  }
  // Reaktion auf eine Krise: schlechteste Antwort kostet Punkte, verantwortliche Antwort bringt welche
  const c = pf.crises?.[0];
  const ck = c ? `${c.day}-${c.kind}` : null;
  if (ck && ck !== e.crisisKey) {
    if (e.crisisKey != null || F.g.day - c.day <= 1) {
      const opt = R.CRISES[c.kind]?.options?.find((o) => o.label === c.choice);
      if (opt?.worst) addPen(pf, OWN_CRISES.has(c.kind) ? -8 : c.pub ? -5 : -2);
      else if (OWN_CRISES.has(c.kind) && opt === R.CRISES[c.kind].options[0]) addPen(pf, 2);
    }
    e.crisisKey = ck;
  }
  // Boykott bei E (je Firmenmonat höchstens eine Prüfung, je Quartal höchstens ein Boykott)
  const mk = R.monthKey(pf, F.g.day, F.cfg.quarterDays ?? 21);
  if (e.boyM !== mk) {
    e.boyM = mk;
    if (letterOf(e.score) === 'E' && e.boyQ !== pf.reports && s?.fund) {
      const p = boycottP(F, pf);
      if (p > 0 && Math.random() < p) boycott(F, pf, s);
    }
  }
}
/** Boykott-Risiko je Firmenmonat */
export function boycottP(F, pf) {
  if (letterOf(pf.esg?.score ?? 50) !== 'E') return 0;
  const climate = F.g.pop?.on ? F.g.pop.climateNow() : 0;
  const base = F.cfg.firmEsgBoycott ?? 0.3;
  return clamp(base * (1 + Math.max(0, -climate) * 2) * (claimOn(pf) ? 0.5 : 1) * (R.CONSUMER_FACING.has(pf.sector) ? 1 : 0.5), 0, 0.9);
}
function boycott(F, pf, s) {
  const k = R.CONSUMER_FACING.has(pf.sector) ? ESG.boycottK.consumer : ESG.boycottK.other;
  C.mut(F, pf, s, () => C.level(s, -k), 'verantwortung');
  pf.tmpF = (pf.tmpF ?? 1) * (1 - k);   // mit dem nächsten Quartalsbericht vorbei (firm.js #afterReport)
  pf.esg.boyQ = pf.reports;
  pf.esg.boycotts = (pf.esg.boycotts ?? 0) + 1;
  const title = `Boykottaufruf gegen ${pf.name}: Verbraucher und Initiativen werfen der Firma Raubbau an Umwelt und Belegschaft vor`;
  news(F, pf, title, -0.1, { source: 'Wiborien Aktuell', chronicle: 'warning', short: 'Boykottaufruf' });
  try { F.g.pop?.scandal?.({ title, groups: { jung: -0.03, arbeit: -0.01 }, sector: pf.sector, label: 'Boykott' }); } catch (err) { console.warn('[firma/boykott]', err.message); }
  F.tell(pf, `Boykott gegen ${pf.name}`, `Verantwortungs-Rating E: Ein Boykott kostet bis zum nächsten Quartalsbericht etwa ${Math.round(k * 1000) / 10} % des Gewinns. Besser werden Belegschaft, Energie und der Umgang mit Krisen.`);
}

/** Quartalsbericht: Umbau zahlt sich aus, Punkte klingen ab, Rating läuft aufs Ziel zu, eigene Krisen */
export function quarter(F, pf, s) {
  if (!on(F)) return;
  const e = ensure(pf, F);
  const due = e.pay.filter((x) => x.due <= pf.reports);
  e.pay = e.pay.filter((x) => x.due > pf.reports);
  for (const x of due) C.mut(F, pf, s, () => C.level(s, x.k), 'verantwortung');
  if (due.length) F.tell(pf, 'Nachhaltiger Umbau zahlt sich aus', `Energiekosten sinken dauerhaft: Gewinnniveau +${(due.reduce((a, x) => a + x.k, 0) * 100).toLocaleString('de-DE', { maximumFractionDigits: 2 })} %.`);
  e.green = r2((e.green ?? 0) * ESG.greenDecay);
  e.pen = r2((e.pen ?? 0) * ESG.penDecay);
  e.cred = clamp((e.cred ?? 70) + 3, 0, ESG.credMax);
  // Prüfung der Verbraucherzentrale bei großer Lücke zwischen Bericht und Rating
  if (claimOn(pf) && (e.claim.gap ?? 0) >= ESG.gapExpose && Math.random() < ESG.auditP * (e.claim.gap / 20)) expose(F, pf, 'Die Verbraucherzentrale Wiborien hat die Angaben im Nachhaltigkeitsbericht geprüft – sie halten nicht');
  else if (e.claim && !claimOn(pf)) e.claim = null;
  const old = letterOf(e.score);
  const t = target(F, pf).total;
  e.score = r2(clamp(e.score + (F.cfg.firmEsgSpeed ?? 0.35) * (t - e.score), 0, 100));
  const L = letterOf(e.score);
  e.hist = front(e.hist, { r: pf.reports, day: F.g.day, score: Math.round(e.score), letter: L }, 8);
  if (L !== old) {
    const up = L < old;
    F.tell(pf, `Verantwortungs-Rating ${up ? 'steigt' : 'sinkt'}: ${old} → ${L}`, up ? 'Die Taten der letzten Quartale zeigen Wirkung.' : 'Energie, Belegschaft oder Krisen ziehen das Rating nach unten.');
    if (pf.status === 'listed') news(F, pf, `Verantwortungs-Rating der ${pf.name}: ${old} → ${L}`, 0, { source: 'Ratingagentur Grünwert', short: `Verantwortungs-Rating ${L}` });
  }
  if (L === 'A' && R.CONSUMER_FACING.has(pf.sector) && pf.brand) pf.brand.value = clamp(pf.brand.value + 1, 0, 100);
  // eigene Krisen: Umweltschaden (Energiebedarf) und Arbeitsunfall (Stimmung); seltener bei gutem Rating
  const rate = (F.cfg.firmCrisisRate ?? 0.5) / 0.5 * (F.cfg.firmEsgCrisis ?? 0.08);
  if (!pf.crisis && rate > 0) {
    const need = R.ENERGY[pf.sector]?.need ?? 0.06;
    const k = e.score < 45 ? 1.5 : e.score >= 75 ? 0.5 : 1;
    if (Math.random() < rate * k * clamp(0.5 + 6 * need, 0.5, 1.4)) C.openCrisis(F, pf, 'umwelt');
    else if (Math.random() < rate * k * ((pf.staff?.mood ?? 60) < 45 ? 1.4 : 0.8)) C.openCrisis(F, pf, 'unfall');
  }
}

/** täglich über alle Firmen: Grünfonds Waldmark (je Firmenmonat ein gestreckter Auftrag über das Orderbuch) */
export function dayAll(F) {
  if (!on(F) || F.cfg.firmEsgFund === false) return;
  const g = F.g;
  F.plus.green ??= { hold: {}, log: [] };
  const G = F.plus.green;
  for (const pf of F.active()) {
    if (pf.status !== 'listed' || !pf.esg) continue;
    const s = g.stocks.get(pf.symbol);
    if (!s || s.delisted || !(s.last > 0)) continue;
    const mk = R.monthKey(pf, g.day, F.cfg.quarterDays ?? 21);
    if (pf.esg.fundM === mk || s.instJob) continue;
    pf.esg.fundM = mk;
    const L = letterOf(pf.esg.score);
    const hold = G.hold[pf.symbol] ?? 0;
    const cap = Math.floor(s.shares * (F.cfg.firmEsgFundCap ?? 3) / 100);
    let side = null, q = 0;
    if ((L === 'A' || L === 'B') && hold < cap) {
      startInstitutional(s, 'buy', ESG.fund[L]);
      q = Math.min(s.instJob.total, cap - hold); side = 'buy';
    } else if ((L === 'D' || L === 'E') && hold > 0) {
      startInstitutional(s, 'sell', ESG.fund.sell);
      q = Math.min(s.instJob.total, hold); side = 'sell';
    }
    if (!side) continue;
    if (q <= 0) { s.instJob = null; continue; }
    s.instJob.total = s.instJob.remaining = q;
    G.hold[pf.symbol] = Math.max(0, hold + (side === 'buy' ? q : -q));
    if (!G.hold[pf.symbol]) delete G.hold[pf.symbol];
    G.log = front(G.log, { day: g.day, symbol: pf.symbol, side, qty: q, letter: L }, 30);
    F.touch();
  }
}
/** Firma beendet: Bestand des Grünfonds verfällt (die Aktie ist nicht mehr handelbar) */
export function onClose(F, pf) { if (F.plus?.green?.hold) delete F.plus.green.hold[pf.symbol]; }
export function shiftDays(pf, d) {
  const e = pf.esg;
  if (!e) return;
  if (e.claim && Number.isFinite(e.claim.day)) e.claim.day += d;
  for (const x of e.hist ?? []) if (Number.isFinite(x.day)) x.day += d;
  if (e.crisisKey) { const [a, ...b] = String(e.crisisKey).split('-'); if (Number.isFinite(Number(a))) e.crisisKey = `${Number(a) + d}-${b.join('-')}`; }
}

// ====================================================================== Wirkung an anderen Stellen
/** Förderprogramme: Faktor auf den Betrag (0 = kein Zugang) */
export function subsidyK(F, pf) {
  if (!on(F)) return 1;
  return ESG.subsidy[letterOf(ensure(pf, F).score)] ?? 1;
}
/** Bewerberliste des Firmenmonats (firmdepth.cands): A zieht stärkere und günstigere Bewerber an, D/E schwächere */
export function adjustCands(F, pf, list) {
  if (!F || !on(F) || !pf.esg) return list;
  const L = letterOf(pf.esg.score);
  if (L === 'B' || L === 'C') return list;
  const roles = [...new Set(list.map((c) => c.role))];
  for (const role of roles) {
    const rs = list.filter((c) => c.role === role);
    if (!rs.length) continue;
    if (L === 'A') {
      const w = rs.reduce((a, c) => (c.str < a.str ? c : a), rs[0]);
      w.str = Math.min(3, w.str + 1);
      for (const c of rs) c.salK = Math.round((c.salK - 0.03) * 100) / 100;
    } else {
      const b = rs.reduce((a, c) => (c.str > a.str ? c : a), rs[0]);
      b.str = Math.max(1, b.str - 1);
      if (L === 'E') for (const c of rs) c.salK = Math.round((c.salK + 0.08) * 100) / 100;
    }
  }
  return list;
}

// ====================================================================== Ansichten
export function view(F, pf, s) {
  const e = ensure(pf, F);
  const E = C.qE(s);
  const t = target(F, pf);
  const L = letterOf(e.score);
  const climate = F.g.pop?.on ? F.g.pop.climateNow() : 0;
  const hold = F.plus?.green?.hold?.[pf.symbol] ?? 0;
  return {
    on: on(F), score: Math.round(e.score), letter: L, target: Math.round(t.total), targetLetter: letterOf(t.total), parts: t.parts,
    speed: F.cfg.firmEsgSpeed ?? 0.35, hist: e.hist, green: Math.round(e.green ?? 0), cred: Math.round(e.cred ?? 70), exposed: e.exposed ?? 0,
    claim: claimOn(pf) ? { gap: e.claim.gap, report: e.claim.report } : null, pay: e.pay.map((x) => ({ due: x.due, k: x.k, label: x.label })),
    umbau: Object.entries(ESG.umbau).map(([id, u]) => ({ id, label: u.label, cost: Math.round(u.k * E), pts: u.pts })), umbauDone: e.umbauQ === pf.reports, reportDone: e.reportQ === pf.reports,
    subsidyK: ESG.subsidy[L], boycottP: r2(boycottP(F, pf)), boycotts: e.boycotts ?? 0,
    image: r2(clamp(climate + (e.score - 50) / 60, -1, 1)),
    fund: pf.status === 'listed' && F.cfg.firmEsgFund !== false ? { pct: hold && F.stockOf(pf)?.shares ? hold / F.stockOf(pf).shares : 0, side: L === 'A' || L === 'B' ? 'kauft' : L === 'D' || L === 'E' ? (hold ? 'verkauft' : 'meidet') : 'hält' } : null,
  };
}
export function publicView(F, pf) {
  if (!on(F) || !pf.esg) return null;
  const e = pf.esg;
  const L = letterOf(e.score);
  return { letter: L, score: Math.round(e.score), hist: (e.hist ?? []).slice(0, 6).map((x) => ({ r: x.r, letter: x.letter })), claim: claimOn(pf) ? 'Vorreiter (Selbstauskunft)' : null, cred: Math.round(e.cred ?? 70), exposed: e.exposed ?? 0, boycotts: e.boycotts ?? 0,
    fund: pf.status === 'listed' && F.cfg.firmEsgFund !== false ? (L === 'A' || L === 'B' ? 'Grünfonds Waldmark kauft' : (F.plus?.green?.hold?.[pf.symbol] ? 'Grünfonds Waldmark baut ab' : null)) : null };
}
export function adminRow(pf) { return pf.esg ? { esg: `${letterOf(pf.esg.score)} (${Math.round(pf.esg.score)})`, esgGreen: Math.round(pf.esg.green ?? 0), esgExposed: pf.esg.exposed ?? 0 } : {}; }

// ====================================================================== Bots
/** Strategien: gruenbauer (Umbau je Quartal, sachlich), greenwash (nie Umbau, immer offensiv), sonst gelegentlich klein */
export function botAct(F, pf, p, strat, tryDo, s) {
  if (!on(F) || (pf.reports ?? 0) < 1) return;
  const e = ensure(pf, F);
  const free = budgetFree(F, pf, s);
  const E = C.qE(s);
  if (strat === 'greenwash') {
    if (e.reportQ !== pf.reports) tryDo('esg-report', () => act(F, p, { op: 'bericht', tone: 'offensiv' }));
    return;
  }
  if (strat === 'gruenbauer') {
    if (e.umbauQ !== pf.reports && free >= ESG.umbau.gross.k * E) tryDo('esg-umbau', () => act(F, p, { op: 'umbau', size: 'gross' }));
    if (e.reportQ !== pf.reports) tryDo('esg-report', () => act(F, p, { op: 'bericht', tone: 'sachlich' }));
    return;
  }
  // übrige Strategien und Rivalen: kleiner Umbau, wenn das Rating unter C fällt und Budget frei ist; sachlicher Bericht
  if (e.score >= 45) return;
  if (e.umbauQ !== pf.reports && free >= ESG.umbau.klein.k * E * 2 && pf.reports % 2 === 0) tryDo('esg-umbau', () => act(F, p, { op: 'umbau', size: 'klein' }));
}
