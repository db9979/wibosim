// Spielerfirmen: Überblick und Kommunikation – Terminkalender „Als Nächstes“, Gewinnbrücke je Quartal, Zwischenstände
// zwischen den Quartalen, Gründer-Coach und eigene Pressemitteilungen.
//
// Grundsatz: mehr Verständnis, kein neuer Vorteil. Alles hier stammt aus Zahlen, die es schon gibt; nichts ändert Gewinn,
// Kurs oder Kasse. Die Gründergruppe sieht alles, Mitspieler nur die grobe Gewinnbrücke (Grundgeschäft und
// Sondereffekte, erst nach den Zahlen) und die Pressemitteilungen. Pressemitteilungen haben keine Kurswirkung
// (sentiment 0, ohne Neubewertung); kursrelevante Meldungen laufen weiter nur über die festen Ad-hoc-Bausteine.
//
// Andockstellen: firmops.mut (Ursache je Buchung → track), firm.js (#afterReport → reportStart/reportEnd, newDay → day,
// Ansichten, Aktionen), game/admin.js (Moderation der Pressemitteilungen), todo.js („Mein Tag“ über registerTodo).
//
// Gewinnbrücke: „Ergebnis“ = operativer Quartalsgewinn (Gewinn je Aktie × Aktien) + Sondereffekte des Quartals (alle
// Buchungen der Steuerung in der Firmenkasse, firmops.book). Zwischen zwei Berichten wird je Ursache gemerkt,
//  – wie viel gebucht wurde (Sondereffekt; zählt zum Quartal, dessen Bericht gerade abgeschlossen wird) und
//  – wie stark sich der erwartete Quartalsgewinn verschoben hat (Gewinnniveau; zählt zum nächsten operativen Gewinn).
// Was der operative Gewinn darüber hinaus ändert (Wachstum, Konjunktur, Überraschung, Strategie), ist „Grundgeschäft und
// Markt“; Rundungen landen in „Sonstiges und Rundung“. So ist die Summe der Teile immer genau die Veränderung.
import * as R from './firmrules.js';
import * as C from './firmops.js';
import * as X from './firmmarket.js';
import { INSTRUMENTS } from './assets.js';
import { registerTodo } from './todo.js';
import { checkFirmText, DESC_FIGURE_RE } from './firm.js';
import { clamp, cleanText, r2, uid } from './util.js';
import * as A from './firmai.js';   // KI-Texte: Vorstandsbrief, Coach, Börsenzeitung, Vorprüfung

const mio = (x) => `${(x / 1e6).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(x) >= 1e8 ? 0 : 1 })} Mio. €`;
const pctS = (x, d = 0) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;
const BASE = Object.fromEntries(INSTRUMENTS.map((i) => [i.symbol, i.price]));
const HEDGE_SYM = { gas: 'GAS', oel: 'OEL', usd: 'USD' };

// ====================================================================== Gewinnbrücke
/** Ursachen in fester Reihenfolge (Schlüssel → Bezeichnung) */
export const BRIDGE = [
  ['markt', 'Grundgeschäft und Markt'], ['projekte', 'Projekte'], ['produkte', 'Produkte'], ['energie', 'Energie und Dollar'], ['absicherung', 'Absicherungen'],
  ['personal', 'Löhne und Personal'], ['standorte', 'Standorte'], ['krisen', 'Krisen'], ['marke', 'Marke und Werbung'],
  ['foerderung', 'Förderung'], ['staat', 'Staatsaufträge'], ['preiskampf', 'Preiskampf'], ['partner', 'Lieferverträge und Joint Ventures'],
  ['zinsen', 'Zinsen und Anleihen'], ['fuehrung', 'Führungskräfte'], ['zukauf', 'Zukäufe'], ['sonst', 'Sonstiges und Rundung'],
];
const KEYS = new Set(BRIDGE.map(([k]) => k));
const HIST = 4;

