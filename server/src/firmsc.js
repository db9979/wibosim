// Lieferkette der Spielerfirmen (docs/LIEFERKETTE.md): Zustand pf.sc, fester Zufall, Takt, Entscheidungen mit Frist und
// Autopilot, Abweichungsrechnung und – Stufe 0 – die Stückrechnung der Produkte (Stückliste, Preisklasse, Absatz,
// Lagerart, Qualität, Nachfolger). Regeln und Zahlen in scrules.js, Einkaufsindizes in scindex.js.
//
// Grundsätze (Abschnitt 1, 2.6):
//  – Wirkung nur über Firmenkasse (C.book), Gewinnniveau (C.level) und Neubewertung (C.mut), nie auf den Kurs.
//  – Das Gewinnniveau trägt den Plan, die Kasse die Abweichung. Stufe 0 ändert bei Bezugspreisen nichts: Die Wirkung
//    eines Produkts bleibt peak · w (die Stückrechnung zerlegt sie nur in Menge × Stückbeitrag).
//  – Fester Zufall über scRand (hrand aus npcproducts.js) – kein Math.random in diesem Modul.
//  – Spielstände ziehen ohne Sprung nach: Das Anlegen der Stückrechnung bucht nichts und ändert kein Gewinnniveau.
import * as SR from './scrules.js';
import * as R from './firmrules.js';
import * as C from './firmops.js';
import { hash32, hrand } from './npcproducts.js';
import { registerTodo } from './todo.js';
import { clamp, r2, uid } from './util.js';

export const SC_V = 1;
const HIST = 8, LOG = 20;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const r6 = (x) => Math.round(x * 1e6) / 1e6;

// ====================================================================== Zustand
/** spielweiter Zustand (Firms.sc, gespeichert mit meta:firm): Salz des festen Zufalls, Wochenzähler je Firma */
export function init(F, saved) {
  const x = saved && typeof saved === 'object' ? saved : {};
  x.seed = Number.isFinite(x.seed) ? x.seed : hash32(`lieferkette|${F?.g?.season?.n ?? 1}|${F?.g?.day ?? 0}`);
  x.week = x.week && typeof x.week === 'object' ? x.week : {};
  return x;
}
/** höchste aktive Stufe (Einstellung firmScStage, 0–4); ohne Steuerung (firmCtlEnabled) keine Lieferkette */
export function stage(F) { return C.on(F) ? clamp(Math.floor(Number(F.cfg.firmScStage ?? 0)) || 0, 0, 4) : -1; }
/** Zustand an der Firma anlegen; Migrationen je Version (v) */
export function ensure(F, pf) {
  if (!pf.sc || typeof pf.sc !== 'object') pf.sc = { v: SC_V };
  const x = pf.sc;
  x.v ??= SC_V;
  x.stage ??= 0;
  x.auto = { einkauf: 'vorschlag', logistik: 'vorschlag', vertrieb: 'vorschlag', ...(x.auto ?? {}) };
  x.dec ??= [];
  x.log ??= [];
  x.ledger = { einkauf: 0, logistik: 0, vertrieb: 0, ...(x.ledger ?? {}) };
  x.hist ??= [];
  x.oneOff ??= [];
  x.quiet ??= { n: 0, since: F?.g?.day ?? 0 };
  // künftige Stufen: if (x.v < 2) { …; x.v = 2; }
  if (F && pf.status !== 'closed') x.stage = Math.max(0, stage(F));
  return x;
}

