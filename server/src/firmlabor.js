// Spielerfirmen: Betriebsrat und Tarifrunde (einmal im Jahr, ersetzt die frühere Krise „Tarifrunde“ aus firmops.js,
// solange cfg.firmLabor an ist).
//
// Forderung der Gewerkschaft: 2 % + 0,8 × (Inflation − 2) + Stimmung der Beschäftigten im Land + Gewinnentwicklung
// (+ Aufschlag bei schlechter Stimmung im Betrieb), 1,5 bis 9 %. „Neutral“ ist ein Abschluss in Höhe der Inflation
// (1–5 %) – das steckt schon in den Zahlen. Jeder Prozentpunkt darüber senkt das Gewinnniveau um cfg.firmLaborCostK %.
//
// Ablauf: Angebot (annehmen / Kompromiss / hart bleiben). Lehnt die Gewerkschaft ab, folgt ein Warnstreik (kleine
// Kosten), danach nachbessern, Schlichtung (bindend, Gebühr) oder weiter hart (Streik). Ein Streik kostet Produktion:
// notiert über die wahre Erwartung des Quartals (wie eine Insiderinformation, ab cfg.firmLaborAdhoc mit Pflicht zur
// Ad-hoc-Meldung), vor dem Börsengang direkt in der Kasse; Projekte verzögern sich (Krisenmechanik firmops.js).
// Verpasste Frist: Zwangsschlichtung mit Gebühr. Ergebnis wirkt auf Stimmung, Fluktuation und das Verantwortungs-Rating.
import * as C from './firmops.js';
import * as A from './firmai.js';
import * as ESG from './firmesg.js';
import { clamp, r2, rnd, uid } from './util.js';
import { on as onK, founderOnly, news, mio, qdOf, front, seeded, spend } from './firmstrat.js';
import * as R from './firmrules.js';   // Paket 5: Personalplan, Weiterbildung, Mitbestimmung, Geschäftsordnung (Tarif)
import * as Z from './firmzahl.js';   // Beschäftigte und Lohnsumme laut Hauptbuch

const KEY = 'firmLabor', LABEL = 'Die Tarifrunde';
export const on = (F) => onK(F, KEY);

export const LAB = {
  min: 1.5, max: 9, warnK: 0.04, feeK: 0.03, forceFeeK: 0.05,
  strike: [0.08, 0.3],          // Produktionsausfall in Quartalsgewinnen
  turnoverBase: 0.08,
};
const OFFERS = {
  annehmen: { label: 'Forderung annehmen', short: 'Ruhe im Betrieb, teuerster Abschluss' },
  kompromiss: { label: 'Kompromiss anbieten', short: 'Mitte zwischen Forderung und Inflation – meist angenommen' },
  hart: { label: 'Hart bleiben', short: 'Abschluss unter der Inflation – Warnstreik wahrscheinlich' },
};
const STAGE2 = {
  nachbessern: { label: 'Nachbessern', short: 'nah an der Forderung, sofort Einigung' },
  schlichtung: { label: 'Schlichtung', short: 'bindender Spruch zwischen Angebot und Forderung, kleine Gebühr' },
  hart: { label: 'Weiter hart bleiben', short: 'die Gewerkschaft ruft zum Streik auf' },
};