function bstate(pf) {
  pf.bridge ??= { bk: {}, lv: {}, lvQ: null, prev: null, hist: [] };
  return pf.bridge;
}
/** erwarteter Quartalsgewinn in € ohne Prognose-Aufschlag des Vorstands */
export function expE(s) {
  const f = s?.fund;
  if (!f) return 0;
  return (f.consensus / (1 + (f.gbias ?? 0))) * (s.shares ?? 0);
}
/** Ursache für eine Buchung bzw. Änderung des Gewinnniveaus merken (Sondereffekt in €, Gewinnniveau in € je Quartal) */
export function noteBridge(pf, key, booked = 0, level = 0) {
  const k = KEYS.has(key) && key !== 'markt' ? key : 'sonst';
  const b = bstate(pf);
  if (Number.isFinite(booked) && booked) b.bk[k] = (b.bk[k] ?? 0) + booked;
  if (Number.isFinite(level) && level) b.lv[k] = (b.lv[k] ?? 0) + level;
}
/** Änderung an den Zahlen ausführen und ihre Wirkung der Ursache zuschreiben (firmops.mut) */
export function track(pf, s, fn, why) {
  if (!pf || !s?.fund) return fn();
  const e0 = expE(s), b0 = pf.ctlBook ?? 0;
  try { return fn(); } finally {
    noteBridge(pf, why, ((pf.ctlBook ?? 0) - b0) * (pf.scale ?? 1), expE(s) - e0);
  }
}
/** Quartalsbericht beginnt (vor Schritt C): Gewinnniveau-Änderungen bis hierher gehören zu diesem Quartal */
export function reportStart(pf, s, q) {
  const b = bstate(pf);
  b.lvQ = b.lv;
  b.lv = {};
  b.opNow = (q?.eps ?? 0) * (s?.shares ?? 0);
}
const sumOf = (o) => Object.values(o ?? {}).reduce((a, x) => a + (Number.isFinite(x) ? x : 0), 0);
/** Brücke aus Vorquartal, operativem Gewinn, Gewinnniveau- und Sondereffekten (reine Rechnung, für Tests) */
export function computeBridge({ prevOp = 0, prevBk = {}, op = 0, bk = {}, lv = {} }) {
  const parts = {};
  const add = (k, v) => { if (Number.isFinite(v) && v) parts[k] = (parts[k] ?? 0) + v; };
  let sumLv = 0;
  for (const [k, v] of Object.entries(lv)) { add(k, v); sumLv += v; }
  add('markt', op - prevOp - sumLv);
  for (const k of new Set([...Object.keys(bk), ...Object.keys(prevBk)])) add(k, (bk[k] ?? 0) - (prevBk[k] ?? 0));
  const from = Math.round(prevOp + sumOf(prevBk)), to = Math.round(op + sumOf(bk));
  const rows = BRIDGE.filter(([k]) => k !== 'sonst' && Math.round(parts[k] ?? 0) !== 0).map(([k, label]) => ({ k, label, v: Math.round(parts[k]) }));
  const rest = to - from - rows.reduce((a, r) => a + r.v, 0);
  if (rest) rows.push({ k: 'sonst', label: 'Sonstiges und Rundung', v: rest });
  return { from, to, rows, op: Math.round(op), special: Math.round(sumOf(bk)), prevOp: Math.round(prevOp), prevSpecial: Math.round(sumOf(prevBk)) };
}
/** Quartalsbericht abgeschlossen (nach Schritt C): Brücke festhalten, Zähler zurücksetzen, Zwischenstand „Zahlen“ */
export function reportEnd(F, pf, s, q) {
  const b = bstate(pf);
  const op = b.opNow ?? (q?.eps ?? 0) * (s?.shares ?? 0);
  let prev = b.prev;
  if (!prev) {
    const qs = s?.fund?.quarters ?? [];
    const pq = qs.length >= 2 ? qs.at(-2) : null;
    prev = pq ? { op: pq.eps * s.shares, bk: {}, label: pq.label } : { op: 0, bk: {}, label: 'Gründung' };
  }
  const out = { label: q?.label ?? '–', prevLabel: prev.label, day: F.g.day, ...computeBridge({ prevOp: prev.op, prevBk: prev.bk ?? {}, op, bk: b.bk, lv: b.lvQ ?? {} }) };
  b.hist = [out, ...(b.hist ?? [])].slice(0, HIST);
  // Vorstandsbrief: Brücke in Worten (vertraulich; notiert zusätzlich öffentlich aus der groben Brücke)
  try { A.letter(F, pf, out, pf.status === 'listed' ? coarse(out) : null); } catch (e) { console.warn('[firma/ki]', e.message); }
  b.prev = { op, bk: Object.fromEntries(Object.entries(b.bk).map(([k, v]) => [k, Math.round(v)])), label: out.label };
  b.bk = {};
  b.lvQ = null;
  b.opNow = null;
  try { snapshot(F, pf, s, 'q', out); } catch (e) { console.warn('[firma/info]', e.message); }
  return out;
}
/** öffentliche, grobe Fassung (Firmenporträt): Grundgeschäft und Sondereffekte */
function coarse(x) {
  const base = x.rows.find((r) => r.k === 'markt')?.v ?? 0;
  return { label: x.label, prevLabel: x.prevLabel, day: x.day, from: x.from, to: x.to, rows: [{ k: 'markt', label: 'Grundgeschäft', v: base }, { k: 'sonder', label: 'Sondereffekte', v: x.to - x.from - base }] };
}
function bridgePublic(pf) {
  const x = pf.bridge?.hist?.[0];
  if (!x) return null;
  return { ...coarse(x), letter: x.pubLetter ?? null };
}

// ====================================================================== Zwischenstand (Monatszahlen)
const qdOf = (F) => Math.max(3, F.cfg.quarterDays ?? 21);
const stepOf = (F) => Math.max(2, Math.round(qdOf(F) / 3));
/** erwarteter Quartalsgewinn, wie ihn der Vorstand kennt: notiert ohne eigene Prognose und Ad-hoc-Meldungen (keine Insiderwahrheit) */
function knownE(pf, s) {
  const f = s?.fund;
  if (!f) return 0;
  if (pf.status === 'listed') return (f.consensus / (1 + (pf.guideB ?? 0)) / (pf.qAdj ?? 1)) * s.shares;
  return expE(s);
}
/** vorhandene Hochrechnung: notiert die vertrauliche aus firmgov.js, Startup die feststehende Abweichung kurz vor den Zahlen */
function projection(pf, s) {
  if (pf.status === 'listed') return pf.preDay != null && Number.isFinite(pf.proj) ? pf.proj : null;
  const pre = s?.fund?.pre;
  return pre ? r2((1 + pre.surprise) / (pre.cutF ?? 1) - 1) : null;
}
function snapshot(F, pf, s, kind = 'z', rep = null) {
  const g = F.g, f = s?.fund;
  if (!f) return null;
  const qd = qdOf(F);
  const since = Math.max(0, g.day - (pf.lastReportDay ?? pf.foundedDay ?? g.day));
  const lastQ = f.quarters?.at(-1);
  const E = knownE(pf, s);
  const lastOp = lastQ ? lastQ.eps * s.shares : 0;
  const revQ = lastQ?.revenue != null ? lastQ.revenue * (lastOp > 0 ? clamp(E / lastOp, 0.5, 2) : 1) : null;
  const x = {
    day: g.day, kind, report: pf.reports,
    revenue: kind === 'q' ? lastQ?.revenue ?? null : revQ != null ? r2(revQ * clamp(since / qd, 0, 1)) : null,
    revQ: kind === 'q' ? lastQ?.revenue ?? null : revQ != null ? r2(revQ) : null,
    E: Math.round(kind === 'q' && rep ? rep.op : E), proj: kind === 'q' ? null : projection(pf, s),
    cash: f.bs && !f.bs.bank ? Math.round(f.bs.cash ?? 0) : null, eq: Math.round(f.bs?.eq ?? 0),
    mood: pf.staff?.mood ?? null, brand: pf.brand?.value ?? null,
    projCost: Math.round(-(pf.bridge?.bk?.projekte ?? 0)), projects: pf.projects?.length ?? 0,
  };
  pf.monthly = [...(pf.monthly ?? []), x].slice(-12);
  return x;
}
function monthlyView(F, pf, s) {
  const g = F.g, f = s?.fund;
  const step = stepOf(F);
  const since = g.day - (pf.lastReportDay ?? g.day);
  const nextZ = since < step ? (pf.lastReportDay ?? g.day) + step : since < 2 * step ? (pf.lastReportDay ?? g.day) + 2 * step : null;
  return {
    list: pf.monthly ?? [], step, next: nextZ != null && f && nextZ < f.nextEarningsDay ? nextZ : null,
    insider: pf.status === 'listed',
  };
}