// ====================================================================== Fester Zufall (Abschnitt 2.2)
const seedOf = (F) => F?.sc?.seed ?? 0;
/** gleichverteilt in [0, 1), fest je Firma und Schlüssel (Tag, Bereich, Objekt, Zweck) */
export const scRand = (F, pf, ...parts) => hrand(seedOf(F), pf?.id ?? '-', ...parts);
/** standardnormalverteilt (Box-Muller aus zwei festen Zufallszahlen) */
export function scNormal(F, pf, ...parts) {
  const u1 = scRand(F, pf, ...parts, 'n1') + 1e-12, u2 = scRand(F, pf, ...parts, 'n2');
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// ====================================================================== Stufe 0: Produkte (Abschnitt 3)
const bigOf = (pf) => (pf?.growth?.tier ?? 0) >= 2;   // ab Konzern große Einheiten (firmgrowth.TIERS)
/** Quartalsgewinn ohne die Wirkung der laufenden Produkte */
export function baseE(pf, s) {
  const prod = (pf.products ?? []).reduce((a, p) => a * (1 + (p.cur ?? 0)), 1);
  return Math.max(1, C.qE(s) / Math.max(0.01, prod));
}
/** Qualität aus der Projektführung (Befunde, Stufenentscheidungen, Budget, Technikvorstand) und festem Zufall */
export function qualityFor(F, pf, p, x = {}) {
  const trail = Array.isArray(x.trail) ? x.trail : [];
  const tech = R.keyOf?.(pf, 'technik')?.str;
  return SR.qualityOf({ sigs: trail.map((t) => t.sig).filter(Boolean), modes: trail.map((t) => t.mode).filter(Boolean), budget: x.budget ?? 'normal', tech: Number.isFinite(tech) ? tech : null, z: scNormal(F, pf, 'q', p.id) });
}
/**
 * Stückrechnung an einem Produkt anlegen (Migration und Markteinführung). Bucht nichts, ändert kein Gewinnniveau.
 * o.launch: neu eingeführt (Qualität aus o.project, Klasse o.cls); sonst übernommenes Produkt (Qualität 60, zählt nicht
 * für die Zufriedenheit).
 */
export function ensureProduct(F, pf, s, p, o = {}) {
  if (p.u && Array.isArray(p.bill)) return p;
  const big = bigOf(pf);
  p.cls = SR.isCls(p.cls) ? p.cls : SR.isCls(o.cls) ? o.cls : SR.defaultCls(pf.levers?.price);
  if (!Array.isArray(p.bill)) p.bill = SR.pickBill(pf.sector, (slot) => scRand(F, pf, 'bill', p.id, slot));
  p.store ??= SR.storeOf(pf.sector, p.bill, big);
  if (!Number.isFinite(p.q)) {
    if (o.launch) p.q = qualityFor(F, pf, p, o.project ?? {});
    else { p.q = SR.Q_MEAN; p.qOld = true; }
  }
  p.succ ??= null;
  p.pred ??= null;
  const E0 = s?.fund ? baseE(pf, s) : 1;
  p.u = SR.calcUnit({ sector: pf.sector, cls: p.cls, big, peak: p.peak ?? 0, E0 });
  p.V = r2(SR.volumeOf(p.u, p.cur ?? 0));
  p.DB = Math.round(SR.dbOf(p.u, p.cur ?? 0));
  p.Vprev ??= null;
  return p;
}
/**
 * Zielwirkung eines Produkts aufs Gewinnniveau bei Kurvenanteil w: peak · w (= Absatz × Stückbeitrag ÷ E0) plus die
 * auslaufende Kundenübernahme eines Nachfolgers. Ohne Übernahme genau peak · w – Stufe 0 ändert nichts an der Kurve.
 */
export function productT(p, w, age = 0) {
  const t = p.peak * w;
  if (!p.carry?.t0) return t;
  return t + p.carry.t0 * SR.carryFade(age);
}
/** nach jedem Nachführen (firmdepth.step): Absatz und Deckungsbeitrag für die Anzeige */
export function afterStep(p) {
  if (!p.u) return;
  p.Vprev = Number.isFinite(p.V) ? p.V : null;
  p.V = r2(SR.volumeOf(p.u, p.cur ?? 0));
  p.DB = Math.round(SR.dbOf(p.u, p.cur ?? 0));
}
/** Produkte, die ein neues Projekt als Nachfolger ablösen kann: Reife mit ≤ 2 Quartalen Rest oder Rückgang */
export function succCands(pf) {
  const taken = new Set((pf.projects ?? []).map((x) => x.succOf).filter(Boolean));
  return (pf.products ?? []).filter((p) => {
    const c = R.prodCurve((pf.reports ?? 0) - p.r0, p.care ?? 0);
    return !taken.has(p.id) && !p.succ && ((c.phase === 'reife' && (c.left ?? 99) <= 2) || c.phase === 'rueckgang');
  });
}
/**
 * Nachfolger bei der Markteinführung (aus firmdepth.launch): der Vorgänger fällt sofort auf seinen Rest und wird
 * ausgemustert; der Nachfolger übernimmt firmScSuccCarry seines restlichen Absatzes (läuft in vier Quartalen aus) und
 * 30 % seines Qualitätsabstands zu 60. Liefert den Vorgänger (firmdepth ruft step und retire).
 */
export function linkSucc(F, pf, s, p, pred) {
  if (!pred || pred === p) return null;
  const c = R.prodCurve((pf.reports ?? 0) - pred.r0, pred.care ?? 0);
  const K = clamp(Number(F.cfg.firmScSuccCarry ?? 0.5), 0, 1);
  const t0 = SR.carryT({ predW: c.w, residual: R.PROD_RESIDUAL, predPeak: pred.peak ?? 0, K });
  if (t0 > 0) p.carry = { t0: r6(t0), from: pred.id };
  p.pred = pred.id;
  p.predName = pred.name;
  pred.succ = p.id;
  if (!pred.qOld && Number.isFinite(pred.q) && !p.qOld) p.q = SR.inheritQ(p.q, pred.q);
  log(F, pf, 'produkte', 'nachfolger', `${p.name} löst ${pred.name} ab`);
  return pred;
}
/** Preisklasse beim Relaunch wechseln: Menge und Marge neu, Beitrag (und damit das Gewinnniveau) bleibt */
export function setClass(F, pf, s, p, cls) {
  if (!SR.isCls(cls) || p.cls === cls) return false;
  p.cls = cls;
  const E0 = p.u?.E0 ?? baseE(pf, s);
  p.u = SR.calcUnit({ sector: pf.sector, cls, big: p.u?.big ?? bigOf(pf), peak: p.peak ?? 0, E0 });
  p.Vprev = null;
  afterStep(p);
  p.Vprev = null;
  return true;
}
/** Anzeige eines Produkts für die Gründergruppe (Stückrechnung, Stückliste, Qualität, Nachfolger) */
export function productView(pf, p, prods = []) {
  if (!p.u) return {};
  // Aufstieg zum Konzern: laufende Produkte zeigen die große Einheit, gerechnet wird weiter mit der alten (nur Anzeige)
  let u = p.u, shown = false;
  if (bigOf(pf) && !p.u.big) { u = SR.calcUnit({ sector: pf.sector, cls: p.cls, big: true, peak: p.peak ?? 0, E0: p.u.E0 }); shown = u.unit !== p.u.unit; }
  const V = shown ? SR.volumeOf(u, p.cur ?? 0) : p.V;
  const Vprev = shown || !Number.isFinite(p.Vprev) ? null : p.Vprev;
  const cls = SR.CLASSES[p.cls] ?? SR.CLASSES.mittel;
  const st = SR.STORES[p.store] ?? SR.STORES.normal;
  const name = (id) => prods.find((y) => y.id === id)?.name ?? null;
  return {
    cls: p.cls, clsLabel: cls.label, clsShort: cls.short, claim: cls.claim,
    store: p.store, storeLabel: st.label, storeNote: st.note,
    q: p.q, qOld: !!p.qOld,
    unit: u.unit, units: u.units, unitShown: shown, P: r2(u.P), k: r2(u.k), m: r4((u.P - u.k) / u.P), mat: u.mat,
    V: r2(V ?? 0), Vprev: Vprev != null ? r2(Vprev) : null, Vpk: r2(shown ? SR.volumeOf(u, p.peak ?? 0) : p.u.Vpk), DB: Math.round(p.DB ?? 0),
    bill: p.bill.map((b) => ({ in: b.in, label: SR.INDICES[b.in]?.label ?? b.in, share: b.share, via: b.via ?? null })),
    succ: p.succ ?? null, succName: name(p.succ), pred: p.pred ?? null, predName: p.predName ?? name(p.pred),
    carry: p.carry?.t0 ? r4(p.carry.t0 * SR.carryFade((pf.reports ?? 0) - p.r0)) : 0,
  };
}
/** öffentlich: Preisklasse und Lagerart (keine Stückkosten, keine Qualität) */
export function productPublic(p) {
  return p.u ? { cls: SR.CLASSES[p.cls]?.label ?? null, store: SR.STORES[p.store]?.label ?? null } : {};
}

// ====================================================================== Protokoll
function log(F, pf, area, kind, text, eff = null) {
  const x = ensure(F, pf);
  x.log = [{ day: F?.g?.day ?? 0, area, kind, text, ...(eff != null ? { eff } : {}) }, ...x.log].slice(0, LOG);
}

// ====================================================================== Entscheidungen (Abschnitt 2.4, 2.5)
/** Arten je Stufe: apply(F, pf, s, d, opt, by) setzt die gewählte Möglichkeit um (Stufe 1–3 melden sich hier an) */
const KINDS = new Map();
export function registerKind(kind, def) { KINDS.set(kind, def); }
const isRival = (F, pf) => !!F.g?.players?.get?.(pf.owner)?.rival;
const weekOf = (F) => Math.floor((F.g?.day ?? 0) / 5);
function weekN(F, pf) {
  const w = F.sc.week[pf.id];
  return w && w.w === weekOf(F) ? w.n : 0;
}
/**
 * Entscheidung anlegen: im Vorschlagsmodus sichtbar in „Mein Tag“ (Frist, Empfehlung vorausgewählt). Ruhemodus, Rivalen
 * und alles über dem Überlastungsschutz (firmScTodoMax gleichzeitig, firmScWeekMax je Woche) entscheidet der Autopilot
 * sofort. Wichtigere Arten verdrängen beim vollen Stapel die unwichtigste offene (die dann der Autopilot nimmt).
 */
export function addDecision(F, pf, s, d) {
  const x = ensure(F, pf);
  const g = F.g;
  const urgent = SR.prioOf(d.kind) === 0;
  const days = Math.max(1, Math.round(Number(urgent ? F.cfg.firmScEventDays ?? 2 : F.cfg.firmScDays ?? 5)));
  const dec = { id: d.id ?? uid(4), area: d.area ?? 'einkauf', kind: d.kind, ref: d.ref ?? null, title: String(d.title ?? ''), text: String(d.text ?? ''), opts: (d.opts ?? []).map((o) => ({ ...o })), rec: null, due: d.due ?? g.day + days, day: g.day, by: null };
  dec.rec = SR.autoRec({ ...dec, rec: d.rec });
  if (!dec.opts.length || !dec.rec) throw new Error('Entscheidung ohne Möglichkeiten');
  const max = Math.max(1, Math.round(Number(F.cfg.firmScTodoMax ?? 3)));
  const wMax = Math.max(1, Math.round(Number(F.cfg.firmScWeekMax ?? 4)));
  if (x.auto[dec.area] === 'ruhe' || isRival(F, pf) || weekN(F, pf) >= wMax) return resolve(F, pf, s, dec, dec.rec, 'auto', { quiet: true });
  if (x.dec.length >= max) {
    const worst = [...x.dec].sort((a, b) => SR.prioOf(b.kind) - SR.prioOf(a.kind) || b.day - a.day)[0];
    if (!worst || SR.prioOf(worst.kind) <= SR.prioOf(dec.kind)) return resolve(F, pf, s, dec, dec.rec, 'auto', { quiet: true });
    resolve(F, pf, s, worst, worst.rec, 'auto', { quiet: true });
  }
  x.dec.push(dec);
  F.sc.week[pf.id] = { w: weekOf(F), n: weekN(F, pf) + 1 };
  F.touch?.();
  return dec;
}
/** Möglichkeit umsetzen; by: Spieler-ID, 'auto' (Frist, Autopilot) */
function resolve(F, pf, s, d, opt, by, { quiet = false } = {}) {
  const x = ensure(F, pf);
  const o = d.opts.find((y) => y.id === opt) ?? d.opts.find((y) => y.id === d.rec);
  x.dec = x.dec.filter((y) => y.id !== d.id);
  d.by = by;
  d.opt = o?.id ?? null;
  const k = KINDS.get(d.kind);
  if (k?.apply) k.apply(F, pf, s, d, o, by);
  log(F, pf, d.area, d.kind, `${d.title}: ${o?.label ?? '–'}${by === 'auto' ? ' (Autopilot)' : ''}`);
  if (quiet) x.quiet.n++;
  F.touch?.();
  return d;
}
/** Spieler-Aktion firmScDecide {id, opt} */
export function decide(F, p, o = {}) {
  const pf = F.founderFirm(p);
  if (!C.on(F)) throw new Error('Die Lieferkette ist derzeit abgeschaltet');
  const x = ensure(F, pf);
  const d = x.dec.find((y) => y.id === String(o.id ?? ''));
  if (!d) throw new Error('Diese Entscheidung liegt nicht mehr vor');
  const opt = d.opts.find((y) => y.id === String(o.opt ?? ''));
  if (!opt) throw new Error('Bitte eine der Möglichkeiten wählen');
  resolve(F, pf, F.stockOf(pf), d, opt.id, p.id);
  return F.view(p);
}
/** Spieler-Aktion firmScAuto {area, mode}: Vorschlag oder Ruhe je Bereich */
export function setAuto(F, p, o = {}) {
  const pf = F.founderFirm(p);
  if (!C.on(F)) throw new Error('Die Lieferkette ist derzeit abgeschaltet');
  const area = String(o.area ?? ''), mode = String(o.mode ?? '');
  if (!SR.AREAS[area]) throw new Error('Unbekannter Bereich');
  if (!SR.AUTO_MODES[mode]) throw new Error('Bitte „vorschlag“ oder „ruhe“ wählen');
  const x = ensure(F, pf);
  x.auto[area] = mode;
  // Ruhe: offene Entscheidungen des Bereichs übernimmt sofort der Autopilot
  if (mode === 'ruhe') for (const d of x.dec.filter((y) => y.area === area)) resolve(F, pf, F.stockOf(pf), d, d.rec, 'auto', { quiet: true });
  F.logDecision?.(pf, { kind: 'depth', text: `Lieferkette, ${SR.AREAS[area]}: ${mode === 'ruhe' ? 'Ruhemodus (Autopilot)' : 'Vorschläge'}` });
  F.touch?.();
  return F.view(p);
}

// ====================================================================== Takt (Abschnitt 2.9)
/** täglich je Firma: fällige Entscheidungen setzt der Autopilot um (Empfehlung, by 'auto') */
export function day(F, pf) {
  if (stage(F) < 0 || pf.status === 'closed' || pf.status === 'ipo') return;
  const x = ensure(F, pf);
  if (!x.dec.length) return;
  const s = F.stockOf(pf);
  for (const d of [...x.dec]) if (F.g.day > d.due) resolve(F, pf, s, d, d.rec, 'auto');
}
/** spielweit: Wochenzusammenfassung der automatisch getroffenen Entscheidungen */
export function dayAll(F) {
  if (stage(F) < 0) return;
  const g = F.g;
  for (const pf of F.active()) {
    if (pf.status === 'ipo' || !pf.sc) continue;
    const q = pf.sc.quiet;
    if (!q?.n || g.day - (q.since ?? 0) < 5) continue;
    if (!isRival(F, pf)) F.tell(pf, 'Lieferkette diese Woche', `${q.n} ${q.n === 1 ? 'Entscheidung' : 'Entscheidungen'} hat der Autopilot getroffen (Ruhemodus oder viele Anlässe auf einmal). Das Protokoll steht unter „Geschäft → Produkte“.`);
    pf.sc.quiet = { n: 0, since: g.day };
  }
  for (const id of Object.keys(F.sc.week)) if (F.sc.week[id].w < weekOf(F) - 1) delete F.sc.week[id];
}
/**
 * nach jedem Quartalsbericht (firm.js #afterReport, nach firmdepth): Abweichungsrechnung (Stufe 0: leer, die Indizes
 * stehen bei 0), Einmalanteile wesentlicher Ereignisse zurücknehmen.
 */
export function quarter(F, pf, s) {
  if (stage(F) < 0 || !s?.fund) return;
  const x = ensure(F, pf);
  const E = C.qE(s);
  const zero = () => ({ einkauf: 0, logistik: 0, vertrieb: 0 });
  x.hist = [...x.hist, { r: pf.reports, day: F.g.day, E: Math.round(E), plan: zero(), ist: zero(), ab: zero(), capped: zero(), posten: [] }].slice(-HIST);
  // einmalige Ereignisse (Abschnitt 2.8): nach dem Bericht, der sie enthielt, wieder aus dem Gewinnniveau
  const due = x.oneOff.filter((o) => pf.reports > o.r);
  if (due.length) {
    x.oneOff = x.oneOff.filter((o) => !due.includes(o));
    for (const o of due) C.mut(F, pf, s, () => C.level(s, 1 / (1 + o.x) - 1), o.why ?? 'sonst');
  }
}
/** Neuaufsetzen der Börse: Handelstage verschieben */
export function shiftDays(pf, d) {
  const x = pf.sc;
  if (!x) return;
  for (const e of [...(x.dec ?? []), ...(x.log ?? []), ...(x.hist ?? []), ...(x.oneOff ?? [])]) if (Number.isFinite(e.day)) e.day += d;
  for (const e of x.dec ?? []) if (Number.isFinite(e.due)) e.due += d;
  if (x.quiet && Number.isFinite(x.quiet.since)) x.quiet.since += d;
}
/** Firma endet: offene Entscheidungen verfallen */
export function onClose(F, pf) { if (pf.sc) { pf.sc.dec = []; } }

// ====================================================================== Ansichten
/** vertrauliche Ansicht (Gründergruppe) */
export function view(F, pf) {
  if (stage(F) < 0) return null;
  const x = ensure(F, pf);
  const g = F.g;
  return {
    stage: stage(F), auto: { ...x.auto },
    dec: x.dec.map((d) => ({ id: d.id, area: d.area, areaLabel: SR.AREAS[d.area] ?? d.area, kind: d.kind, title: d.title, text: d.text, opts: d.opts, rec: d.rec, due: d.due, left: d.due - g.day })),
    log: x.log.slice(0, 10), hist: x.hist.slice(-4),
    prices: !!F.cfg.firmScPrices,
  };
}
/** Spielleitung: Kennzahlen je Firma */
export function adminRow(F, pf) {
  const x = pf.sc;
  return { dec: x?.dec?.length ?? 0, oneOff: x?.oneOff?.length ?? 0, products: (pf.products ?? []).map((p) => ({ name: p.name, cls: p.cls ?? null, q: p.q ?? null, store: p.store ?? null, V: p.V ?? null, DB: p.DB ?? null, unit: p.u?.unit ?? null, P: p.u ? r2(p.u.P) : null, k: p.u ? r2(p.u.k) : null, bill: (p.bill ?? []).map((b) => `${b.in} ${Math.round(b.share * 100)} %${b.via ? ` (${b.via})` : ''}`).join(', ') })) };
}
/** Diagnose (diagsections firmenLieferkette): ohne Namen */
export function diag(F) {
  const list = (F?.list ?? []).filter((pf) => pf.status !== 'closed');
  const prods = list.flatMap((pf) => pf.products ?? []).filter((p) => p.u);
  const cnt = (fn) => { const o = {}; for (const p of prods) { const k = fn(p) ?? '–'; o[k] = (o[k] ?? 0) + 1; } return o; };
  const fresh = prods.filter((p) => !p.qOld);
  let db = 0, e = 0;
  for (const pf of list) {
    const s = F.stockOf?.(pf);
    if (!s?.fund) continue;
    e += C.qE(s);
    for (const p of pf.products ?? []) db += p.DB ?? 0;
  }
  return {
    stufe: stage(F), preise: !!F.cfg.firmScPrices, produkte: prods.length,
    klassen: cnt((p) => p.cls), lagerarten: cnt((p) => p.store),
    qualitaet: fresh.length ? r2(fresh.reduce((a, p) => a + p.q, 0) / fresh.length) : null, qualitaetNeu: fresh.length,
    nachfolger: prods.filter((p) => p.pred).length, dbJeE: e > 0 ? r4(db / e) : null,
    entscheidungen: { offen: list.reduce((a, pf) => a + (pf.sc?.dec?.length ?? 0), 0), auto: list.reduce((a, pf) => a + (pf.sc?.log ?? []).filter((l) => / \(Autopilot\)$/.test(l.text)).length, 0) },
  };
}

// ====================================================================== „Mein Tag“
registerTodo('firmsc', (g, p, ctx) => {
  const F = g.firm;
  const pf = F?.firmOf?.(p.id);
  if (!pf?.sc?.dec?.length || pf.status === 'closed' || pf.owner !== p.id) return [];
  // höchstens firmScTodoMax Einträge, auch wenn die Spielleitung den Wert gesenkt hat (wichtigste und früheste zuerst)
  const max = Math.max(1, Math.round(Number(F.cfg.firmScTodoMax ?? 3)));
  const list = [...pf.sc.dec].sort((a, b) => SR.prioOf(a.kind) - SR.prioOf(b.kind) || a.due - b.due).slice(0, max);
  return list.map((d) => {
    const left = d.due - g.day;
    return { id: `firm-sc-${d.id}`, group: SR.prioOf(d.kind) === 0 ? 'urgent' : 'today', icon: 'alarm', title: `${pf.name}: ${d.title}`,
      detail: `${SR.AREAS[d.area] ?? 'Lieferkette'} – Empfehlung „${d.opts.find((o) => o.id === d.rec)?.label ?? '–'}“ gilt ${left <= 0 ? 'ab morgen' : `nach ${left} Handelstag${left === 1 ? '' : 'en'}`}.`,
      deadline: ctx.dayStart(Math.max(0, left)), target: { view: 'gruender', area: 'geschaeft/produkte' } };
  });
});