/** Zustand an der Firma (ältere Firmen: erste Runde verteilt im nächsten Jahr) */
export function ensure(F, pf) {
  if (!pf.labor) {
    const qd = qdOf(F), g = F.g;
    const first = (pf.foundedDay ?? g.day) + 4 * qd;
    const r = seeded(`${pf.id}:tarif`)();
    pf.labor = { next: first > g.day ? first : g.day + Math.round(qd * (0.5 + 3 * r)), trust: 55, round: null, hist: [], turnover: LAB.turnoverBase, moodAdj: 0, last: null, strikes: 0 };
  }
  pf.labor.hist ??= [];
  return pf.labor;
}
const inflNow = (F) => { const v = Number(F.g.econ?.publicMacro?.()?.inflation); return Number.isFinite(v) ? v : 2; };
/** Forderung der Gewerkschaft mit Bestandteilen (Prozent) */
export function demandOf(F, pf, s) {
  const infl = inflNow(F);
  const popW = F.g.pop?.on ? F.g.pop.mood?.arbeit ?? 0 : 0;
  const qs = s?.fund?.quarters ?? [];
  const a = qs.at(-1)?.eps, b = qs.at(-5)?.eps ?? qs[0]?.eps;
  const trend = Number.isFinite(a) && Number.isFinite(b) && Math.abs(b) > 1e-9 ? clamp((a - b) / Math.abs(b), -0.5, 0.5) : 0;
  const mood = pf.staff?.mood ?? 60;
  const parts = [
    { k: 'basis', label: 'Grundforderung', v: 2 },
    { k: 'inflation', label: `Inflation ${r2(infl).toLocaleString('de-DE')} %`, v: r2(0.8 * (infl - 2)) },
    { k: 'land', label: 'Stimmung der Beschäftigten im Land', v: r2(-1.5 * popW) },
    { k: 'gewinn', label: 'Gewinnentwicklung der Firma', v: r2(2 * trend) },
    { k: 'betrieb', label: 'Stimmung im Betrieb', v: mood < 45 ? 0.8 : 0 },
  ];
  const demand = Math.round(clamp(parts.reduce((x, y) => x + y.v, 0), LAB.min, LAB.max) * 10) / 10;
  const neutral = Math.round(clamp(infl, 1, 5) * 10) / 10;
  return { demand, neutral, infl: r2(infl), parts };
}
const costK = (F) => F.cfg.firmLaborCostK ?? 0.5;
/** Gewinnniveau-Wirkung eines Abschlusses w (Prozent) */
export const levelOf = (F, w, neutral) => -costK(F) * (w - neutral) / 100;
/** Annahme-Wahrscheinlichkeit eines Angebots */
export function acceptP(pf, kind, demand, neutral) {
  const L = pf.labor ?? { trust: 55 }, mood = pf.staff?.mood ?? 60;
  if (kind === 'annehmen') return 1;
  if (kind === 'kompromiss') return r2(clamp(0.6 + (L.trust - 50) / 200 + (mood - 50) / 250 - Math.max(0, demand - neutral) / 25, 0.2, 0.92));
  return r2(clamp(0.12 + (L.trust - 50) / 300, 0.03, 0.3));
}
const offerW = (kind, demand, neutral) => Math.round((kind === 'annehmen' ? demand : kind === 'kompromiss' ? (demand + neutral) / 2 : Math.max(0.5, neutral - 0.5)) * 10) / 10;