// ====================================================================== Terminkalender „Als Nächstes“
/** Handelstag des Quartalsberichts Nummer n (pf.reports zählt die bisherigen) */
function repDay(F, pf, s, n) {
  const f = s?.fund;
  if (!f) return null;
  return f.nextEarningsDay + Math.max(0, n - pf.reports - 1) * qdOf(F);
}
/** alle Fristen der eigenen Firma, sortiert (level: warn = rot, hint = gelb, null = neutral) */
export function calendar(F, pf, s) {
  C.ensure(pf); X.ensure(pf);
  const g = F.g, f = s?.fund, cfg = F.cfg;
  if (!f || pf.status === 'closed') return [];
  const out = [];
  const add = (day, kind, title, detail = '', level = null) => { if (Number.isFinite(day)) out.push({ day, in: day - g.day, kind, title, detail, level }); };
  const listed = pf.status === 'listed';
  const nextRep = f.nextEarningsDay;
  if (pf.status !== 'ipo') add(nextRep, 'report', 'Quartalszahlen', F.boardOpen(pf) ? 'Die Vorstandssitzung dieses Quartals ist noch offen – danach beginnt ein neues Quartal.' : 'Danach ist die Vorstandssitzung für das neue Quartal offen.');
  if (pf.crisis) {
    const C0 = R.CRISES[pf.crisis.kind];
    const left = pf.crisis.due - g.day;
    add(pf.crisis.due, 'crisis', `Krisenfrist: ${C0?.title ?? 'Krise'}`, left <= 0 ? 'Heute entscheiden – sonst gilt automatisch die schlechteste Reaktion.' : left === 1 ? 'Frist morgen – sonst gilt automatisch die schlechteste Reaktion.' : 'Ohne Entscheidung gilt die schlechteste Reaktion.', 'warn');
  }
  for (const x of pf.projects ?? []) {
    const st = R.STAGES[x.kind]?.[x.stage];
    const lead = !x.jv || x.jv.lead;
    // Tag der Entscheidung nur aus dem Projekt (stageEnd, gesetzt von firmops.stageWindow)
    if (!Number.isFinite(x.stageEnd)) C.stageWindow(F, pf, s, x);
    add(Number.isFinite(x.stageEnd) ? x.stageEnd : null, 'project', `Projekt ${x.name}: ${st?.label ?? 'Stufe'} entscheidet sich`, `${lead ? 'Mit dem Quartalsbericht' : 'Mit dem Bericht des Partners'}: Chance etwa ${pctS(R.stageP(x.kind, x.stage, { budget: x.budget, mood: pf.staff.mood, accel: x.accel }))}.`);
  }
  for (const h of pf.hedges ?? []) add(h.due, 'hedge', `Absicherung ${R.HEDGE[h.inst]?.label ?? h.inst} fällig`, `Abrechnung zum dann gültigen Preis (Terminpreis ${r2(h.lock).toLocaleString('de-DE')}).`, h.due - g.day <= 1 ? 'hint' : null);
  if (pf.subsidy) {
    const P = R.SUBSIDIES[pf.subsidy.id];
    const ok = X.condOk(pf, pf.subsidy.id);
    add(repDay(F, pf, s, pf.subsidy.until), 'subsidy', `Ende der Förderauflage: ${P?.label ?? pf.subsidy.id}`, ok ? `Auflage derzeit erfüllt: ${P?.cond ?? ''}` : `Auflage derzeit NICHT erfüllt (${P?.cond ?? ''}) – Rückforderung von 110 % beim nächsten Quartalsbericht.`, ok ? null : 'warn');
    if (!ok) add(nextRep, 'subsidy', 'Förderauflage verletzt – Rückforderung droht', `${P?.cond ?? ''}. Geprüft wird mit jedem Quartalsbericht.`, 'warn');
  }
  if (listed) {
    const lock = pf.lockUntil ?? Infinity;
    if (g.day < lock && Number.isFinite(lock)) add(lock, 'window', 'Haltefrist der Gründer endet', 'Danach Eigengeschäfte nur im Handelsfenster nach den Quartalszahlen.');
    const why = F.windowWhy(pf);
    const wd = cfg.firmWindowDays ?? 5;
    if (!why) add(pf.lastReportDay + wd, 'window', 'Handelsfenster für Eigengeschäfte schließt', 'Offen bis zu diesem Tag – oder bis zur Vorstandssitzung, je nachdem, was zuerst kommt.', pf.lastReportDay + wd - g.day <= 1 ? 'hint' : null);
    else if (nextRep + 1 >= lock) add(nextRep + 1, 'window', 'Handelsfenster für Eigengeschäfte öffnet', `Derzeit geschlossen: ${why}.`);
  }
  const agm = g.agm?.open?.find((m) => m.symbol === pf.symbol);
  if (agm) add(g.day, 'agm', 'Hauptversammlung läuft', 'Abstimmung bis zum Ende des Abendhandels.', 'hint');
  if (pf.iday && !pf.iday.report) {
    const open = (pf.iday.questions ?? []).filter((x) => !x.answer).length;
    add(pf.iday.day, 'iday', 'Investorentag', open ? `${open} Frage(n) noch unbeantwortet.` : 'Fragen der Aktionäre beantworten.', open ? 'hint' : null);
  }
  for (const b of (pf.bonds ?? []).filter((x) => x.status === 'live')) {
    const nc = Math.min(b.lastCoupon + qdOf(F), b.matDay);
    if (nc < b.matDay) add(nc, 'bond', `Kupon ${b.name}`, `${String(b.coupon).replace('.', ',')} % p. a. an die Gläubiger.`);
    add(b.matDay, 'bond', `Fälligkeit ${b.name}`, 'Rückzahlung zum Nennwert aus der Firmenkasse.');
  }
  for (const c of pf.supply ?? []) {
    const q = c.role === 'bezieht' ? F.get(c.partner) : pf;
    const qs = q ? F.stockOf(q) : null;
    const day = qs?.fund ? qs.fund.nextEarningsDay + Math.max(0, c.left - 1) * qdOf(F) : null;
    add(day, 'supply', `Liefervertrag mit ${c.partnerName} endet`, `Noch ${c.left} Quartal(e), abgerechnet mit dem Bericht des Lieferanten.`);
  }
  for (const c of pf.contracts ?? []) add(repDay(F, pf, s, pf.reports + c.left), 'tender', `Staatsauftrag ${c.title}: letzte Abrechnung`, `Noch ${c.left} Quartal(e).`);
  for (const t of F.tenders?.open ?? []) {
    if (t.sector !== pf.sector || t.bids?.some((x) => x.firm === pf.id)) continue;
    add(t.due, 'tender', `Ausschreibung „${t.title}“: Angebotsfrist`, `${mio(t.volume)} – noch kein Angebot abgegeben.`, t.due - g.day <= 1 ? 'hint' : null);
  }
  if (pf.boardReq) add(pf.boardReq.due, 'board', `Aufsichtsrat entscheidet: ${R.BOARD_ITEMS[pf.boardReq.kind] ?? pf.boardReq.kind}`, 'Ohne Mehrheit dagegen gilt der Antrag als genehmigt.');
  if (pf.status === 'ipo') {
    const x = g.ipo?.pending?.find((i) => i.firm === pf.id);
    if (x) add(x.closeDay, 'ipo', 'Zeichnungsfrist des Börsengangs endet', 'Danach Zuteilung und Erstnotiz.');
  }
  const rank = { warn: 0, hint: 1 };
  return out.sort((a, b) => a.day - b.day || (rank[a.level] ?? 2) - (rank[b.level] ?? 2));
}

// ====================================================================== Benachrichtigungen (einmal je Ereignis)
function sendDue(F, pf, key, title, text) {
  pf.dueSent ??= {};
  if (pf.dueSent[key] != null) return false;
  pf.dueSent[key] = F.g.day;
  for (const pid of Object.keys(pf.holders ?? {})) F.g.notify(pid, { kind: 'firmdue', title, text, action: { view: 'gruender' } });
  F.touch();
  return true;
}
/** täglich (firm.js newDay, nach Schritt C): Fristen melden und Zwischenstände festhalten */
export function day(F, pf) {
  if (pf.status === 'closed' || pf.status === 'ipo') return;
  const g = F.g;
  const s = F.stockOf(pf);
  if (!s?.fund) return;
  C.ensure(pf); X.ensure(pf);
  if (pf.crisis && pf.crisis.due - g.day <= 1) {
    const t = R.CRISES[pf.crisis.kind]?.title ?? 'Krise';
    sendDue(F, pf, `k${pf.crisis.id}`, `Krisenfrist ${pf.crisis.due - g.day <= 0 ? 'heute' : 'morgen'}: ${t}`, `${pf.name}: Der Vorstand muss bis Handelstag ${pf.crisis.due} reagieren – sonst gilt automatisch die schlechteste Reaktion.`);
  }
  if (pf.subsidy) {
    const key = `s${pf.subsidy.id}${pf.subsidy.day}`;
    if (!X.condOk(pf, pf.subsidy.id)) {
      const P = R.SUBSIDIES[pf.subsidy.id];
      sendDue(F, pf, key, `Förderauflage verletzt: ${P?.label ?? pf.subsidy.id}`, `${pf.name}: ${P?.cond ?? 'Auflage'} ist derzeit nicht erfüllt. Bleibt es so, fordert das Ministerium beim nächsten Quartalsbericht (Handelstag ${s.fund.nextEarningsDay}) 110 % zurück.`);
    } else if (pf.dueSent?.[key] != null) { delete pf.dueSent[key]; F.touch(); }
  }
  for (const h of pf.hedges ?? []) {
    if (h.due - g.day === 1) sendDue(F, pf, `h${h.id}`, `Absicherung ${R.HEDGE[h.inst]?.label ?? h.inst} morgen fällig`, `${pf.name}: Abgerechnet wird morgen zum dann gültigen Preis (Terminpreis ${r2(h.lock).toLocaleString('de-DE')}).`);
  }
  if (pf.dueSent) for (const [k, d] of Object.entries(pf.dueSent)) if (g.day - d > 3 * qdOf(F)) delete pf.dueSent[k];
  // Zwischenstand nach etwa einem und zwei Dritteln des Quartals
  const step = stepOf(F), since = g.day - (pf.lastReportDay ?? pf.foundedDay ?? g.day);
  const k = since >= 2 * step ? 2 : since >= step ? 1 : 0;
  if (k && since < qdOf(F) && pf.zDone !== `${pf.reports}-${k}`) {
    pf.zDone = `${pf.reports}-${k}`;
    snapshot(F, pf, s, 'z');
    F.touch();
  }
}