// ====================================================================== Ablauf
function open(F, pf, s) {
  const g = F.g;
  const d = demandOf(F, pf, s);
  const days = Math.max(2, Math.round(F.cfg.firmLaborDays ?? 5));
  pf.labor.round = { id: uid(3), day: g.day, due: g.day + days, demand: d.demand, neutral: d.neutral, infl: d.infl, parts: d.parts, stage: 'offen', offer: null, story: null };
  try { A.union(F, pf, pf.labor.round); } catch (e) { console.warn('[firma/ki]', e.message); }
  F.tell(pf, `Tarifrunde ${pf.name}: Gewerkschaft fordert ${fmtP(d.demand)}`, `Inflation ${fmtP(d.infl)} – ein Abschluss in dieser Höhe steckt schon in den Zahlen. Jeder Punkt darüber kostet dauerhaft Marge. Antwort bis Handelstag ${pf.labor.round.due}, sonst entscheidet eine Zwangsschlichtung.`);
  if (pf.status === 'listed') news(F, pf, `Tarifrunde bei ${pf.name}: Die Gewerkschaft fordert ${fmtP(d.demand)} mehr Lohn`, 0, { source: 'Wiborien Aktuell', short: 'Tarifrunde eröffnet' });
  F.touch();
}
const fmtP = (x) => `${Number(x).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;

/** Spieleraktion: op angebot (choice annehmen|kompromiss|hart) bzw. weiter (choice nachbessern|schlichtung|hart) */
export function act(F, p, o = {}) {
  const { pf, s } = founderOnly(F, p, KEY, LABEL);
  ensure(F, pf);
  const r = pf.labor.round;
  if (!r) throw new Error('Gerade läuft keine Tarifrunde');
  const choice = String(o.choice ?? '');
  if (r.stage === 'offen') {
    if (!OFFERS[choice]) throw new Error('Bitte ein Angebot wählen');
    offer(F, pf, s, choice);
  } else {
    if (!STAGE2[choice]) throw new Error('Bitte nachbessern, schlichten oder hart bleiben');
    second(F, pf, s, choice);
  }
  F.touch();
  return F.view(p);
}
function offer(F, pf, s, kind) {
  const r = pf.labor.round;
  const w = offerW(kind, r.demand, r.neutral);
  const pAcc = acceptP(pf, kind, r.demand, r.neutral);
  F.logDecision(pf, { kind: 'tarif', text: `Tarifrunde: ${OFFERS[kind].label} (${fmtP(w)}, Forderung ${fmtP(r.demand)})` });
  if (Math.random() < pAcc) { settle(F, pf, s, w, kind === 'hart' ? 'hart' : 'einigung'); return; }
  // abgelehnt: Warnstreik, zweite Runde
  const cost = LAB.warnK * C.qE(s);
  C.mut(F, pf, s, () => C.book(F, pf, s, -cost), 'tarif');
  r.stage = 'warnstreik'; r.offer = w; r.due = F.g.day + Math.max(2, Math.round(F.cfg.firmLaborDays ?? 5));
  pf.labor.trust = clamp(pf.labor.trust - (kind === 'hart' ? 8 : 3), 0, 100);
  if (pf.status === 'listed') news(F, pf, `Warnstreik bei ${pf.name}: Gewerkschaft lehnt ${fmtP(w)} ab`, 0, { source: 'Wiborien Aktuell', short: 'Warnstreik' });
  F.tell(pf, `Warnstreik in der Tarifrunde ${pf.name}`, `Die Gewerkschaft lehnt ${fmtP(w)} ab und legt die Arbeit für einen Tag nieder (Kosten etwa ${mio(cost)}). Jetzt: nachbessern, Schlichtung oder weiter hart bleiben – bis Handelstag ${r.due}.`);
}
function second(F, pf, s, kind) {
  const r = pf.labor.round;
  F.logDecision(pf, { kind: 'tarif', text: `Tarifrunde nach dem Warnstreik: ${STAGE2[kind].label}` });
  if (kind === 'nachbessern') { pf.labor.trust = clamp(pf.labor.trust + 2, 0, 100); settle(F, pf, s, Math.round((0.7 * r.demand + 0.3 * r.neutral) * 10) / 10, 'einigung'); return; }
  if (kind === 'schlichtung') { arbitrate(F, pf, s, LAB.feeK, false); return; }
  if (Math.random() < 0.15) { settle(F, pf, s, r.offer, 'hart'); return; }   // die Gewerkschaft knickt ein
  strike(F, pf, s);
}
function arbitrate(F, pf, s, feeK, forced) {
  const r = pf.labor.round;
  const lo = Math.min(r.offer ?? r.neutral, r.demand), hi = r.demand;
  const w = Math.round(clamp((lo + hi) / 2 + rnd(-0.2, 0.2), lo, hi) * 10) / 10;
  const fee = feeK * C.qE(s);
  C.mut(F, pf, s, () => C.book(F, pf, s, -fee), 'tarif');
  if (forced) pf.labor.trust = clamp(pf.labor.trust - 5, 0, 100);
  settle(F, pf, s, w, 'schlichtung', forced ? 'Frist verpasst – Zwangsschlichtung' : null);
}
/** Streik: Produktionsausfall über die wahre Erwartung des Quartals (notiert) bzw. die Kasse (Startup) */
function strike(F, pf, s) {
  const g = F.g, r = pf.labor.round, f = s.fund;
  const x = -r2(rnd(...LAB.strike));
  const days = Math.max(1, Math.round(Math.abs(x) * qdOf(F)));
  if (pf.status === 'listed') {
    f.gbias = (1 + (f.gbias ?? 0)) / (1 + x) - 1;           // nur die Wahrheit ändert sich, der Konsens nicht
    if (Math.abs(x) >= (F.cfg.firmLaborAdhoc ?? 0.06)) pf.inside = [...(pf.inside ?? []), { id: uid(3), day: g.day, report: pf.reports, kind: 'lieferproblem', x, published: false, src: 'streik' }].slice(-6);
  } else C.mut(F, pf, s, () => C.book(F, pf, s, x * C.qE(s)), 'tarif');
  // Projekte verzögern sich, die Stimmung erholt sich nach der Einigung (Krisenfolgen mit dem nächsten Bericht)
  pf.fx = [...(pf.fx ?? []), { due: pf.reports + 1, kind: 'streik', label: 'Streik in der Tarifrunde', p: 1, delay: 1, mood: 4, E: C.qE(s) }];
  pf.staff.strikes = (pf.staff.strikes ?? 0) + 1;
  pf.labor.strikes = (pf.labor.strikes ?? 0) + 1;
  const title = `Streik bei ${pf.name}: Die Tarifrunde ist gescheitert, die Belegschaft legt die Arbeit nieder`;
  news(F, pf, title, -0.1, { source: 'Wiborien Aktuell', chronicle: 'warning', short: 'Streik in der Tarifrunde' });
  try { g.pop?.firmStrike?.({ title, sector: pf.sector }); } catch (e) { console.warn('[firma/streik]', e.message); }
  F.tell(pf, `Streik in der Tarifrunde ${pf.name}`, `Etwa ${days} Handelstage Produktionsausfall – das Quartalsergebnis fällt um etwa ${Math.round(Math.abs(x) * 100)} % geringer aus${pf.status === 'listed' && Math.abs(x) >= (F.cfg.firmLaborAdhoc ?? 0.06) ? '. Das ist eine Insiderinformation: Ad-hoc-Meldung („Lieferprobleme“) nötig, Eigengeschäfte bis dahin gesperrt' : ''}. Projekte verzögern sich.`);
  settle(F, pf, s, Math.round((0.85 * r.demand + 0.15 * (r.offer ?? r.neutral)) * 10) / 10, 'streik', `Streik (${days} Tage)`);
}
/** Abschluss: Gewinnniveau, Stimmung, Vertrauen, Rating */
function settle(F, pf, s, w, how, note = null) {
  const g = F.g, L = pf.labor, r = L.round;
  const k = levelOf(F, w, r.neutral);
  if (k) C.mut(F, pf, s, () => C.level(s, k), 'tarif');
  const dm = (w - r.neutral) * 3 + (how === 'einigung' ? 2 : how === 'streik' ? -4 : how === 'hart' ? -3 : 0);
  pf.staff.mood = Math.round(clamp(pf.staff.mood + dm, 0, 100));
  L.moodAdj = r2(clamp((L.moodAdj ?? 0) + (w - r.neutral) * 2.5, -20, 20));
  L.trust = clamp(L.trust + (how === 'einigung' ? 4 : how === 'hart' ? -8 : how === 'streik' ? -10 : 0), 0, 100);
  ESG.addPen(pf, how === 'streik' ? -6 : how === 'hart' ? -3 : how === 'einigung' && w >= r.neutral ? 1.5 : 0);
  L.last = { w, how, day: g.day, demand: r.demand, neutral: r.neutral };
  L.hist = front(L.hist, { day: g.day, w, how, demand: r.demand, neutral: r.neutral, note }, 6);
  L.next = r.day + 4 * qdOf(F);
  L.round = null;
  const HOW = { einigung: 'Einigung', hart: 'Abschluss zum harten Angebot', schlichtung: 'Schlichterspruch', streik: 'Einigung nach Streik' };
  const text = `${HOW[how]}: Löhne +${fmtP(w)} (Forderung ${fmtP(r.demand)}, Inflation ${fmtP(r.infl)}). Gewinnniveau ${k >= 0 ? '+' : '−'}${Math.abs(k * 100).toLocaleString('de-DE', { maximumFractionDigits: 2 })} %, Stimmung ${dm >= 0 ? '+' : ''}${Math.round(dm)}.`;
  F.tell(pf, `Tarifabschluss ${pf.name}`, `${note ? `${note}. ` : ''}${text}`);
  F.logDecision(pf, { kind: 'tarif', text: `Tarifabschluss ${fmtP(w)} (${HOW[how]})` });
  if (pf.status === 'listed') {
    const n = news(F, pf, `Tarifabschluss bei ${pf.name}: Löhne steigen um ${fmtP(w)}`, 0, { source: 'Wiborien Aktuell', short: `Tarifabschluss ${fmtP(w)}` });
    try { A.paper(F, pf, 'tarif', { headline: n.title, text: `${pf.name} und die Gewerkschaft haben sich geeinigt: ${HOW[how]}, Löhne +${fmtP(w)} bei einer Forderung von ${fmtP(r.demand)}.`, abschluss: fmtP(w), forderung: fmtP(r.demand), wie: HOW[how] }, n); } catch (e) { console.warn('[firma/ki]', e.message); }
  }
}

// ====================================================================== Takt
export function day(F, pf, s) {
  if (!on(F) || !s?.fund) return;
  const L = ensure(F, pf), g = F.g;
  if (!L.round) {
    if (g.day >= L.next && (pf.reports ?? 0) >= 1) open(F, pf, s);
    return;
  }
  const r = L.round;
  if (r.due - g.day === 1) sendDue(F, pf, `t${r.id}${r.stage}`, `Tarifrunde: Frist morgen`, `${pf.name}: Ohne Antwort bis Handelstag ${r.due} entscheidet eine Zwangsschlichtung (Gebühr, weniger Vertrauen beim Betriebsrat).`);
  if (g.day >= r.due) {
    // Paket 5: Geschäftsordnung – die Vorgabe antwortet an Stelle des Vorstands (keine Zwangsschlichtung)
    const style = goOn(F) ? R.goStyle(pf.go, 'tarif') : null;
    const pick = style ? R.GO_TARIF[r.stage === 'offen' ? 'offen' : 'warnstreik']?.[style] : null;
    if (pick) {
      const rep = R.goRep(pf, 'tarif');
      pf.goLog = front(pf.goLog, { day: g.day, cat: 'tarif', title: 'Tarifrunde', choice: (r.stage === 'offen' ? OFFERS : STAGE2)[pick].label, by: rep?.name ?? null }, 8);
      F.logDecision(pf, { kind: 'go', text: `Tarifrunde: Frist verstrichen – nach Geschäftsordnung „${(r.stage === 'offen' ? OFFERS : STAGE2)[pick].label}“${rep ? ` (vertreten durch ${rep.name})` : ''}` });
      if (r.stage === 'offen') offer(F, pf, s, pick); else second(F, pf, s, pick);
      F.touch();
      return;
    }
    if (r.offer == null) r.offer = r.neutral;
    arbitrate(F, pf, s, LAB.forceFeeK, true);
    F.touch();
  }
}
function sendDue(F, pf, key, title, text) {
  pf.dueSent ??= {};
  if (pf.dueSent[key] != null) return;
  pf.dueSent[key] = F.g.day;
  for (const pid of Object.keys(pf.holders ?? {})) F.g.notify(pid, { kind: 'firmdue', title, text, action: { view: 'gruender', area: 'personal/tarif' } });
  F.touch();
}
/** Quartalsbericht: Fluktuation, Einarbeitungskosten, Nachwirkung des Abschlusses auf die Stimmung */
export function quarter(F, pf, s) {
  if (!on(F)) return;
  const L = ensure(F, pf);
  const mood = pf.staff?.mood ?? 60, wage = pf.staff?.wage ?? 'markt';
  const recentStrike = L.last?.how === 'streik' && F.g.day - L.last.day <= 4 * qdOf(F);
  L.turnover = r2(clamp(0.06 + (60 - mood) / 350 + (wage === 'niedrig' ? 0.03 : wage === 'hoch' ? -0.02 : 0) + (recentStrike ? 0.02 : 0) + hrTurn(F, pf), 0.03, 0.3));
  if (L.turnover > 0.1) { const cost = (L.turnover - 0.1) * 1.5 * C.qE(s); C.mut(F, pf, s, () => C.bookRun(F, pf, s, -cost), 'tarif'); }
  if (L.moodAdj) {
    pf.staff.mood = Math.round(clamp(pf.staff.mood + 0.35 * L.moodAdj, 0, 100));
    L.moodAdj = r2(L.moodAdj * 0.8);
    if (Math.abs(L.moodAdj) < 0.3) L.moodAdj = 0;
  }
}
export function shiftDays(pf, d) {
  const L = pf.labor;
  if (!L) return;
  if (Number.isFinite(L.next)) L.next += d;
  if (L.round) for (const k of ['day', 'due']) if (Number.isFinite(L.round[k])) L.round[k] += d;
  if (L.last && Number.isFinite(L.last.day)) L.last.day += d;
  for (const x of L.hist ?? []) if (Number.isFinite(x.day)) x.day += d;
}

// ====================================================================== Paket 5: Personalplan, Weiterbildung, Mitbestimmung
const HR_KEY = 'firmPersonal', HR_LABEL = 'Die Personalplanung';
export const hrOn = (F) => onK(F, HR_KEY);
const goOn = (F) => onK(F, 'firmGo');
export function hrEnsure(pf) {
  pf.hr ??= { plan: 'bedarf', train: 'keine', changed: null, trainPaid: 0, log: [] };
  pf.hr.log ??= [];
  return pf.hr;
}
/** Fluktuation: Verschiebung aus Personalplan und Weiterbildung (Prozentpunkte als Anteil) */
function hrTurn(F, pf) {
  if (!hrOn(F) || !pf.hr) return 0;
  return (R.HR_PLAN[pf.hr.plan]?.turn ?? 0) + (R.HR_TRAIN[pf.hr.train]?.turn ?? 0);
}
/** Stimmung: Zielverschiebung (firmops.quarterStaff) */
export function hrMood(F, pf) {
  if (!hrOn(F) || !pf.hr) return 0;
  return (R.HR_PLAN[pf.hr.plan]?.mood ?? 0) + (R.HR_TRAIN[pf.hr.train]?.mood ?? 0);
}
/** Projektchancen: Weiterbildung verbessert die Qualität (Prozentpunkte je Stufe) */
export function hrDp(F, pf) { return hrOn(F) && pf?.hr ? R.HR_TRAIN[pf.hr.train]?.dp ?? 0 : 0; }
/** Beschäftigte und Lohn: aus dem Hauptbuch (Stufe 4), sonst Schätzung aus den Mitarbeitenden (60 Tsd. € je Kopf und Jahr) */
export function staffNums(F, pf, s) {
  const led = Z.staffCost(F, pf, s);
  if (led?.N > 0) return { N: led.N, lohnQ: led.lohnQ, wage: led.wage, est: false };
  const N = Math.max(0, Math.round(Z.staffOf(F, pf, s) ?? s?.employees ?? 0));
  return { N, lohnQ: N * 15_000, wage: 60_000, est: true };
}
/** Mitbestimmung nach Beschäftigten (Drittelbeteiligung ab 500, paritätisch ab 2.000) */
export function mbNow(F, pf, s) { return R.mbOf(staffNums(F, pf, s).N); }
/** Folgen eines Wechsels des Personalplans: Köpfe, Einmalkosten, Lohnwirkung je Quartal und als Gewinnniveau */
export function hrPlanCost(F, pf, s, to) {
  const hr = hrEnsure(pf), from = hr.plan;
  const st = staffNums(F, pf, s);
  const base = st.N / (R.HR_PLAN[from]?.hc ?? 1);   // Bedarf in Köpfen
  const heads = Math.round(base * ((R.HR_PLAN[to]?.hc ?? 1) - (R.HR_PLAN[from]?.hc ?? 1)));
  const mb = R.mbOf(st.N);
  const once = heads < 0 ? -heads * st.wage * R.HR_SEVER * (mb.emp > 0 ? R.HR_SOZ : 1) : heads * st.wage * R.HR_RAMP;
  const wageQ = st.lohnQ * (R.hrWageK(to) / R.hrWageK(from) - 1);   // > 0: mehr Lohn
  const E = C.qE(s);
  const k = E > 0 ? clamp(-wageQ * (1 - R.KEY_TAX) / E, -0.3, 0.3) : 0;
  return { heads, once: Math.round(once), wageQ: Math.round(wageQ), level: k, N: st.N, soz: heads < 0 && mb.emp > 0 };
}
/** Aktion firmPersonal: Personalplan (op plan) bzw. Weiterbildung (op train), je höchstens einmal im Quartal */
export function hrAct(F, p, o = {}) {
  const { pf, s } = founderOnly(F, p, HR_KEY, HR_LABEL);
  const hr = hrEnsure(pf);
  const op = String(o.op ?? '');
  if (op === 'plan') {
    const to = String(o.plan ?? '');
    if (!R.HR_PLAN[to] || to === hr.plan) throw new Error('Bitte einen anderen Personalplan wählen');
    if (hr.planR === (pf.reports ?? 0)) throw new Error('Der Personalplan ändert sich höchstens einmal je Quartal');
    const c = hrPlanCost(F, pf, s, to);
    if (c.once > 0) spend(F, pf, s, c.once, 'personal', o, c.heads < 0 ? 'Abfindungen' : 'Einarbeitung');
    if (c.level) C.mut(F, pf, s, () => C.level(s, c.level), 'personal');
    if (pf.staff) pf.staff.mood = clamp((pf.staff.mood ?? 60) + (c.heads < 0 ? -4 : c.heads > 0 ? 2 : 0), 0, 100);
    const txt = `Personalplan ${R.HR_PLAN[to].label} (bisher ${R.HR_PLAN[hr.plan].label}): ${c.heads < 0 ? `${-c.heads} Stellen abgebaut, Abfindungen ${mio(c.once)}${c.soz ? ' (Sozialplan mit dem Betriebsrat)' : ''}` : `${c.heads} Leute eingestellt, Einarbeitung ${mio(c.once)}`}; Lohn ${c.wageQ >= 0 ? '+' : '−'}${mio(Math.abs(c.wageQ))} je Quartal`;
    hr.plan = to; hr.planR = pf.reports ?? 0;
    hr.log = front(hr.log, { day: F.g.day, text: txt }, 8);
    F.logDecision(pf, { kind: 'staff', text: txt });
  } else if (op === 'train') {
    const to = String(o.train ?? '');
    if (!R.HR_TRAIN[to] || to === hr.train) throw new Error('Bitte ein anderes Weiterbildungsprogramm wählen');
    if (hr.trainR === (pf.reports ?? 0)) throw new Error('Die Weiterbildung ändert sich höchstens einmal je Quartal');
    const txt = `Weiterbildung: ${R.HR_TRAIN[to].label} (bisher ${R.HR_TRAIN[hr.train].label})`;
    hr.train = to; hr.trainR = pf.reports ?? 0;
    hr.log = front(hr.log, { day: F.g.day, text: txt }, 8);
    F.logDecision(pf, { kind: 'staff', text: txt });
  } else throw new Error('Unbekannte Aktion');
  F.touch();
  return F.view(p);
}
/** Quartalsbericht: Weiterbildung bezahlen (laufender Posten Personal), Mitbestimmung nachführen */
export function hrQuarter(F, pf, s) {
  if (!hrOn(F)) { if (pf.hr) pf.hr.train = 'keine'; return; }
  const hr = hrEnsure(pf);
  const st = staffNums(F, pf, s);
  const cost = (R.HR_TRAIN[hr.train]?.eur ?? 0) * st.N / 4;
  if (cost > 0) { C.mut(F, pf, s, () => C.bookRun(F, pf, s, -cost), 'personal'); hr.trainPaid = Math.round((hr.trainPaid ?? 0) + cost); }
  const mb = R.mbOf(st.N);
  if (hr.mb && hr.mb !== mb.kind) {
    F.tell(pf, `Mitbestimmung: ${mb.label}`, mb.emp ? `Mit ${st.N.toLocaleString('de-DE')} Beschäftigten wählt die Belegschaft ${mb.emp} von ${mb.seats} Mitgliedern des Aufsichtsrats. Stellenabbau braucht dann einen Sozialplan (Abfindungen ×${String(R.HR_SOZ).replace('.', ',')}).` : 'Die Belegschaft ist unter die Schwelle gefallen; der Aufsichtsrat besteht wieder nur aus Vertretern der Anteilseigner.');
    hr.log = front(hr.log, { day: F.g.day, text: `Mitbestimmung: ${mb.label}` }, 8);
  }
  hr.mb = mb.kind;
}
export function hrView(F, pf, s) {
  const hr = hrEnsure(pf);
  const st = staffNums(F, pf, s);
  const mb = R.mbOf(st.N);
  return {
    on: true, plan: hr.plan, train: hr.train, planUsed: hr.planR === (pf.reports ?? 0), trainUsed: hr.trainR === (pf.reports ?? 0),
    N: st.N, est: st.est, wage: st.wage, lohnQ: st.lohnQ, util: r2(1 / (R.HR_PLAN[hr.plan]?.hc ?? 1)), mb: { ...mb, next: mb.kind === 'keine' ? R.MB.drittel : mb.kind === 'drittel' ? R.MB.paritaet : null },
    plans: Object.entries(R.HR_PLAN).map(([id, x]) => { const c = id === hr.plan ? null : hrPlanCost(F, pf, s, id); return { id, label: x.label, short: x.short, mood: x.mood, turn: x.turn, util: r2(1 / x.hc), cur: id === hr.plan, heads: c?.heads ?? 0, once: c?.once ?? 0, wageQ: c?.wageQ ?? 0, soz: !!c?.soz }; }),
    trains: Object.entries(R.HR_TRAIN).map(([id, x]) => ({ id, label: x.label, short: x.short, eur: x.eur, perQ: Math.round(x.eur * st.N / 4), turn: x.turn, mood: x.mood, dp: x.dp, cur: id === hr.train })),
    trainPaid: hr.trainPaid ?? 0, log: hr.log.slice(0, 6), sever: R.HR_SEVER, soz: R.HR_SOZ, ramp: R.HR_RAMP,
  };
}

// ====================================================================== Ansichten
export function view(F, pf, s) {
  const L = ensure(F, pf), g = F.g, r = L.round;
  const E = C.qE(s);
  const d = r ?? demandOf(F, pf, s);
  const opts = (r?.stage === 'warnstreik' ? Object.entries(STAGE2) : Object.entries(OFFERS)).map(([id, x]) => {
    let w, p;
    if (r?.stage === 'warnstreik') { w = id === 'nachbessern' ? Math.round((0.7 * r.demand + 0.3 * r.neutral) * 10) / 10 : id === 'schlichtung' ? Math.round(((r.offer + r.demand) / 2) * 10) / 10 : r.offer; p = id === 'hart' ? 0.15 : 1; }
    else { w = offerW(id, d.demand, d.neutral); p = acceptP(pf, id, d.demand, d.neutral); }
    return { id, label: x.label, short: x.short, w, p, level: r2(levelOf(F, w, d.neutral) * 1e4) / 1e4, perQ: Math.round(-levelOf(F, w, d.neutral) * E), fee: id === 'schlichtung' ? Math.round(LAB.feeK * E) : 0 };
  });
  return {
    on: on(F), next: L.next, nextIn: L.next - g.day, trust: Math.round(L.trust), turnover: L.turnover, last: L.last, hist: L.hist, strikes: L.strikes ?? 0,
    round: r ? { id: r.id, stage: r.stage, demand: r.demand, neutral: r.neutral, infl: r.infl, parts: r.parts, offer: r.offer, due: r.due, left: r.due - g.day, story: r.story ?? null } : null,
    preview: r ? null : { demand: d.demand, neutral: d.neutral, infl: d.infl, parts: d.parts }, options: opts, costK: costK(F),
    strikeLoss: LAB.strike.map((x) => Math.round(x * E)), warnCost: Math.round(LAB.warnK * E), forceFee: Math.round(LAB.forceFeeK * E),
  };
}
export function publicView(F, pf) {
  if (!on(F) || !pf.labor) return null;
  const L = pf.labor;
  return { last: L.last ? { w: L.last.w, how: L.last.how, day: L.last.day } : null, open: L.round ? { demand: L.round.demand, stage: L.round.stage } : null, strikes: L.strikes ?? 0, next: L.next };
}
export function adminRow(pf) { return pf.labor ? { tarif: pf.labor.round ? `offen (${pf.labor.round.stage}, Forderung ${pf.labor.round.demand} %)` : pf.labor.last ? `${pf.labor.last.w} % (${pf.labor.last.how})` : '–', trust: Math.round(pf.labor.trust) } : {}; }
export function calendar(F, pf, add) {
  if (!on(F)) return;
  const L = ensure(F, pf);
  if (L.round) add(L.round.due, 'tarif', `Tarifrunde: ${L.round.stage === 'offen' ? 'Angebot' : 'Antwort nach dem Warnstreik'} fällig`, `Forderung ${fmtP(L.round.demand)} – ohne Antwort Zwangsschlichtung.`, L.round.due - F.g.day <= 1 ? 'warn' : 'hint');
  else add(L.next, 'tarif', 'Tarifrunde beginnt', 'Die Gewerkschaft legt ihre Forderung vor (einmal im Jahr).');
}
export function todo(F, pf, add) {
  if (!on(F) || !pf.labor?.round) return;
  const r = pf.labor.round;
  add(`tarif-${r.id}`, 'warn', r.stage === 'offen' ? `Tarifrunde: Gewerkschaft fordert ${fmtP(r.demand)}` : 'Tarifrunde: Warnstreik – wie weiter?', 'Ohne Antwort entscheidet eine Zwangsschlichtung.', r.due, 'personal/tarif');
}

// ====================================================================== Bots
/** tarifhart: immer hart (Streik in Kauf nehmen); gierig: hart, dann Schlichtung; vorsichtig: annehmen, wenn die
 *  Forderung nah an der Inflation liegt; sonst Kompromiss, dann Schlichtung */
export function botAct(F, pf, p, strat, tryDo) {
  const r = pf.labor?.round;
  if (!on(F) || !r) return;
  if (strat === 'fristen') return;   // lässt die Frist verstreichen (es gilt die Geschäftsordnung)
  let c;
  if (r.stage === 'offen') c = strat === 'tarifhart' || strat === 'gierig' ? 'hart' : strat === 'vorsichtig' && r.demand - r.neutral < 1.5 ? 'annehmen' : 'kompromiss';
  else c = strat === 'tarifhart' ? 'hart' : strat === 'vorsichtig' ? 'nachbessern' : 'schlichtung';
  tryDo('tarif', () => act(F, p, { choice: c }));
}