// ====================================================================== Gründer-Coach
const LEVEL = { warn: 0, hint: 1, good: 2 };
/** Hinweise aus den Firmendaten: {id, level: good|hint|warn, title, text, explain: [Zeilen mit Zahlen]} */
export function coach(F, pf, s) {
  C.ensure(pf); X.ensure(pf);
  const g = F.g, f = s?.fund;
  if (!f || pf.status === 'closed' || pf.status === 'ipo') return [];
  const out = [];
  const add = (id, level, title, text, explain = []) => out.push({ id, level, title, text, explain });
  const E = Math.max(1, C.qE(s));
  // Krise offen
  if (pf.crisis) {
    const C0 = R.CRISES[pf.crisis.kind];
    const left = pf.crisis.due - g.day;
    add('crisis', 'warn', `Krise offen: ${C0?.title ?? 'Krise'}`, `Noch ${Math.max(0, left)} Handelstag(e) – ohne Entscheidung gilt „${C0?.options?.find((o) => o.worst)?.label ?? 'die schlechteste Reaktion'}“.`,
      (C0?.options ?? []).map((o) => `${o.label}: sofort ${mio((o.cost ?? 0) * E)}, im Mittel insgesamt ${mio(R.optionCost(o, Math.min(120, C.valueOf(pf, s) / E)) * E)}`));
  }
  // Stimmung und Streik
  const popWork = g.pop?.on ? g.pop.mood?.arbeit ?? 0 : 0;
  const mood = pf.staff.mood, target = R.moodTarget({ wage: pf.staff.wage, popWork, focus: pf.levers?.focus, brand: pf.brand.value });
  const sp = R.strikeP(mood, popWork);
  if (sp > 0) add('strike', 'warn', 'Streikgefahr', `Die Stimmung liegt bei ${Math.round(mood)} – unter 35 droht mit jedem Quartalsbericht ein Streik.`, [`Streikrisiko je Quartal etwa ${pctS(sp)}`, `Ein Streik kostet etwa ${mio(R.STRIKE_HIT * E)}`, `Stimmung läuft auf etwa ${Math.round(target)} zu (Lohn ${R.WAGES[pf.staff.wage]?.label ?? pf.staff.wage})`]);
  else if (target < mood - 3) add('mood', 'hint', 'Stimmung fällt', `Beim jetzigen Lohn und Kurs sinkt die Stimmung von ${Math.round(mood)} Richtung ${Math.round(target)}.`, [`Lohnniveau: ${R.WAGES[pf.staff.wage]?.label ?? pf.staff.wage}`, `Ausrichtung: ${pf.levers?.focus ?? '–'}`, 'Unter 35 droht ein Streik; gute Stimmung erhöht die Erfolgschance der Projekte.']);
  else if (mood >= 70) add('moodok', 'good', 'Belegschaft zufrieden', `Stimmung ${Math.round(mood)} – das hilft auch den Projekten.`, [`Ziel beim jetzigen Kurs: ${Math.round(target)}`]);
  // Förderauflage
  if (pf.subsidy) {
    const P = R.SUBSIDIES[pf.subsidy.id];
    if (!X.condOk(pf, pf.subsidy.id)) add('subsidy', 'warn', 'Förderauflage in Gefahr', `„${P?.cond ?? ''}“ ist derzeit nicht erfüllt – beim nächsten Quartalsbericht fordert das Ministerium 110 % zurück.`, [`Förderung ${mio(pf.subsidy.amount)}, Rückforderung ${mio(pf.subsidy.amount * R.SUB_CLAWBACK)}`, `Nächster Bericht: Handelstag ${f.nextEarningsDay}`]);
    else add('subsidyok', 'good', 'Förderauflage erfüllt', `${P?.label ?? 'Förderung'}: noch ${Math.max(0, pf.subsidy.until - pf.reports)} Quartal(e) Auflage.`, [P?.cond ?? '']);
  }
  // Kasse vor der nächsten Projektstufe
  const b = f.bs;
  const dueCost = (pf.projects ?? []).filter((x) => x.due <= pf.reports + 1 && (!x.jv || x.jv.lead)).reduce((a, x) => a + R.stageCost(x.kind, Math.min(x.stage + 1, R.STAGES[x.kind].length - 1), { size: x.size, budget: x.budget }) * (x.jv ? x.jv.E * x.jv.share : E), 0);
  if (b && !b.bank && dueCost > 0 && (b.cash ?? 0) < dueCost * 1.2) add('cash', 'warn', 'Kasse knapp vor der nächsten Projektstufe', `Mit dem nächsten Bericht werden etwa ${mio(dueCost)} fällig, in der Kasse liegen ${mio(b.cash ?? 0)}.`, ['Fehlt Geld, steigen die Schulden und die Bonität leidet.', 'Budget senken, ein Projekt abbrechen oder Kapital nachschießen.']);
  // Projekte und Bewertung
  const vq = Math.min(120, C.valueOf(pf, s) / E);
  const ev = R.projectEV(R.kindOf(pf.sector), { size: 'mittel', mood, vq });
  if ((pf.projects?.length ?? 0) < (F.cfg.firmProjMax ?? R.PROJ_MAX) && ev.ev < 0.15 * ev.cost) {
    add('projev', 'hint', 'Neues Projekt lohnt sich kaum', `Bei der jetzigen Bewertung bringt ein mittleres Projekt im Mittel ${ev.ev >= 0 ? 'kaum mehr als' : 'weniger als'} es kostet.`, [`Erfolgschance aller Stufen ${pctS(ev.p)}`, `erwartete Kosten ${mio(ev.cost * E)}, erwarteter Ertrag ${mio(ev.gain * E)}`, `Wert der Firma etwa ${Math.round(vq)} Quartalsgewinne – je höher, desto mehr ist ein Produkt wert`]);
  }
  for (const x of pf.projects ?? []) {
    const p = R.stageP(x.kind, x.stage, { budget: x.budget, mood, accel: x.accel });
    if (p < 0.5) add(`proj-${x.id}`, 'hint', `Projekt ${x.name}: riskante Stufe`, `Die laufende Stufe gelingt nur mit etwa ${pctS(p)}.`, [`bisher ausgegeben ${mio(x.spent)}`, 'Mehr Budget und bessere Stimmung erhöhen die Chance; Beschleunigen senkt sie.']);
  }
  // Energie und Absicherung
  const need = R.ENERGY[pf.sector] ?? R.ENERGY.industry;
  for (const inst of Object.keys(R.HEDGE)) {
    const hedged = (pf.hedges ?? []).filter((h) => h.inst === inst).reduce((a, h) => a + h.frac, 0);
    if (hedged > 1 + 1e-9) {
      add(`bet-${inst}`, 'warn', `Absicherung ${R.HEDGE[inst].label} größer als der Bedarf`, `${pctS(hedged)} der Bezugsgröße – was über 100 % hinausgeht, ist eine Wette auf den Preis.`, ['Eine Wette kann die Förderauflage „Effizienzprogramm“ verletzen.', `Bezugsgröße etwa ${mio(R.exposure(pf.sector, inst) * E)} je Quartal`]);
      continue;
    }
    const share = inst === 'usd' ? 0 : need.need * (need[inst] ?? 0);
    if (share < 0.02) continue;
    const now = C.refPrice(F, inst), base = inst === 'strom' ? 100 : BASE[HEDGE_SYM[inst]] ?? now;
    const dev = base > 0 && now > 0 ? Math.log(now / base) : 0;
    if (dev > 0.15 && hedged < 0.3) add(`hedge-${inst}`, 'hint', `${R.HEDGE[inst].label} teuer, kaum abgesichert`, `Der Preis liegt etwa ${pctS(Math.exp(dev) - 1)} über dem langjährigen Mittel; abgesichert sind ${pctS(hedged)} des Bedarfs.`, [`Anteil an den Kosten etwa ${pctS(share, 1)}`, 'Der Terminpreis rechnet die erwartete Rückkehr zum Mittel schon ein – Absichern ist Versicherung, kein sicherer Gewinn.']);
  }
  // Handelsfenster bald zu
  if (pf.status === 'listed' && !F.windowWhy(pf)) {
    const left = pf.lastReportDay + (F.cfg.firmWindowDays ?? 5) - g.day;
    if (left <= 1) add('window', 'hint', 'Handelsfenster bald zu', left <= 0 ? 'Heute ist der letzte Tag für Eigengeschäfte in diesem Quartal.' : 'Morgen ist der letzte Tag für Eigengeschäfte in diesem Quartal.', ['Die Vorstandssitzung schließt das Fenster sofort.', 'Danach Handelssperre bis nach den nächsten Zahlen.']);
  }
  // Marke
  const climate = g.pop?.on ? g.pop.climateNow?.() ?? 0 : 0;
  const bt = R.brandTarget(pf.brand.ads, climate);
  if (bt < pf.brand.value - 3) add('brand', 'hint', 'Marke sinkt', `Ohne mehr Werbung fällt der Markenwert von ${Math.round(pf.brand.value)} Richtung ${Math.round(bt)}.`, [`Werbung: ${R.ADS[pf.brand.ads]?.label ?? pf.brand.ads}`, `Konsumklima ${climate.toLocaleString('de-DE', { maximumFractionDigits: 2 })}`, R.CONSUMER_FACING.has(pf.sector) ? 'In eurer Branche wirkt die Marke stark auf den Gewinn.' : 'In eurer Branche wirkt die Marke nur schwach auf den Gewinn.']);
  if (!out.some((x) => x.level !== 'good')) add('calm', 'good', 'Alles im Plan', 'Gerade drängt nichts – ein guter Moment, die nächste Vorstandssitzung in Ruhe vorzubereiten.', [`Nächste Zahlen an Handelstag ${f.nextEarningsDay}`]);
  return out.sort((a, b2) => LEVEL[a.level] - LEVEL[b2.level]);
}

// ====================================================================== Pressemitteilungen
export const PRESS_TITLE = [5, 80];
export const PRESS_TEXT = [20, 280];
const ADHOC_RE = /ad[\s-]?hoc|gewinnwarnung|prognose|kursziel|kaufempfehlung|kaufen sie|jetzt kaufen/i;
/** Titel und Text prüfen (wie die Firmenbeschreibung: keine Kennzahlen, Links, echten Marken, Beleidigungen) */
export function checkPress(title, text) {
  const t = cleanText(String(title ?? '').replace(/\s+/g, ' '), PRESS_TITLE[1] + 20).trim();
  const x = cleanText(String(text ?? '').replace(/\s+/g, ' '), PRESS_TEXT[1] + 40).trim();
  if (t.length < PRESS_TITLE[0] || t.length > PRESS_TITLE[1]) throw new Error(`Titel: ${PRESS_TITLE[0]} bis ${PRESS_TITLE[1]} Zeichen`);
  if (x.length < PRESS_TEXT[0] || x.length > PRESS_TEXT[1]) throw new Error(`Text: ${PRESS_TEXT[0]} bis ${PRESS_TEXT[1]} Zeichen`);
  checkFirmText(t, 'Titel');
  checkFirmText(x, 'Text');
  if (DESC_FIGURE_RE.test(t) || DESC_FIGURE_RE.test(x)) throw new Error('Pressemitteilung: bitte ohne Kennzahlen wie Umsatz, Mitarbeiterzahl oder Prozente – die Zahlen der Firma veröffentlicht das Spiel selbst');
  if (ADHOC_RE.test(t) || ADHOC_RE.test(x)) throw new Error('Pressemitteilung: Prognosen, Gewinnwarnungen und Empfehlungen gehören nicht hierher – kursrelevante Meldungen nur als Ad-hoc-Meldung aus den festen Bausteinen');
  return { title: t, text: x };
}
const pressEvery = (F) => Math.max(0, Math.round(F.cfg.firmPressDays ?? 5));
/** Warum gerade keine Pressemitteilung möglich ist (null = möglich) */
export function pressWhy(F, pf) {
  if (F.cfg.firmPress === false) return 'Pressemitteilungen sind derzeit abgeschaltet';
  if (pf.status === 'ipo') return 'Während der Zeichnung des Börsengangs gilt Ruhe – der Prospekt spricht';
  if (pf.status === 'closed') return 'Die Firma ist beendet';
  if (pf.pressLock) return 'Die Spielleitung hat Pressemitteilungen dieser Firma gesperrt';
  const every = pressEvery(F);
  if (pf.pressDay != null && F.g.day - pf.pressDay < every) return `Höchstens eine Pressemitteilung je ${every} Handelstage – wieder ab Handelstag ${pf.pressDay + every}`;
  return null;
}
export function press(F, p, o = {}) {
  const g = F.g;
  const pf = F.founderFirm(p);
  const why = pressWhy(F, pf);
  if (why) throw new Error(why);
  const { title, text } = checkPress(o.title, o.text);
  const listed = pf.status === 'listed';
  const id = uid(3);
  const nid = `pm-${pf.id}-${id}`;
  g.addNews({ id: nid, title: `Pressemitteilung ${pf.name}: ${title}`, source: 'Pressemitteilung', real: false, sentiment: 0, sectors: [pf.sector], ...(listed ? { symbol: pf.symbol, affected: [pf.symbol] } : {}), ts: Date.now(), press: { text, by: 'firma' } }, false);
  const ch = listed ? g.chronicle?.add?.(pf.symbol, { kind: 'press', title: `Pressemitteilung: ${title}`, text }) : null;
  const entry = { id, day: g.day, ts: Date.now(), title, text, by: p.name, nid, ch: ch?.id ?? null, reports: [] };
  pf.press = [entry, ...(pf.press ?? [])].slice(0, 12);
  pf.pressDay = g.day;
  // Vorprüfung (nur Hinweis für die Spielleitung, nie Sperre) und kurzer Artikel der Börsenzeitung aus Titel und Text
  try { A.pressCheck(F, pf, entry); } catch (e) { console.warn('[firma/ki]', e.message); }
  try { A.paper(F, pf, 'presse', { headline: `${pf.name} meldet: ${title}`, title, text }); } catch (e) { console.warn('[firma/ki]', e.message); }
  F.logDecision(pf, { kind: 'press', text: `Pressemitteilung: ${title}` });
  F.touch();
  return F.view(p);
}
/** Mitspieler meldet eine Pressemitteilung (einmal je Spieler), die Spielleitung sieht es in der Firmenübersicht */
export function pressReport(F, p, o = {}) {
  const pf = F.bySymbol(String(o.symbol ?? '')) ?? F.get(o.firm);
  const x = pf?.press?.find((y) => y.id === String(o.id ?? ''));
  if (!x) throw new Error('Diese Pressemitteilung gibt es nicht (mehr)');
  if (pf.holders?.[p.id]) throw new Error('Eigene Pressemitteilungen meldest du nicht – löschen kann sie die Spielleitung');
  x.reports ??= [];
  if (x.reports.includes(p.id)) throw new Error('Du hast diese Pressemitteilung schon gemeldet');
  x.reports.push(p.id);
  if (x.reports.length > 20) x.reports.length = 20;
  F.adminNote(`Pressemitteilung von ${pf.name} gemeldet (${x.reports.length}×): „${x.title}“`, pf.id);
  F.touch();
  return { ok: true };
}
/** Spielleitung: Pressemitteilung löschen, Meldungen verwerfen, Firma sperren oder entsperren */
export function pressAdmin(F, { op, id, pm } = {}) {
  const g = F.g;
  const pf = F.get(id);
  if (!pf) throw new Error('Unbekannte Firma');
  if (op === 'lock' || op === 'unlock') {
    pf.pressLock = op === 'lock';
    F.adminNote(`Spielleitung: Pressemitteilungen von ${pf.name} ${pf.pressLock ? 'gesperrt' : 'wieder erlaubt'}`, pf.id);
    if (pf.pressLock) F.tell(pf, 'Pressemitteilungen gesperrt', 'Die Spielleitung hat Pressemitteilungen eurer Firma bis auf Weiteres gesperrt.');
    F.touch();
    return { firm: pf.id, name: pf.name, lock: pf.pressLock };
  }
  const x = pf.press?.find((y) => y.id === String(pm ?? ''));
  if (!x) throw new Error('Diese Pressemitteilung gibt es nicht (mehr)');
  if (op === 'dismiss') { x.reports = []; F.touch(); return { firm: pf.id, name: pf.name, pm: x.id, dismissed: true }; }
  if (op !== 'delete') throw new Error('Unbekannte Aktion');
  pf.press = pf.press.filter((y) => y !== x);
  const i = g.news?.findIndex?.((n) => n.id === x.nid) ?? -1;
  if (i >= 0) { g.news.splice(i, 1); g.metaDirty = true; }
  const list = g.chronicle?.by?.[pf.symbol];
  if (list && x.ch) { const j = list.findIndex((e) => e.id === x.ch); if (j >= 0) list.splice(j, 1); }
  F.adminNote(`Spielleitung: Pressemitteilung von ${pf.name} gelöscht („${x.title}“)`, pf.id);
  F.tell(pf, 'Pressemitteilung gelöscht', `Die Spielleitung hat eure Pressemitteilung „${x.title}“ entfernt.`);
  F.touch();
  return { firm: pf.id, name: pf.name, pm: x.id, deleted: true };
}
const pressRow = (x) => ({ id: x.id, day: x.day, ts: x.ts, title: x.title, text: x.text });
/** Spielleitung: alle Pressemitteilungen (gemeldete zuerst) */
export function adminPress(F) {
  const out = [];
  for (const pf of F.list) for (const x of pf.press ?? []) out.push({ ...pressRow(x), firm: pf.id, name: pf.name, symbol: pf.symbol, by: x.by, reports: x.reports?.length ?? 0, lock: !!pf.pressLock, ai: x.ai ?? null });
  const flagged = (r) => (r.ai && r.ai.flag !== 'ok' ? 1 : 0);
  return {
    list: out.sort((a, b) => b.reports - a.reports || flagged(b) - flagged(a) || b.ts - a.ts).slice(0, 40),
    locked: F.list.filter((pf) => pf.pressLock && pf.status !== 'closed').map((pf) => ({ id: pf.id, name: pf.name, symbol: pf.symbol })),
    firms: F.active().map((pf) => ({ id: pf.id, name: pf.name, symbol: pf.symbol, lock: !!pf.pressLock })),
  };
}

// ====================================================================== Ansichten
/** vertrauliche Ansicht für die Gründergruppe („Meine Firma“) */
export function view(F, pf, p) {
  const s = F.stockOf(pf);
  if (!s?.fund || pf.status === 'closed') return null;
  const isFounder = pf.owner === p?.id;
  const why = pressWhy(F, pf);
  return {
    cal: calendar(F, pf, s),
    coach: pf.status === 'ipo' ? [] : A.coach(F, pf, coach(F, pf, s)),   // je Hinweis ggf. ein formulierter Satz (ai)
    monthly: monthlyView(F, pf, s),
    bridge: pf.bridge?.hist ?? [],
    press: { list: (pf.press ?? []).map((x) => ({ ...pressRow(x), reports: x.reports?.length ?? 0 })), why: isFounder ? why : 'Pressemitteilungen schreibt der Gründer (Vorstand)', every: pressEvery(F), title: PRESS_TITLE, text: PRESS_TEXT, lock: !!pf.pressLock },
    day: F.g.day,
  };
}
/** öffentliche Angaben (Unternehmensansicht, Firmenporträt, MCP): grobe Brücke nur notiert, Pressemitteilungen */
export function publicView(F, pf, p = null) {
  return {
    bridge: pf.status === 'listed' ? bridgePublic(pf) : null,
    press: (pf.press ?? []).slice(0, 6).map((x) => ({ ...pressRow(x), mine: !!p && (x.reports ?? []).includes(p.id) })),
  };
}

// ====================================================================== Spieler-Aktionen und „Mein Tag“
export function actions(game, need) {
  return {
    firmPress: (p, m) => ({ firm: press(game.firm, need(p), { title: m.title, text: m.text }) }),
    firmPressReport: (p, m) => (pressReport(game.firm, need(p), { symbol: m.symbol, firm: m.firm, id: m.id }), { ok: true }),
  };
}

registerTodo('firmdue', (g, p, ctx) => {
  const F = g.firm;
  const pf = F?.firmOf?.(p.id);
  if (!pf || pf.status === 'closed' || pf.status === 'ipo') return [];
  const s = F.stockOf(pf);
  if (!s?.fund) return [];
  const out = [];
  const target = { view: 'gruender' };
  if (pf.crisis) {
    const left = pf.crisis.due - g.day;
    out.push({ id: `firm-crisis-${pf.crisis.id}`, group: 'urgent', icon: 'warn', title: `${pf.name}: Krise „${R.CRISES[pf.crisis.kind]?.title ?? 'Krise'}“ entscheiden`,
      detail: left <= 0 ? 'Frist endet heute – sonst gilt die schlechteste Reaktion.' : `Noch ${left} Handelstag${left === 1 ? '' : 'e'} Zeit.`, deadline: ctx.dayStart(Math.max(0, left)), target });
  }
  if (pf.subsidy && !X.condOk(pf, pf.subsidy.id)) {
    out.push({ id: `firm-subsidy-${pf.subsidy.id}`, group: 'today', icon: 'alarm', title: `${pf.name}: Förderauflage verletzt`,
      detail: `${R.SUBSIDIES[pf.subsidy.id]?.cond ?? ''} – sonst Rückforderung beim nächsten Quartalsbericht.`, deadline: ctx.dayStart(Math.max(0, s.fund.nextEarningsDay - g.day)), target });
  }
  for (const h of pf.hedges ?? []) {
    if (h.due - g.day <= 1) out.push({ id: `firm-hedge-${h.id}`, group: 'watch', icon: 'timer', title: `${pf.name}: Absicherung ${R.HEDGE[h.inst]?.label ?? h.inst} wird fällig`, detail: 'Abrechnung zum dann gültigen Preis.', target });
  }
  if (pf.owner === p.id && pf.status === 'listed' && !F.windowWhy(pf)) {
    const left = pf.lastReportDay + (F.cfg.firmWindowDays ?? 5) - g.day;
    if (left <= 1) out.push({ id: `firm-window-${pf.reports}`, group: 'watch', icon: 'briefcase', title: `${pf.name}: Handelsfenster schließt ${left <= 0 ? 'heute' : 'morgen'}`, detail: 'Eigengeschäfte nur bis dahin oder bis zur Vorstandssitzung.', target });
  }
  return out;
});

/** Neuaufsetzen der Börse: Handelstage verschieben */
export function shiftDays(pf, d) {
  if (Number.isFinite(pf.pressDay)) pf.pressDay += d;
  for (const x of [...(pf.press ?? []), ...(pf.monthly ?? []), ...(pf.bridge?.hist ?? [])]) if (Number.isFinite(x.day)) x.day += d;
  if (pf.dueSent) for (const k of Object.keys(pf.dueSent)) if (Number.isFinite(pf.dueSent[k])) pf.dueSent[k] += d;
}
