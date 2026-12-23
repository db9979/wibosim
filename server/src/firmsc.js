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
import * as P from './firmplay.js';   // Quartalsbudget (Einkauf: Zweitlieferant, Lieferantenwechsel)
import { scInside } from './firminside.js';
import { SECTORS } from './world.js';
import { hash32, hrand } from './npcproducts.js';
import { registerTodo } from './todo.js';
import { clamp, r2, uid } from './util.js';
import { STAGES, KINDS, registerKind } from './scstages.js';
import { useOf } from './firmacc.js';   // Buchhaltung Stufe 5: Materialverbrauch des Hauptbuchs je Vorprodukt

export const SC_V = 2;   // 1: Stufe 0 (Produkte), 2: Stufe 1 (Einkauf: sup, stock, plan, buy); 3: Stufe 2 (firmlog.js, LOG_V)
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
  if (!pf.sc || typeof pf.sc !== 'object') pf.sc = { v: 1 };
  const x = pf.sc;
  x.v ??= 1;   // Stufe 1 hebt auf 2, sobald die Lieferanten angelegt sind (ensureSup)
  x.stage ??= 0;
  x.auto = { einkauf: 'vorschlag', logistik: 'vorschlag', vertrieb: 'vorschlag', ...(x.auto ?? {}) };
  x.dec ??= [];
  x.log ??= [];
  x.ledger = { einkauf: 0, logistik: 0, vertrieb: 0, ...(x.ledger ?? {}) };
  x.hist ??= [];
  x.oneOff ??= [];
  x.quiet ??= { n: 0, since: F?.g?.day ?? 0 };
  // Stufe 1 (v 2): Lieferanten, Bestand und Plan legt ensureSup an, sobald der Einkauf aktiv ist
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

/**
 * Weitere Stufen melden sich hier an (Stufe 2: firmlog.js) – so bleibt dieses Modul frei von ihren Einzelheiten:
 * {day(F, pf, s), quarter(F, pf, s, entry), shift(pf, d), view(F, pf), adminRow(F, pf), diag(F, list), close(F, pf),
 *  holdRate(F, pf, store) → Lagerkosten je Quartal ohne Finanzierung oder null, stockCap(F, pf) → Tage oder null}
 */
// Register in scstages.js (ohne Importe): firmlog.js meldet sich womöglich über den Importkreis, bevor dieses Modul läuft
export { registerStage, registerKind } from './scstages.js';
const hook = (k, ...a) => { for (const d of STAGES) if (d[k]) { const v = d[k](...a); if (v != null) return v; } return null; };
export const logEntry = log;
/** Haken einer Stufe abfragen (Stufe 3: dAr – Forderungen über dem Grundwert für firmlog.wcNow) */
export const stageHook = (k, ...a) => hook(k, ...a);

// ====================================================================== Stufe 4: Zuständigkeiten (Abschnitt 7.4)
// Nur das Nachschlagen steht hier (firmroles.js meldet sich über scstages an und verwaltet pf.roles): So prüfen Einkauf,
// Logistik und Vertrieb die Berechtigung, ohne firmroles.js zu importieren (Importkreis).
/** Rollen aktiv: Stufe 4 und Einstellung firmScRoles */
export const rolesOn = (F) => stage(F) >= 4 && F?.cfg?.firmScRoles !== false;
/** zuständiger Mitgründer eines Bereichs (Spieler-ID) oder null; nur gültige Mitgründer dieser Firma zählen */
export function areaPid(F, pf, area) {
  if (!rolesOn(F)) return null;
  const pid = pf?.roles?.[area]?.pid;
  return pid && pf.holders?.[pid]?.role === 'cofounder' ? pid : null;
}
/** Bereiche, in denen ein Spieler entscheiden darf (Gründer: alle; Mitgründer: seine Bereiche) */
export function areasOf(F, pf, pid) {
  if (!pf || !pid) return [];
  if (pf.owner === pid) return Object.keys(SR.AREAS);
  return Object.keys(SR.AREAS).filter((a) => areaPid(F, pf, a) === pid);
}
/**
 * Berechtigung für Aktionen eines Bereichs (statt F.founderFirm): Gründer immer, Mitgründer nur im zugewiesenen Bereich
 * (Stufe 4). Wirft mit verständlicher Meldung.
 */
export function areaFirm(F, p, area) {
  const pf = F.firmOf ? F.firmOf(p.id) : null;
  if (pf && pf.owner !== p.id) {
    if (areaPid(F, pf, area) === p.id) return pf;
    if (rolesOn(F)) throw new Error(`Das darf nur der Gründer (Vorstand) oder wer für ${SR.AREAS[area] ?? 'diesen Bereich'} zuständig ist`);
  }
  return F.founderFirm(p);
}
/** Mein Tag: sieht dieser Spieler die Einträge eines Bereichs als Aufgabe? (zuständig, sonst der Gründer) */
export function todoOwner(F, pf, p, area) {
  const pid = areaPid(F, pf, area);
  return pid ? pid === p.id : pf.owner === p.id;
}

// ====================================================================== Entscheidungen (Abschnitt 2.4, 2.5)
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
  // d.auto: Überlastungsschutz einer Stufe (Vertrieb: höchstens firmScDealMax gleichzeitig sichtbar)
  if (d.auto === true || x.auto[dec.area] === 'ruhe' || isRival(F, pf) || weekN(F, pf) >= wMax) return resolve(F, pf, s, dec, dec.rec, 'auto', { quiet: true });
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
  if (quiet) { x.quiet.n++; x.quiet.a = { ...(x.quiet.a ?? {}), [d.area]: (x.quiet.a?.[d.area] ?? 0) + 1 }; }
  if (x.stat) { if (by === 'auto') { x.stat.auto++; if (!quiet) x.stat.missed++; } else x.stat.player++; }
  for (const st of STAGES) st.resolved?.(F, pf, d, by, quiet);   // Stufe 4: Zuständige (verpasste Fristen, Hinweis)
  F.touch?.();
  return d;
}
/** Spieler-Aktion firmScDecide {id, opt} */
export function decide(F, p, o = {}) {
  const own = F.firmOf ? F.firmOf(p.id) : null;
  const d0 = own?.sc?.dec?.find((y) => y.id === String(o.id ?? ''));
  const pf = areaFirm(F, p, d0?.area ?? 'einkauf');   // Stufe 4: auch der Zuständige des Bereichs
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
  const area = String(o.area ?? ''), mode = String(o.mode ?? '');
  const pf = areaFirm(F, p, Object.hasOwn(SR.AREAS, area) ? area : 'einkauf');
  if (!C.on(F)) throw new Error('Die Lieferkette ist derzeit abgeschaltet');
  if (!Object.hasOwn(SR.AREAS, area)) throw new Error('Unbekannter Bereich');
  if (!Object.hasOwn(SR.AUTO_MODES, mode)) throw new Error('Bitte „vorschlag“ oder „ruhe“ wählen');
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
  // Stufe 1: Einkauf (Preise, Störungen, Versorgung)
  if (buyOn(F)) { const s = F.stockOf(pf); if (s?.fund) buyDay(F, pf, s); }
  if (STAGES.length) { const s = F.stockOf(pf); if (s?.fund) for (const d of STAGES) d.day?.(F, pf, s); }   // Stufe 2: Logistik
  if (!x.dec.length) return;
  const s = F.stockOf(pf);
  for (const d of [...x.dec]) if (F.g.day > d.due) resolve(F, pf, s, d, d.rec, 'auto');
}
/** wo das Protokoll der automatisch getroffenen Entscheidungen steht (Reiter je Bereich; ohne eigenen Reiter: Produkte) */
const AREA_TAB = { einkauf: 'Geschäft → Einkauf & Lager', logistik: 'Geschäft → Einkauf & Lager', vertrieb: 'Geschäft → Kunden' };
function quietWhere(q) {
  const tabs = [...new Set(Object.keys(q.a ?? { einkauf: 1 }).map((a) => AREA_TAB[a] ?? 'Geschäft → Produkte'))];
  return tabs.map((t) => `„${t}“`).join(' und ');
}
/** spielweit: Wochenzusammenfassung der automatisch getroffenen Entscheidungen */
export function dayAll(F) {
  if (stage(F) < 0) return;
  const g = F.g;
  for (const pf of F.active()) {
    if (pf.status === 'ipo' || !pf.sc) continue;
    const q = pf.sc.quiet;
    if (!q?.n || g.day - (q.since ?? 0) < 5) continue;
    if (!isRival(F, pf)) F.tell(pf, 'Lieferkette diese Woche', `${q.n} ${q.n === 1 ? 'Entscheidung' : 'Entscheidungen'} hat der Autopilot getroffen (Ruhemodus oder viele Anlässe auf einmal). Das Protokoll steht unter ${quietWhere(q)}.`);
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
  const entry = { r: pf.reports, day: F.g.day, E: Math.round(E), plan: zero(), ist: zero(), ab: zero(), capped: zero(), posten: [] };
  if (buyOn(F)) buyQuarter(F, pf, s, entry);   // Stufe 1: Abweichung Einkauf, Plan, Vertragsende, Schwankungsbudget
  else if (s.fund.scVar != null) delete s.fund.scVar;
  for (const d of STAGES) d.quarter?.(F, pf, s, entry);   // Stufe 2: Abweichung Logistik, Kapitalbindung
  x.hist = [...x.hist, entry].slice(-HIST);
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
  for (const y of x.sup ?? []) {
    if (Number.isFinite(y.since)) y.since += d;
    if (y.out && Number.isFinite(y.out.until)) y.out.until += d;
    if (y.out && Number.isFinite(y.out.day)) y.out.day += d;
    if (y.spec && Number.isFinite(y.spec.until)) y.spec.until += d;
  }
  for (const st of STAGES) st.shift?.(pf, d);
}
/** Firma endet: offene Entscheidungen verfallen */
export function onClose(F, pf) { if (pf.sc) { pf.sc.dec = []; for (const d of STAGES) d.close?.(F, pf); } }

// ====================================================================== Stufe 1: Einkauf (Abschnitt 4)
// Lieferanten mit Anteil, Liefertreue, Qualität, Auf-/Abschlag und Vertrag; Preise aus den Einkaufsindizes; Störungen
// (Teil-, Totalausfall, Insolvenz, Qualitätsmangel, Sonderkondition) mit festem Zufall; Lücken schließen Bestand,
// Zweitlieferant und Spotmarkt. Das Gewinnniveau trägt den Plan (Bezugspreise, Planquoten für Ausfälle und Nacharbeit,
// Standardbestand, Standardverträge); die Kasse bucht je Quartalsbericht die Abweichung, gedeckelt. Strukturelle
// Änderungen (anderer Lieferant, Zweitlieferant) wirken dauerhaft über C.level. Nie auf den Kurs, nie zurück in die
// Computerfirma (Einkäufe ändern nichts an ihren Zahlen).
/** Einkauf aktiv (Stufe ≥ 1; ohne Steuerung keine Lieferkette) */
export const buyOn = (F) => stage(F) >= 1;
const qdOf = (F) => Math.max(1, Number(F.cfg.quarterDays ?? 21));
const pricedIn = (i) => !!SR.INDICES[i] && !SR.INDICES[i].via;
const xOf = (F, i) => { const v = pricedIn(i) ? F.g?.scIndex?.x?.(i) : 0; return Number.isFinite(v) ? v : 0; };
const regionKeys = () => Object.keys(R.REGIONS);
/** Lagerart des Einkaufs einer Firma (Branchenstückliste) */
export function buyStore(pf) {
  const inputs = Object.entries(SR.scOf(pf.sector).inputs).map(([k, w]) => ({ in: k, share: w }));
  return SR.storeOf(pf.sector, inputs, bigOf(pf));
}
const passOnOf = (pf, cls) => SR.passOn(cls, SECTORS[pf.sector]?.pricing ?? 0.5);
const pricingOf = (pf) => SECTORS[pf.sector]?.pricing ?? 0.5;
/** Standardvertrag der Branche: Rahmenvertrag ab Preissetzungsmacht 0,6, sonst Spot (Abschnitt 4.3) */
export const frameStd = (pf) => pricingOf(pf) >= 0.6;

/**
 * Plan eines Quartals aus Stammgeschäft und Produkten: Bedarf je Vorprodukt (€ je Quartal, × EXPO_K), Deckungsbeitrag je
 * Posten mit seiner Stückliste, Weitergabe π (nach Bedarf gewichtet). Ändert nichts an Kasse oder Gewinnniveau.
 */
export function planOf(F, pf, s) {
  const sc = SR.scOf(pf.sector);
  const E0 = s?.fund ? baseE(pf, s) : 1;
  const tot = Object.values(sc.inputs).reduce((a, w) => a + w, 0) || 1;
  const need = {};
  const base = SR.EXPO_K * sc.matK * R.COST_BASE * E0;
  for (const [i, w] of Object.entries(sc.inputs)) need[i] = (base * w) / tot;
  let piW = base * passOnOf(pf, SR.defaultCls(pf.levers?.price)), wSum = base;
  const items = [{ id: 'base', db: SR.BASE_DB * E0, ins: Object.keys(sc.inputs) }];
  for (const p of pf.products ?? []) {
    if (!p.u || !(p.DB > 0) || !(p.u.P > p.u.k)) continue;
    const m = (p.u.P - p.u.k) / p.u.P;
    const spend = (SR.EXPO_K * p.DB * (1 - m) / m) * (p.u.mat ?? sc.matK);
    for (const b of p.bill ?? []) need[b.in] = (need[b.in] ?? 0) + spend * b.share;
    piW += spend * passOnOf(pf, p.cls); wSum += spend;
    items.push({ id: p.id, db: p.DB, ins: (p.bill ?? []).map((b) => b.in) });
  }
  for (const k of Object.keys(need)) need[k] = Math.round(need[k]);
  return { need, items: items.map((x) => ({ ...x, db: Math.round(x.db) })), pi: r4(piW / Math.max(1, wSum)), E0: Math.round(E0) };
}
/** Bestandswert-Kosten je Quartal (Lagerart + Finanzierung) für Bestände in Tagen (Bezug RT_QD) */
function holdOf(F, pf, need, days) {
  // ab Stufe 2: Lagerart samt Kühllager/Halle, die Finanzierung läuft über die Kapitalbindung (firmlog.js)
  const rate = hook('holdRate', F, pf, buyStore(pf)) ?? SR.holdRate(buyStore(pf), Number(F.cfg.firmScHoldK ?? 0.0125));
  let h = 0;
  for (const [i, n] of Object.entries(need)) h += (n * Math.max(0, days[i] ?? 0) / SR.RT_QD) * rate;
  return h;
}
const stdDays = (pf, need) => Object.fromEntries(Object.keys(need).map((i) => [i, SR.stockStd(i, buyStore(pf))]));
/** Lagerkosten neu rechnen (Stufe 2: Lagerart, Kühllager, Halle): Plan und das laufende Quartal im selben Satz – kein Sprung */
export function refreshHold(F, pf, oldRate, newRate) {
  const x = pf.sc;
  if (!x?.plan) return;
  x.plan.hold = Math.round(holdOf(F, pf, x.plan.need, stdDays(pf, x.plan.need)));
  if (x.buy && oldRate > 0 && Number.isFinite(newRate)) x.buy.hold *= newRate / oldRate;
}
/** heutiger Lagerkostensatz des Einkaufs (Anteil am Bestandswert je Quartal) */
export const holdRateOf = (F, pf) => hook('holdRate', F, pf, buyStore(pf)) ?? SR.holdRate(buyStore(pf), Number(F.cfg.firmScHoldK ?? 0.0125));
/** Bestandswert (€) je Vorprodukt bei den heutigen bzw. den üblichen Bestandstagen (Stufe 2: Vorräte, Verderb) */
export function stockValue(F, pf, std = false) {
  const x = pf.sc;
  if (!x?.plan || !x.stock) return 0;
  let v = 0;
  for (const [i, n] of Object.entries(x.plan.need)) v += (n * Math.max(0, std ? SR.stockStd(i, buyStore(pf)) : (x.stock[i]?.days ?? 0))) / SR.RT_QD;
  return v;
}
/** von einem Lieferanten gedeckter Bedarf je Quartal (nur Vorprodukte mit Preis) */
const coveredOf = (x, sup) => Object.entries(sup.ins).reduce((a, [i, w]) => a + (pricedIn(i) ? (x.plan.need[i] ?? 0) * w : 0), 0);
/** erwartete Rahmengebühr je Quartal unter Standardverträgen (steckt im Plan) */
function feeStd(F, pf, x) {
  if (!frameStd(pf)) return 0;
  const rate = Number(F.cfg.firmScFrameFee ?? 0.0015);
  return x.sup.reduce((a, sup) => a + (sup.con?.prepaid ? 0 : rate * coveredOf(x, sup)), 0);
}

/** öffentliche Liefertreue einer notierten Computerfirma (Abschnitt 4.5) – nur aus öffentlichen Daten */
export function npcRel(F, sym) {
  const g = F.g;
  const st = g?.stocks?.get?.(sym);
  if (!st || st.delisted) return { rel: null, warn: true, gone: true };
  const n = Number.isFinite(st.fund?.cr?.n) ? st.fund.cr.n : 8;
  let rel = 92 - 2 * Math.max(0, n - 8);
  if ((g.pop?.strikes ?? []).some((k) => k.sector === st.sector && !k.silent && k.until >= g.day)) rel -= 10;
  if ((g.chronicle?.list?.(sym, 30) ?? []).some((e) => e.kind === 'warning' && g.day - (e.day ?? -99) <= 30)) rel -= 5;
  const deals = g.merger?.deals ?? g.merger?.state?.deals ?? [];
  const warn = n >= 14 || deals.some((d) => d.target === sym);
  return { rel: clamp(rel, 40, 98), warn, gone: false };
}
/** Kandidaten (Computerfirmen) für ein Vorprodukt: notiert, nicht eingestellt, keine Spielerfirma */
function npcCands(F, pf, input, taken) {
  return (SR.SUP_NPC[input] ?? []).filter((sym) => {
    const st = F.g?.stocks?.get?.(sym);
    return st && !st.delisted && st.symbol !== pf.symbol && !F.bySymbol?.(sym) && !taken.has(sym);
  });
}
/** neuer Lieferant (Anlegen, Angebote): erfunden oder Computerfirma; key: Schlüssel des festen Zufalls */
function makeSup(F, pf, input, key, taken, { npcOk = true } = {}) {
  const u = (...k) => scRand(F, pf, 'sup', key, ...k);
  const cands = npcOk ? npcCands(F, pf, input, taken) : [];
  let npc = null, name, rel;
  if (cands.length && u('npc') < Number(F.cfg.firmScNpcSupP ?? 0.4)) {
    npc = cands[Math.min(cands.length - 1, Math.floor(u('pick') * cands.length))];
    taken.add(npc);
    name = F.g.stocks.get(npc).name;
    rel = npcRel(F, npc).rel ?? 85;
  } else {
    for (let t = 0; t < 6; t++) { name = SR.supName(input, (slot) => u('name', t, slot)); if (!taken.has(name)) break; }
    taken.add(name);
    rel = Math.round(SR.REL_RANGE[0] + u('rel') * (SR.REL_RANGE[1] - SR.REL_RANGE[0]));
  }
  const qual = Math.round(SR.QUAL_RANGE[0] + u('qual') * (SR.QUAL_RANGE[1] - SR.QUAL_RANGE[0]));
  const rk = regionKeys();
  return {
    id: `s${hash32(`${pf.id}|${key}`).toString(36).slice(0, 6)}`, name, npc, kind: input,
    region: rk[Math.min(rk.length - 1, Math.floor(u('region') * rk.length))],
    ins: {}, rel, qual, sur: SR.surOf(rel, qual, u('sur')),
    con: { kind: 'spot', lock: null, end: null, fee: 0, q: 0 }, pay: 30, since: F.g?.day ?? 0, flags: { warn: false }, out: null, spec: null,
  };
}
/** Rahmenvertrag abschließen: Preis = mittlerer Terminpreis der Laufzeit, Gebühr aus der Kasse (fee: false = beim Anlegen) */
export function lockFrame(F, pf, s, x, sup, q, { fee = true } = {}) {
  const h = q * qdOf(F);
  const lock = {};
  for (const i of Object.keys(sup.ins)) if (pricedIn(i)) lock[i] = r6(F.g?.scIndex?.avgForward?.(i, h) ?? 1);
  let paid = 0;
  if (fee && s?.fund) {
    paid = SR.frameFee(Number(F.cfg.firmScFrameFee ?? 0.0015), q, coveredOf(x, sup), R.keyHedge?.(pf) ?? 1);
    if (paid > 1) { bookBuy(F, pf, s, -paid); if (x.buy) x.buy.fee = (x.buy.fee ?? 0) + paid; }
  }
  sup.con = { kind: 'rahmen', lock, end: (pf.reports ?? 0) + q, fee: Math.round(paid), q };
}
/**
 * Vorzeitiger Ausstieg aus einem laufenden Rahmenvertrag (Spot, Wechsel): Liegt der Terminpreis der Restlaufzeit unter dem
 * festen Preis, zahlt die Firma den Unterschied für den gedeckten Bedarf der Restlaufzeit (Ablösung zum Marktwert, wie die
 * Weitergabe an die Kunden gewichtet). Sonst ließe sich der feste Preis nach jedem Preisrückgang billig neu festschreiben
 * (Ratsche: Ausstieg nur, wenn er sich lohnt). Liegt der Terminpreis darüber, gibt es nichts zurück. Gibt den Betrag zurück.
 */
export function frameExit(F, pf, s, x, sup) {
  const cost = frameExitCost(F, pf, x, sup);
  if (cost >= 1 && s?.fund) bookBuy(F, pf, s, -cost);
  return Math.round(cost);
}
/** Ablösebetrag eines laufenden Rahmenvertrags (nur rechnen; 0, wenn der feste Preis nicht über dem Terminpreis liegt) */
export function frameExitCost(F, pf, x, sup) {
  const con = sup.con;
  if (con?.kind !== 'rahmen' || !con.lock || !((con.end ?? 0) > (pf.reports ?? 0))) return 0;
  const qd = qdOf(F);
  const left = Math.max(1, (con.end - (pf.reports ?? 0)) * qd - Math.min(qd, x.buy?.n ?? 0));
  let v = 0;
  for (const [i, lk] of Object.entries(con.lock)) {
    if (!pricedIn(i) || !Number.isFinite(lk)) continue;
    const fw = F.g?.scIndex?.avgForward?.(i, left) ?? 1;
    v += (x.plan.need[i] ?? 0) * (sup.ins[i] ?? 0) * (left / qd) * (lk - fw);
  }
  const cost = Math.max(0, v * (1 - (x.plan.pi ?? 0)));
  return Number.isFinite(cost) ? cost : 0;
}
function bookBuy(F, pf, s, v, run = false) {
  if (!s?.fund || !Number.isFinite(v) || Math.abs(v) < 1) return;
  C.mut(F, pf, s, () => (run ? C.bookRun(F, pf, s, v) : C.book(F, pf, s, v)), 'einkauf');
  pf.sc.ledger.einkauf = Math.round((pf.sc.ledger.einkauf ?? 0) + v);
}
function newBuyAcc() { return { n: 0, on: 0, c: {}, lost: 0, prem: 0, rework: 0, hold: 0, inside: 0, fee: 0, age: {}, av: {}, mode: {} }; }

/**
 * Lieferanten anlegen (Migration Stufe 0 → 1 und Neugründung; Abschnitt 4.3). Fester Zufall, also bei beiden gleich. Kein
 * C.level, keine Buchung: Die Lieferanten beim Umstellen sind genau „der Plan“ (plan.sur = mengengewichteter Aufschlag).
 */
export function ensureSup(F, pf, s) {
  const x = ensure(F, pf);
  if (Array.isArray(x.sup) && x.plan) return x;
  if (!s?.fund) return x;
  const P = planOf(F, pf, s);
  const ins = Object.keys(P.need).filter((i) => P.need[i] > 0).sort((a, b) => P.need[b] - P.need[a]);
  const taken = new Set();
  const n = clamp(SR.SUP_N[0] + Math.floor(scRand(F, pf, 'sup', 'n') * (SR.SUP_N[1] - SR.SUP_N[0] + 1)), SR.SUP_N[0], SR.SUP_N[1]);
  const sups = [];
  for (let j = 0; j < n; j++) {
    const main = j < ins.length;
    const input = main ? ins[j] : ins[(j - ins.length) % ins.length];
    sups.push(makeSup(F, pf, input, `a${j}`, taken));
  }
  // Hauptlieferant je Vorprodukt (reihum), übrige Lieferanten als Zweitlieferant (30 %) der größten Vorprodukte
  ins.forEach((i, k) => { sups[k % n].ins[i] = 1; });
  for (let j = ins.length; j < n; j++) {
    const i = ins[(j - ins.length) % ins.length];
    const main = sups.find((y) => (y.ins[i] ?? 0) >= 0.5);
    if (!main || sups[j].ins[i]) continue;
    main.ins[i] = r4(1 - SR.SECOND.share); sups[j].ins[i] = SR.SECOND.share;
  }
  const live = sups.filter((y) => Object.keys(y.ins).length);
  x.sup = live;
  x.plan = { need: P.need, items: P.items, pi: P.pi, sur: {}, l: SR.PLAN_L[SR.scOf(pf.sector).loop] ?? SR.PLAN_L.voll, rw: 0, hold: 0, fee: 0, r0: pf.reports ?? 0 };
  // Standardverträge: Branchen mit Preissetzungsmacht ≥ 0,6 im Rahmenvertrag (gestaffelt), sonst Spot
  // (beim Umstellen als bezahlt: Ihre Gebühr steckt im heutigen Gewinnniveau, die Gutschrift im Plan beginnt erst mit der Verlängerung)
  if (frameStd(pf)) live.forEach((sup, k) => { lockFrame(F, pf, s, x, sup, 2, { fee: false }); sup.con.end = (pf.reports ?? 0) + 1 + (k % 4); sup.con.prepaid = true; });
  x.stock = {};
  const store = buyStore(pf);
  for (const i of Object.keys(P.need)) { const t = SR.stockStd(i, store); x.stock[i] = { days: t, tgt: t }; }
  syncPlan(F, pf, s, x, { init: true });
  // Deckung beim Anlegen (Standard): Bezug für die Krise „Lieferengpass“ – eine Firma mit Standardverträgen zahlt dasselbe wie vorher
  x.plan.cover0 = Object.fromEntries(Object.keys(P.need).map((i) => [i, r4(SR.crisisCover(x.stock[i]?.tgt ?? 0, secondOf(x, i).reduce((a, y) => a + (y.ins[i] ?? 0), 0)))]));
  x.buy = newBuyAcc();
  x.ev ??= {};
  x.stat ??= { player: 0, auto: 0, missed: 0 };
  x.v = Math.max(x.v ?? 1, 2);
  log(F, pf, 'einkauf', 'anlegen', `Einkauf eingerichtet: ${live.length} Lieferanten, ${live.filter((y) => y.npc).length} davon börsennotiert`);
  return x;
}
/** Plan nachführen (nach jedem Bericht): Bedarf, Deckungsbeiträge, π, Standardkosten. init: auch Aufschlag und Nacharbeit festschreiben */
function syncPlan(F, pf, s, x, { init = false } = {}) {
  const P = planOf(F, pf, s);
  const pl = x.plan;
  // neue Vorprodukte (neues Produkt mit anderer Stückliste): Hauptlieferant anlegen, Bestand nach Standard
  for (const i of Object.keys(P.need)) {
    if (!(P.need[i] > 0)) continue;
    if (!x.sup.some((y) => (y.ins[i] ?? 0) > 0)) {
      const taken = new Set(x.sup.flatMap((y) => [y.name, y.npc].filter(Boolean)));
      const sup = makeSup(F, pf, i, `n${i}${pf.reports ?? 0}`, taken);
      sup.ins[i] = 1;
      x.sup.push(sup);
      if (frameStd(pf)) { lockFrame(F, pf, s, x, sup, 2, { fee: false }); sup.con.prepaid = true; }
      pl.sur[i] = sup.sur;
    }
    if (!x.stock[i]) { const t = SR.stockStd(i, buyStore(pf)); x.stock[i] = { days: t, tgt: t }; }
  }
  pl.need = P.need; pl.items = P.items; pl.pi = P.pi;
  pl.hold = Math.round(holdOf(F, pf, P.need, stdDays(pf, P.need)));
  pl.fee = Math.round(feeStd(F, pf, x));
  if (init) {
    for (const i of Object.keys(P.need)) pl.sur[i] = r6(x.sup.reduce((a, y) => a + (y.ins[i] ?? 0) * y.sur, 0));
    const tot = Object.values(P.need).reduce((a, v) => a + v, 0) || 1;
    for (const y of x.sup) y.w = r4(Object.entries(y.ins).reduce((a, [i, w]) => a + (P.need[i] ?? 0) * w, 0) / tot);
    pl.rw = SR.planRw(x.sup, Number(F.cfg.firmScDefectK ?? 0.3));
  } else {
    const tot = Object.values(P.need).reduce((a, v) => a + v, 0) || 1;
    for (const y of x.sup) y.w = r4(Object.entries(y.ins).reduce((a, [i, w]) => a + (P.need[i] ?? 0) * w, 0) / tot);
  }
  syncRisk(F, pf, s, x);
}
/** Materialteil des offenen Preisrisikos gegenüber Standardverträgen (firmrisk.openRisk liest pf.sc.risk.d) */
function syncRisk(F, pf, s, x) {
  const E = s?.fund ? C.qE(s) : 1;
  const frame = {}, std = {};
  for (const i of Object.keys(x.plan.need)) {
    frame[i] = x.sup.reduce((a, y) => a + (y.con?.kind === 'rahmen' && y.con.lock?.[i] != null ? (y.ins[i] ?? 0) : 0), 0);
    std[i] = frameStd(pf) ? 1 : 0;
  }
  const m = SR.materialRisk(x.plan.need, E, frame, R.COST_BASE), m0 = SR.materialRisk(x.plan.need, E, std, R.COST_BASE);
  x.risk = { m: r4(m), d: r4(m - m0) };
}
/** Teil des Vorprodukts i, den ein Lieferant liefert, und ob er im Rahmenvertrag ist */
const framed = (sup, i) => sup.con?.kind === 'rahmen' && sup.con.lock?.[i] != null;
const secondOf = (x, i) => x.sup.filter((y) => (y.ins[i] ?? 0) > 0 && (y.ins[i] ?? 0) < 0.5);
const mainOf = (x, i) => [...x.sup].filter((y) => (y.ins[i] ?? 0) > 0).sort((a, b) => (b.ins[i] ?? 0) - (a.ins[i] ?? 0))[0] ?? null;
/** Deckungsbeitrag der Posten, die Vorprodukt i brauchen (€ je Quartal) */
const dbUsing = (x, i) => (x.plan.items ?? []).reduce((a, it) => a + (it.ins.includes(i) ? Math.max(0, it.db) : 0), 0);
/** Empfehlung des Autopiloten bei einer Lücke im Vorprodukt i (je Tag Lücke: Spot-Aufschlag gegen entgangenen Beitrag) */
function autoMode(F, x, i) {
  const prem = Number(F.cfg.firmScSpotPrem ?? 0.3);
  return SR.recAusfall({ spotCost: (x.plan.need[i] ?? 0) * prem * (1 + xOf(F, i)), lostDb: dbUsing(x, i), second: secondOf(x, i).some((y) => !y.out) });
}

/** ein Handelstag Einkauf: Preise mitschreiben, Störungen würfeln, Lücken schließen, Bestand nachfüllen */
export function buyDay(F, pf, s) {
  const x = ensureSup(F, pf, s);
  if (!x.sup || !x.plan) return;
  const g = F.g, day = g.day, qd = qdOf(F), dsc = SR.dayScale(qd);
  const b = (x.buy ??= newBuyAcc());
  const E = C.qE(s);
  b.n++;
  const on = (pf.reports ?? 0) - (x.plan.r0 ?? 0) >= SR.FIRST_EVENT_R;
  if (on) b.on++;
  // 1) Lieferanten: öffentliche Lage der Computerfirmen, Ende von Störungen und Sonderkonditionen, neue Ereignisse
  for (const sup of [...x.sup]) {
    if (sup.out && sup.out.until != null && day >= sup.out.until) { log(F, pf, 'einkauf', 'ende', `${sup.name} liefert wieder voll`); sup.out = null; }
    if (sup.spec && day >= sup.spec.until) sup.spec = null;
    if (sup.npc) {
      const r = npcRel(F, sup.npc);
      if (r.gone) { if (sup.out?.kind !== 'insolvenz') supEvent(F, pf, s, sup, 'insolvenz'); continue; }
      sup.rel = clamp(r.rel + (sup.payRel ?? 0), 40, 98);   // Stufe 2: längeres Zahlungsziel kostet Liefertreue
      if (r.warn && !sup.flags.warn) { sup.flags.warn = true; warnDecision(F, pf, s, sup); }
      else if (!r.warn) sup.flags.warn = false;
    }
    const rr = (k) => scRand(F, pf, 'sup', sup.id, day, k);
    if (on && !sup.out) {
      const warnK = sup.flags.warn ? 4 : 1;
      if (rr('total') < (Number(F.cfg.firmScFailP ?? 0.02) * warnK) / qd) supEvent(F, pf, s, sup, 'total');
      else if (!sup.npc && rr('insolv') < Number(F.cfg.firmScInsolvP ?? 0.006) / qd) supEvent(F, pf, s, sup, 'insolvenz');
      else if (rr('teil') < ((1 - sup.rel / 100) * Number(F.cfg.firmScPartialK ?? 0.6)) / qd) supEvent(F, pf, s, sup, 'teil');
    }
    if (on && rr('mangel') < ((1 - sup.qual / 100) * Number(F.cfg.firmScDefectK ?? 0.3)) / qd) {
      const k = SR.DEFECT[0] + rr('mangelK') * (SR.DEFECT[1] - SR.DEFECT[0]);
      const v = k * E * (sup.w ?? 0);
      b.rework += v;
      count(x, 'mangel');
      log(F, pf, 'einkauf', 'mangel', `Qualitätsmangel bei ${sup.name}: Nacharbeit ${fmtE(v)}`, Math.round(-v));
    }
    if (!sup.spec && rr('sonder') < SR.SPEC.p / qd) {
      sup.spec = { d: SR.SPEC.d, until: day + SR.SPEC.q * qd };
      count(x, 'sonder');
      log(F, pf, 'einkauf', 'sonder', `${sup.name} gewährt eine Sonderkondition (−${Math.round(SR.SPEC.d * 100)} % für ${SR.SPEC.q} Quartale)`);
    }
  }
  // 2) bezahlte Preise je Vorprodukt (Spot zum Tagespreis, Rahmen zum festen Preis)
  for (const i of Object.keys(x.plan.need)) {
    if (!pricedIn(i)) continue;
    let c = 0, w = 0;
    for (const sup of x.sup) {
      const sh = sup.ins[i] ?? 0;
      if (!(sh > 0)) continue;
      const px = framed(sup, i) ? sup.con.lock[i] : 1 + xOf(F, i);
      c += sh * (1 + sup.sur - (sup.spec?.d ?? 0)) * px; w += sh;
    }
    b.c[i] = (b.c[i] ?? 0) + (w > 0 ? c / w : 1 + xOf(F, i));
  }
  // 3) Versorgung: Lücken schließen Bestand, Zweitlieferant, Spotmarkt (Abschnitt 4.6); Rest = entgangener Deckungsbeitrag
  const spotPrem = Number(F.cfg.firmScSpotPrem ?? 0.3);
  const av = {};
  for (const [i, need] of Object.entries(x.plan.need)) {
    if (!(need > 0)) { av[i] = 1; continue; }
    let deliv = 0;
    for (const sup of x.sup) {
      const sh = sup.ins[i] ?? 0;
      if (!(sh > 0)) continue;
      let f = sup.out ? sup.out.f : 1;
      if (sup.out?.kind === 'teil' && framed(sup, i)) f = 1 - (1 - f) * SR.FRAME_PRIO;   // Rahmenkunden zuerst
      deliv += sh * f;
    }
    // Stufe 4: Anteil einer liefernden Spielerfirma mit deren Verfügbarkeit (firmb2b.js; höchstens eine Stufe weit)
    const bx = STAGES.length ? hook('b2bIn', F, pf, i) : null;
    if (bx && bx.phi > 0) deliv = (1 - bx.phi) * deliv + bx.phi * clamp(bx.alpha, 0, 1);
    let gap = Math.max(0, 1 - deliv);
    const st = (x.stock[i] ??= { days: 0, tgt: 0 });
    if (gap < 1e-9) {
      b.age[i] = 0;
      delete b.mode[i];
      st.days = r4(Math.min(st.tgt, st.days + (st.tgt / 3) * dsc));
      if (st.days > st.tgt) st.days = st.tgt;
      av[i] = 1;
      continue;
    }
    b.age[i] = (b.age[i] ?? 0) + dsc;
    const use = Math.min(gap * dsc, st.days);
    st.days = r4(st.days - use);
    gap -= use / dsc;
    const mode = b.mode[i] ?? autoMode(F, x, i);
    if (gap > 1e-9 && mode !== 'drossel' && b.age[i] > SR.SECOND.delay) {
      const extra = Math.min(gap, secondOf(x, i).filter((y) => !y.out).reduce((a, y) => a + (y.ins[i] ?? 0) * SR.SECOND.ramp, 0));
      gap -= extra;
      b.prem += (extra * need / qd) * SR.SECOND.prem * (1 + xOf(F, i));
    }
    if (gap > 1e-9 && mode === 'spot') {
      const anyFrame = x.sup.some((y) => (y.ins[i] ?? 0) > 0 && framed(y, i));
      const cap = xOf(F, i) > SR.SPOT_CAP_X && !anyFrame ? SR.SPOT_CAP : 1;
      const sp = gap * cap;
      gap -= sp;
      b.prem += (sp * need / qd) * spotPrem * (1 + xOf(F, i));
    }
    av[i] = r4(1 - Math.max(0, gap));
  }
  for (const it of x.plan.items ?? []) {
    const a = it.ins.reduce((m, i) => Math.min(m, av[i] ?? 1), 1);
    if (a < 1) b.lost += (Math.max(0, it.db) / qd) * (1 - a);
  }
  b.av = av;
  // 4) Lagerkosten des Bestands (Lagerart und Finanzierung)
  b.hold += holdOf(F, pf, x.plan.need, Object.fromEntries(Object.entries(x.stock).map(([i, v]) => [i, v.days]))) / qd;
}
const fmtE = (v) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(v) >= 1e8 ? 0 : 1 })} Mio. €`
  : Math.abs(v) >= 1e3 ? `${Math.round(v / 1e3).toLocaleString('de-DE')} Tsd. €` : `${Math.round(v).toLocaleString('de-DE')} €`);
function count(x, k) { x.ev ??= {}; x.ev[k] = (x.ev[k] ?? 0) + 1; }

/** Störung eines Lieferanten (auch Spielleitung): Teilausfall, Totalausfall, Insolvenz */
export function supEvent(F, pf, s, sup, kind) {
  const x = pf.sc;
  const g = F.g, qd = qdOf(F), dsc = SR.dayScale(qd);
  const rr = (k) => scRand(F, pf, 'sup', sup.id, g.day, 'ev', kind, k);
  count(x, kind);
  if (kind === 'teil') {
    const f = SR.PARTIAL.f[0] + rr('f') * (SR.PARTIAL.f[1] - SR.PARTIAL.f[0]);
    const d = SR.PARTIAL.d[0] + rr('d') * (SR.PARTIAL.d[1] - SR.PARTIAL.d[0]);
    sup.out = { f: r4(f), until: g.day + Math.max(1, Math.round(d / dsc)), kind: 'teil', day: g.day };
    log(F, pf, 'einkauf', 'teil', `${sup.name} liefert verzögert (${Math.round(f * 100)} % für etwa ${Math.round(d)} Tage) – Bestand und Autopilot gleichen aus`);
    return sup.out;
  }
  const insolv = kind === 'insolvenz';
  const d = SR.TOTAL.d[0] + rr('d') * (SR.TOTAL.d[1] - SR.TOTAL.d[0]);
  sup.out = { f: 0, until: insolv ? null : g.day + Math.max(1, Math.round(d / dsc)), kind: insolv ? 'insolvenz' : 'total', day: g.day };
  const inputs = Object.keys(sup.ins).filter((i) => (x.plan.need[i] ?? 0) > 0);
  const big = inputs.sort((a, b) => (x.plan.need[b] ?? 0) * (sup.ins[b] ?? 0) - (x.plan.need[a] ?? 0) * (sup.ins[a] ?? 0))[0] ?? inputs[0];
  const rec = big ? autoMode(F, x, big) : 'drossel';
  for (const i of inputs) x.buy.mode[i] = rec;   // bis zur Entscheidung gilt die Empfehlung schon
  const label = inputs.map((i) => SR.INDICES[i]?.label ?? i).join(', ');
  // wesentlich? erwarteter Schaden bis Ende (Insolvenz: bis zum Ersatz) – Insiderinformation bei notierten Firmen
  const est = estOutage(F, pf, x, sup, insolv ? Number(F.cfg.firmScDays ?? 5) : (sup.out.until - g.day));
  const E = C.qE(s);
  if (E > 0 && est > 0) {
    const r = scInside(F, pf, s, -est / E, 'lieferproblem', `${sup.name} fällt aus (${label}) – die Produktion stockt`, 'einkauf', { oneOff: true });
    if (r.level) x.buy.inside += est;
  }
  if (insolv) {
    const offers = offersFor(F, pf, sup, `i${g.day}`, 2);
    addDecision(F, pf, s, { area: 'einkauf', kind: 'ersatz', ref: sup.id, title: `Insolvenz: ${sup.name}`, text: `${sup.name} liefert nicht mehr (${label}). Bis zum Wechsel überbrücken Bestand, Zweitlieferant und Spotmarkt.`,
      opts: offers.map((o) => ({ id: o.id, label: `Wechsel zu ${o.name}`, short: offerShort(o), offer: o })), rec: SR.recErsatz(offers) });
    F.tell?.(pf, `Lieferant insolvent: ${sup.name}`, `${sup.name} liefert nicht mehr (${label}). Bitte einen Ersatz wählen – sonst wechselt der Autopilot zum besten Angebot.`);
  } else {
    const opts = [
      { id: 'spot', label: 'Am Spotmarkt zukaufen', short: `Produktion läuft, ${Math.round(Number(F.cfg.firmScSpotPrem ?? 0.3) * 100)} % Aufschlag` },
      ...(inputs.some((i) => secondOf(x, i).some((y) => !y.out)) ? [{ id: 'zweit', label: 'Zweitlieferant hochfahren', short: 'nach zwei Tagen +50 % seiner Menge, Rest fehlt' }] : []),
      { id: 'drossel', label: 'Produktion drosseln', short: 'kein Aufschlag, aber weniger Absatz' },
    ];
    addDecision(F, pf, s, { area: 'einkauf', kind: 'ausfall', ref: sup.id, title: `Ausfall: ${sup.name}`, text: `${sup.name} liefert etwa ${Math.round(d)} Tage nichts (${label}). Bestand überbrückt etwa ${Math.round(Math.min(...inputs.map((i) => x.stock[i]?.days ?? 0)))} Tage.`,
      opts, rec: opts.some((o) => o.id === rec) ? rec : 'drossel' });
  }
  log(F, pf, 'einkauf', kind, `${insolv ? 'Insolvenz' : 'Totalausfall'} bei ${sup.name} (${label})`);
  return sup.out;
}
/** erwarteter Schaden eines Ausfalls über die nächsten T Handelstage (für die Wesentlichkeit) */
function estOutage(F, pf, x, sup, T) {
  const qd = qdOf(F), dsc = SR.dayScale(qd);
  const prem = Number(F.cfg.firmScSpotPrem ?? 0.3);
  let est = 0;
  for (const i of Object.keys(sup.ins)) {
    const need = x.plan.need[i] ?? 0, gap = sup.ins[i] ?? 0;
    if (!(need > 0) || !(gap > 0)) continue;
    const cover = (x.stock[i]?.days ?? 0) / (gap * dsc);
    const days = Math.max(0, T - cover);
    const perDay = gap * Math.min((need / qd) * prem * (1 + xOf(F, i)), dbUsing(x, i) / qd);
    est += days * perDay;
  }
  return est;
}
/** Angebote anderer Lieferanten (Ersatz, Vertragsende, Wechsel): fest je Lieferant und Anlass */
export function offersFor(F, pf, sup, tag, n = 2) {
  const x = pf.sc;
  const taken = new Set(x.sup.flatMap((y) => [y.name, y.npc].filter(Boolean)));
  const out = [];
  for (let k = 0; k < n; k++) {
    const o = makeSup(F, pf, sup.kind, `o${sup.id}${tag}${k}`, taken);
    out.push({ id: `o${k}`, name: o.name, npc: o.npc, region: o.region, rel: o.rel, qual: o.qual, sur: o.sur });
  }
  return out;
}
const offerShort = (o) => `Liefertreue ${o.rel}, Qualität ${o.qual}, Preis ${o.sur >= 0 ? '+' : '−'}${Math.abs(Math.round(o.sur * 1000) / 10).toLocaleString('de-DE')} %${o.npc ? ` (${o.npc})` : ''}`;
/** Lieferant ersetzen (Ersatz, Wechsel): Anteile bleiben, Aufschlagsänderung wirkt dauerhaft aufs Gewinnniveau */
function replaceSup(F, pf, s, sup, o, why) {
  const x = pf.sc;
  const old = sup.sur;
  Object.assign(sup, { name: o.name, npc: o.npc ?? null, region: o.region, rel: o.rel, qual: o.qual, sur: o.sur, out: null, spec: null, since: F.g.day, flags: { warn: false } });
  for (const i of Object.keys(sup.ins)) delete x.buy.mode[i];
  structural(F, pf, s, Object.fromEntries(Object.entries(sup.ins).map(([i, w]) => [i, w * (o.sur - old)])));
  log(F, pf, 'einkauf', 'wechsel', `${why}: neuer Lieferant ${o.name}`);
}
/** strukturelle Änderung des Aufschlags je Vorprodukt (Δ): dauerhaft über das Gewinnniveau, Plan zieht mit */
function structural(F, pf, s, delta) {
  const x = pf.sc;
  const E = C.qE(s);
  let k = 0;
  for (const [i, d] of Object.entries(delta)) {
    if (!pricedIn(i) || !Number.isFinite(d) || !d) continue;
    x.plan.sur[i] = r6((x.plan.sur[i] ?? 0) + d);
    k -= (d * (x.plan.need[i] ?? 0) * (1 - (x.plan.pi ?? 0))) / Math.max(1, E);
  }
  if (k && s?.fund) C.mut(F, pf, s, () => C.level(s, k), 'einkauf');
  return k;
}
/** Stufe 2 (Zahlungsziele an Lieferanten): strukturelle Aufschlagsänderung von außen */
export const structuralSur = (F, pf, s, delta) => structural(F, pf, s, delta);
/** Warnhinweis an einem Lieferanten (Computerfirma in Schwierigkeiten): Entscheidung „warnung“ */
function warnDecision(F, pf, s, sup) {
  const x = pf.sc;
  const maxShare = Math.max(0, ...Object.values(sup.ins));
  log(F, pf, 'einkauf', 'warnung', `Warnhinweis: ${sup.name} ist in Schwierigkeiten`);
  addDecision(F, pf, s, { area: 'einkauf', kind: 'warnung', ref: sup.id, title: `Warnhinweis: ${sup.name}`, text: `${sup.name} steckt in Schwierigkeiten (Bonität oder Übernahme). Ausfälle werden wahrscheinlicher.`,
    opts: [{ id: 'zweit', label: 'Zweitlieferant aufnehmen', short: '30 % zu einem zweiten Lieferanten' }, { id: 'bestand', label: 'Bestand auf 20 Tage', short: 'höhere Lagerkosten' }, { id: 'nichts', label: 'Nichts tun', short: 'abwarten' }],
    rec: SR.recWarnung({ maxShare }) });
  void x;
}
/** Zweitlieferant für Vorprodukt i aufnehmen (30 %) bzw. beenden */
export function setSecond(F, pf, s, i, on, { pay = true, o = {} } = {}) {
  const x = pf.sc;
  const main = mainOf(x, i);
  if (!main) throw new Error('Für dieses Vorprodukt gibt es keinen Lieferanten');
  const sec = secondOf(x, i);
  if (on) {
    if (sec.length) throw new Error('Es gibt schon einen Zweitlieferanten');
    if (pay) {
      const cost = SR.SETUP_E * C.qE(s);
      const over = P.gate(F, pf, s, cost, o);
      P.spend(F, pf, s, cost, 'einkauf');
      bookBuy(F, pf, s, -cost);
      if (over) P.charge(F, pf, s, over, 'Zweitlieferant');
    }
    const taken = new Set(x.sup.flatMap((y) => [y.name, y.npc].filter(Boolean)));
    const sup = makeSup(F, pf, i, `z${i}${F.g.day}`, taken);
    sup.sur = r6(main.sur + SR.SECOND.sur + (sup.sur - SR.surOf(sup.rel, sup.qual, 0.5)));   // im Mittel +1,5 Punkte
    const share = r4((main.ins[i] ?? 1) * SR.SECOND.share);
    main.ins[i] = r4((main.ins[i] ?? 1) - share);
    sup.ins[i] = share;
    x.sup.push(sup);
    if (framed(main, i)) lockFrame(F, pf, s, x, sup, Math.max(1, (main.con.end ?? pf.reports) - (pf.reports ?? 0)), { fee: false });
    structural(F, pf, s, { [i]: share * (sup.sur - main.sur) });
    log(F, pf, 'einkauf', 'zweit', `Zweitlieferant für ${SR.INDICES[i]?.label ?? i}: ${sup.name} (${Math.round(share * 100)} %)`);
    return sup;
  }
  if (!sec.length) throw new Error('Es gibt keinen Zweitlieferanten');
  for (const sup of sec) {
    const share = sup.ins[i];
    structural(F, pf, s, { [i]: share * (main.sur - sup.sur) });
    main.ins[i] = r4((main.ins[i] ?? 0) + share);
    delete sup.ins[i];
    if (!Object.keys(sup.ins).length) x.sup = x.sup.filter((y) => y !== sup);
  }
  log(F, pf, 'einkauf', 'zweit', `Zweitlieferant für ${SR.INDICES[i]?.label ?? i} beendet`);
  return null;
}

// ---------------------------------------------------------------------- Entscheidungsarten (Abschnitt 4.7)
registerKind('ausfall', { apply(F, pf, s, d, o) {
  const sup = pf.sc?.sup?.find((y) => y.id === d.ref);
  if (!sup?.out || !o) return;
  for (const i of Object.keys(sup.ins)) pf.sc.buy.mode[i] = o.id;
} });
registerKind('ersatz', { apply(F, pf, s, d, o) {
  const sup = pf.sc?.sup?.find((y) => y.id === d.ref);
  if (!sup || !o?.offer) return;
  replaceSup(F, pf, s, sup, o.offer, 'Ersatz nach Insolvenz');
  syncRisk(F, pf, s, pf.sc);
} });
registerKind('vertragsende', { apply(F, pf, s, d, o) {
  const x = pf.sc;
  const sup = x?.sup?.find((y) => y.id === d.ref);
  if (!sup || !o) return;
  if (o.id === 'v2' || o.id === 'v4') lockFrame(F, pf, s, x, sup, o.id === 'v4' ? 4 : 2);
  else if (o.id === 'wechsel' && o.offer) { replaceSup(F, pf, s, sup, o.offer, 'Wechsel zum Vertragsende'); lockFrame(F, pf, s, x, sup, 2); }
  else sup.con = { kind: 'spot', lock: null, end: null, fee: 0, q: 0 };
  syncRisk(F, pf, s, x);
} });
registerKind('warnung', { apply(F, pf, s, d, o) {
  const x = pf.sc;
  const sup = x?.sup?.find((y) => y.id === d.ref);
  if (!sup || !o) return;
  const inputs = Object.keys(sup.ins).filter((i) => (sup.ins[i] ?? 0) > 0.4);
  if (o.id === 'zweit') for (const i of inputs) { if (!secondOf(x, i).length && mainOf(x, i) === sup) { try { setSecond(F, pf, s, i, true, { o: { over: true } }); } catch { /* Budget gesperrt: dann eben nicht */ } } }
  if (o.id === 'bestand') for (const i of Object.keys(sup.ins)) { const st = x.stock[i]; if (st) st.tgt = Math.max(st.tgt, Math.min(20, SR.stockMax(i, buyStore(pf)))); }
} });

/** Quartalsbericht: Abweichungsrechnung Einkauf buchen, Plan nachführen, auslaufende Rahmenverträge */
function buyQuarter(F, pf, s, entry) {
  const x = ensureSup(F, pf, s);
  if (!x.plan) return;
  const r = buyDeviation(F, pf, s, x);
  if (r) {
    bookBuy(F, pf, s, r.ab, true);   // laufende Abweichung (Stufe 4: Kostenart Material)
    entry.plan.einkauf = Math.round(r.plan); entry.ist.einkauf = Math.round(r.ist); entry.ab.einkauf = Math.round(r.ab); entry.capped.einkauf = Math.round(r.raw - r.ab);
    entry.posten = r.posten;
  }
  x.buy = newBuyAcc();
  // Vertragsende: Rahmenverträge, die mit diesem Bericht auslaufen
  for (const sup of x.sup) {
    if (sup.con?.kind !== 'rahmen' || !(sup.con.end <= pf.reports)) continue;
    sup.con = { kind: 'spot', lock: null, end: null, fee: 0, q: 0, was: true };
    const offer = offersFor(F, pf, sup, `v${pf.reports}`, 1)[0];
    const opts = [
      { id: 'v2', label: 'Verlängern (2 Quartale)', short: 'neuer Terminpreis, Gebühr für zwei Quartale' },
      { id: 'v4', label: 'Verlängern (4 Quartale)', short: 'längere Preissicherheit, Gebühr für vier Quartale' },
      { id: 'spot', label: 'Auf Spot umstellen', short: 'Tagespreis, keine Gebühr, bei Engpässen nachrangig' },
      { id: 'wechsel', label: `Wechseln zu ${offer.name}`, short: offerShort(offer), offer },
    ];
    addDecision(F, pf, s, { area: 'einkauf', kind: 'vertragsende', ref: sup.id, title: `Rahmenvertrag endet: ${sup.name}`, text: `Der Rahmenvertrag mit ${sup.name} läuft aus. Bis zur Entscheidung gilt der Tagespreis.`, opts, rec: SR.recVertragsende({ rel: sup.rel, offer }) });
  }
  syncPlan(F, pf, s, x);
  // Schwankungsbudget (Abschnitt 2.7): Anteil der Lieferkette an der Streuung des Quartalsergebnisses
  const ab = x.hist.map((h) => (h.E > 0 ? (h.ab?.einkauf ?? 0) / h.E : 0)).slice(-8);
  if (ab.length >= 3) {
    const m = ab.reduce((a, v) => a + v, 0) / ab.length;
    const v = ab.reduce((a, y) => a + (y - m) ** 2, 0) / (ab.length - 1);
    s.fund.scVar = r4(clamp(v / (SR.Q_NOISE_SD ** 2), 0, Number(F.cfg.firmScVarShare ?? 0.35)));
  }
}
/**
 * Abweichung Einkauf des laufenden Quartals (nur lesen; der Bericht bucht sie): Preis, Ausfälle, Nacharbeit, Lager,
 * Rahmengebühren gegenüber dem Plan. Positiv = besser als geplant (Ertrag), gedeckelt auf ±firmScBuyCapE · E.
 */
export function buyDeviation(F, pf, s, x = pf.sc) {
  const b = x?.buy;
  if (!b?.n || !x.plan || !s?.fund) return null;
  const qd = qdOf(F), E = C.qE(s);
  const fq = Math.min(1.5, b.n / qd), fon = Math.min(1.5, b.on / qd);
  const pl = x.plan;
  let preis = 0;
  for (const [i, need] of Object.entries(pl.need)) {
    if (!pricedIn(i) || !(b.c[i] > 0)) continue;
    preis -= need * fq * (b.c[i] / b.n - (1 + (pl.sur[i] ?? 0) + SR.SPEC_MEAN)) * (1 - (pl.pi ?? 0));
  }
  const dbPlan = (pl.items ?? []).reduce((a, it) => a + Math.max(0, it.db), 0);
  const aPlan = (pl.l ?? 0) * dbPlan * fon, aIst = b.lost + b.prem - b.inside;
  const nPlan = (pl.rw ?? 0) * E * fon, nIst = b.rework;
  const lPlan = (pl.hold ?? 0) * fq, lIst = b.hold;
  const gPlan = (pl.fee ?? 0) * fq;
  const posten = [
    { k: 'preis', area: 'einkauf', plan: 0, ist: Math.round(-preis), ab: Math.round(preis) },
    { k: 'ausfall', area: 'einkauf', plan: Math.round(aPlan), ist: Math.round(aIst), ab: Math.round(aPlan - aIst) },
    { k: 'nacharbeit', area: 'einkauf', plan: Math.round(nPlan), ist: Math.round(nIst), ab: Math.round(nPlan - nIst) },
    { k: 'lager', area: 'einkauf', plan: Math.round(lPlan), ist: Math.round(lIst), ab: Math.round(lPlan - lIst) },
    // Rahmengebühren: bezahlt beim Abschluss (schon gebucht, hier nur gezeigt); der Plan schreibt die Standardgebühr je Quartal gut
    { k: 'gebuehr', area: 'einkauf', plan: Math.round(gPlan), ist: Math.round(b.fee ?? 0), ab: Math.round(gPlan), paid: true },
  ];
  const raw = preis + (aPlan - aIst) + (nPlan - nIst) + (lPlan - lIst) + gPlan;
  const cap = C.scCap(F, pf, s, E);
  return { ab: clamp(raw, -cap, cap), raw, plan: aPlan + nPlan + lPlan, ist: -preis + aIst + nIst + lIst - gPlan, posten };
}

/** Auswahl für den Sicherheitsbestand (ab Stufe 2 auch 30 und 40 Tage, wenn ein Lager sie fasst) */
const stockOptsOf = (F, pf) => (hook('stockCap', F, pf) != null ? SR.STOCK_OPTS2 : SR.STOCK_OPTS);
/** höchster Sicherheitsbestand je Vorprodukt: Lagerart, ab Stufe 2 bis zur Lagerkapazität (verderblich bleibt bei 10) */
function stockMaxOf(F, pf, i) {
  const m = SR.stockMax(i, buyStore(pf));
  const cap = hook('stockCap', F, pf);
  return cap != null && m >= 20 ? Math.max(0, Math.min(40, cap)) : cap != null ? Math.min(m, cap) : m;
}
// ---------------------------------------------------------------------- Spieler-Aktion firmScSupplier
/**
 * {op: 'contract', sup, kind: 'rahmen'|'spot', q: 2|4} · {op: 'second', in, on} · {op: 'stock', in, days} ·
 * {op: 'switch', sup, offer: 'o0'|'o1'}. Einmalkosten (Zweitlieferant, Wechsel) ziehen aus dem Quartalsbudget.
 */
export function supplier(F, p, o = {}) {
  const pf = areaFirm(F, p, 'einkauf');
  if (!buyOn(F)) throw new Error('Der Einkauf der Lieferkette ist derzeit abgeschaltet');
  if (pf.status === 'ipo') throw new Error('Während der Zeichnung ruht der Einkauf');
  const s = F.stockOf(pf);
  const x = ensureSup(F, pf, s);
  if (!x.sup) throw new Error('Der Einkauf ist noch nicht eingerichtet');
  const op = String(o.op ?? '');
  const supOf = () => { const y = x.sup.find((z) => z.id === String(o.sup ?? '')); if (!y) throw new Error('Unbekannter Lieferant'); return y; };
  const inOf = () => { const i = String(o.in ?? ''); if (!Object.hasOwn(x.plan.need, i)) throw new Error('Unbekanntes Vorprodukt'); return i; };
  if (op === 'contract') {
    const sup = supOf();
    if (o.kind === 'spot') {
      if (sup.con?.kind !== 'rahmen') throw new Error('Dieser Lieferant liefert schon zum Tagespreis');
      const exit = frameExit(F, pf, s, x, sup);
      sup.con = { kind: 'spot', lock: null, end: null, fee: 0, q: 0 };
      log(F, pf, 'einkauf', 'vertrag', `${sup.name}: auf Spot umgestellt (die Gebühr ist bezahlt${exit > 0 ? `, Ablösung des festen Preises ${fmtE(exit)}` : ''})`);
    } else if (o.kind === 'rahmen') {
      const q = Math.round(Number(o.q ?? 2));
      if (q !== 2 && q !== 4) throw new Error('Laufzeit 2 oder 4 Quartale');
      if (!Object.keys(sup.ins).some(pricedIn)) throw new Error('Dieser Lieferant liefert nur Vorprodukte, die über Energie bzw. die Konjunktur abgerechnet werden');
      if (sup.con?.kind === 'rahmen' && (sup.con.end ?? 0) > (pf.reports ?? 0)) throw new Error('Der Rahmenvertrag läuft noch');
      lockFrame(F, pf, s, x, sup, q);
      log(F, pf, 'einkauf', 'vertrag', `${sup.name}: Rahmenvertrag ${q} Quartale (Gebühr ${fmtE(sup.con.fee)})`);
    } else throw new Error('Bitte Rahmenvertrag oder Spot wählen');
    for (const d of x.dec.filter((y) => y.kind === 'vertragsende' && y.ref === sup.id)) x.dec = x.dec.filter((y) => y !== d);
  } else if (op === 'second') {
    const i = inOf();
    setSecond(F, pf, s, i, o.on !== false && o.on !== 'false', { o: { over: o.over === true } });
  } else if (op === 'stock') {
    const i = inOf();
    const days = Math.round(Number(o.days));
    const opts = stockOptsOf(F, pf);
    const max = stockMaxOf(F, pf, i);
    if (!opts.includes(days)) throw new Error(`Sicherheitsbestand: ${opts.slice(0, -1).join(', ')} oder ${opts.at(-1)} Tage`);
    if (days > max) throw new Error(max ? `Höchstens ${max} Tage (${max < SR.stockMax(i, buyStore(pf)) || max > 20 ? 'Lagerkapazität' : 'Lagerart'})` : 'Dieses Vorprodukt lässt sich nicht lagern');
    x.stock[i] = { days: Math.min(x.stock[i]?.days ?? 0, days), tgt: days };
    log(F, pf, 'einkauf', 'bestand', `Sicherheitsbestand ${SR.INDICES[i]?.label ?? i}: ${days} Tage`);
  } else if (op === 'switch') {
    const sup = supOf();
    const offer = offersFor(F, pf, sup, `w${pf.reports}`, 2).find((y) => y.id === String(o.offer ?? ''));
    if (!offer) throw new Error('Unbekanntes Angebot');
    const cost = SR.SETUP_E * C.qE(s);
    const over = P.gate(F, pf, s, cost, { over: o.over === true });
    P.spend(F, pf, s, cost, 'einkauf');
    bookBuy(F, pf, s, -cost);
    if (over) P.charge(F, pf, s, over, 'Lieferantenwechsel');
    const wasFrame = sup.con?.kind === 'rahmen';
    if (wasFrame) frameExit(F, pf, s, x, sup);
    replaceSup(F, pf, s, sup, offer, 'Wechsel');
    if (wasFrame) lockFrame(F, pf, s, x, sup, 2);
  } else throw new Error('Unbekannte Aktion');
  syncRisk(F, pf, s, x);
  F.logDecision?.(pf, { kind: 'depth', text: `Einkauf: ${x.log[0]?.text ?? op}` });
  x.stat.player++;
  F.touch?.();
  return F.view(p);
}

// ---------------------------------------------------------------------- Anschlüsse an bestehende Mechanik
/**
 * Krise „Lieferengpass“ (firmops.openCrisis/settleCrisis): Text mit Hauptlieferant und Vorprodukt, Kostenfaktor aus der
 * Deckung (Bestandstage/15 + Anteil Zweitlieferant), normiert auf Standardverträge. null ohne Einkauf.
 */
export function crisisInfo(F, pf) {
  const x = pf.sc;
  if (!buyOn(F) || !x?.sup?.length || !x.plan) return null;
  const ins = Object.keys(x.plan.need).filter((i) => (x.plan.need[i] ?? 0) > 0).sort((a, b) => x.plan.need[b] - x.plan.need[a]);
  const i = ins[Math.floor(hrand(seedOf(F), pf.id, 'krise', F.g.day) * Math.min(2, ins.length))] ?? ins[0];
  const main = i ? mainOf(x, i) : null;
  const store = buyStore(pf);
  const coverOf = (j, days) => SR.crisisCover(days, secondOf(x, j).reduce((a, y) => a + (y.ins[j] ?? 0), 0));
  const cover = i ? coverOf(i, x.stock[i]?.days ?? 0) : 0;
  const std = i ? x.plan.cover0?.[i] ?? SR.crisisCover(SR.stockStd(i, store), 0) : 0;
  const K = Number(F.cfg.firmScCrisisCover ?? 0.6);
  return { input: i, label: SR.INDICES[i]?.label ?? i, sup: main?.name ?? null, cover: r4(cover), factor: r4(SR.crisisFactor(cover, std, K)),
    text: main ? `${main.name} kann ${SR.INDICES[i]?.label ?? i} nicht rechtzeitig liefern.` : null };
}
/** Insider-Art „lieferproblem“ (firmgov): Text mit einem echten Lieferanten (fest je Tag) */
export function insideText(F, pf) {
  const x = pf.sc;
  if (!buyOn(F) || !x?.sup?.length) return null;
  const sup = x.sup[Math.floor(hrand(seedOf(F), pf.id, 'inside', F.g.day) * x.sup.length)];
  return `Zulieferer ${sup.name} fällt aus, die Produktion stockt`;
}
/** öffentlich (Firmenporträt): Hauptlieferanten mit Anteil am Einkauf, Warnhinweis bei Computerfirmen */
export function supPublic(F, pf) {
  const x = pf.sc;
  if (!buyOn(F) || !x?.sup?.length) return null;
  return [...x.sup].sort((a, b) => (b.w ?? 0) - (a.w ?? 0)).slice(0, 3).map((y) => ({ name: y.name, npc: y.npc ?? null, share: r4(y.w ?? 0), warn: !!(y.npc && y.flags?.warn) }));
}

/** Spielleitung: Störung auslösen (firmScAdminEvent) – nur Testbetrieb und Spielleitung */
export function adminEvent(F, pf, supId, kind) {
  if (!buyOn(F)) throw new Error('Einkauf (Stufe 1) ist nicht aktiv');
  const s = F.stockOf(pf);
  const x = ensureSup(F, pf, s);
  const sup = x.sup?.find((y) => y.id === String(supId ?? '')) ?? x.sup?.[0];
  if (!sup) throw new Error('Die Firma hat keine Lieferanten');
  if (!['teil', 'total', 'insolvenz', 'mangel'].includes(kind)) throw new Error('Art: teil, total, insolvenz oder mangel');
  if (kind === 'mangel') {
    const v = 0.05 * C.qE(s) * (sup.w ?? 0);
    x.buy.rework += v;
    count(x, 'mangel');
    log(F, pf, 'einkauf', 'mangel', `Qualitätsmangel bei ${sup.name} (Spielleitung): Nacharbeit ${fmtE(v)}`);
  } else {
    if (sup.out) throw new Error('Dieser Lieferant ist schon gestört');
    supEvent(F, pf, s, sup, kind);
  }
  F.touch?.();
  return { sup: sup.id, name: sup.name, kind };
}

/** Anzeige Einkauf (Gründergruppe) */
function buyView(F, pf) {
  const x = pf.sc;
  if (!x?.sup || !x.plan) return null;
  const s = F.stockOf?.(pf);
  const g = F.g;
  const store = buyStore(pf);
  const dev = s ? buyDeviation(F, pf, s, x) : null;
  const av = x.buy?.av ?? {};
  const out = x.sup.filter((y) => y.out);
  const red = Object.values(av).some((a) => a < 0.999);
  const amp = red ? 'rot' : out.length ? 'gelb' : 'gruen';
  const idx = F.g?.scIndex;
  const hist = idx?.st?.hist ?? {};
  const label = (i) => SR.INDICES[i]?.label ?? i;
  // Buchhaltung Stufe 5: Bedarf = Materialverbrauch des Hauptbuchs (eine Größe für Einkauf, Vorräte und GuV); der
  // Bedarf der Lieferkette bleibt der Teil, der dem Einkaufsindex ausgesetzt ist (Preisabweichung)
  const use = pf.acc?.p5 ? useOf(pf) : null;
  const inputs = Object.entries(x.plan.need).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([i, need]) => ({
    id: i, label: label(i), via: SR.INDICES[i]?.via ?? null, need: Math.round(need), use: use ? Math.round(use[i] ?? 0) : null, x: pricedIn(i) ? r4(xOf(F, i)) : null, hist: pricedIn(i) ? (hist[i] ?? []).slice(-60) : [],
    sups: x.sup.filter((y) => (y.ins[i] ?? 0) > 0).map((y) => ({ id: y.id, name: y.name, share: y.ins[i], frame: framed(y, i), out: !!y.out })),
    stock: { days: r2(x.stock[i]?.days ?? 0), tgt: x.stock[i]?.tgt ?? 0, max: stockMaxOf(F, pf, i), std: SR.stockStd(i, store) },
    second: secondOf(x, i).length > 0, avail: av[i] ?? 1, mode: x.buy?.mode?.[i] ?? null,
  }));
  return {
    amp, ampText: amp === 'rot' ? 'Produktion gedrosselt' : amp === 'gelb' ? 'Störung, durch Bestand und Ersatz gedeckt' : 'alles geliefert',
    dev: dev ? { ab: Math.round(dev.ab), posten: dev.posten } : null, E: s?.fund ? Math.round(C.qE(s)) : null, rev: s?.fund ? C.revenueOf(s).q : null,
    inputs,
    sups: x.sup.map((y) => ({
      id: y.id, name: y.name, npc: y.npc ?? null, region: y.region, regionLabel: R.REGIONS[y.region]?.label ?? y.region, rel: y.rel, qual: y.qual, sur: y.sur,
      ins: Object.entries(y.ins).map(([i, w]) => ({ in: i, label: label(i), share: w })), w: y.w ?? 0,
      con: { kind: y.con?.kind ?? 'spot', end: y.con?.end ?? null, left: y.con?.end != null ? y.con.end - (pf.reports ?? 0) : null, fee: y.con?.fee ?? 0, exit: Math.round(frameExitCost(F, pf, x, y)) },
      warn: !!y.flags?.warn, spec: y.spec ? { d: y.spec.d, until: y.spec.until } : null,
      out: y.out ? { kind: y.out.kind, label: SR.SUP_EVENTS[y.out.kind] ?? y.out.kind, f: y.out.f, until: y.out.until, left: y.out.until != null ? y.out.until - g.day : null } : null,
      offers: offersFor(F, pf, y, `w${pf.reports}`, 2).map((o) => ({ ...o, short: offerShort(o) })),
    })),
    plan: { l: x.plan.l, rw: x.plan.rw, pi: x.plan.pi, hold: x.plan.hold, fee: x.plan.fee },
    ledger: x.ledger.einkauf ?? 0, risk: x.risk ?? null,
    opts: { stock: stockOptsOf(F, pf), frameFee: Number(F.cfg.firmScFrameFee ?? 0.0015), setup: s?.fund ? Math.round(SR.SETUP_E * C.qE(s)) : null, holdRate: holdRateOf(F, pf), spotPrem: Number(F.cfg.firmScSpotPrem ?? 0.3), store, storeLabel: SR.STORES[store]?.label ?? store },
  };
}

// ====================================================================== Ansichten
/** vertrauliche Ansicht (Gründergruppe) */
export function view(F, pf, p = null) {
  if (stage(F) < 0) return null;
  const x = ensure(F, pf);
  const g = F.g;
  return {
    stage: stage(F), auto: { ...x.auto },
    dec: x.dec.map((d) => ({ id: d.id, area: d.area, areaLabel: SR.AREAS[d.area] ?? d.area, kind: d.kind, title: d.title, text: d.text, opts: d.opts, rec: d.rec, due: d.due, left: d.due - g.day })),
    log: x.log.slice(0, LOG), hist: x.hist.slice(-4),   // Produkte zeigen Einträge ohne Einkauf, der Reiter Einkauf seine
    prices: !!F.cfg.firmScPrices,
    buy: buyOn(F) ? buyView(F, pf) : null,   // Stufe 1: Einkauf
    ...Object.assign({}, ...STAGES.map((d) => d.view?.(F, pf, p) ?? {})),   // Stufe 2: lg, Stufe 3: sl, Stufe 4: roles, b2b
    mine: p ? areasOf(F, pf, p.id) : [],   // Stufe 4: Bereiche, in denen der Betrachter entscheiden darf
  };
}
/** Spielleitung: Kennzahlen je Firma */
export function adminRow(F, pf) {
  const x = pf.sc;
  const sup = x?.sup ?? [];
  const st = Object.values(x?.stock ?? {}).filter((v) => v.tgt > 0);
  const buy = sup.length ? { sup: sup.length, frame: r4(sup.filter((y) => y.con?.kind === 'rahmen').length / sup.length), npc: r4(sup.filter((y) => y.npc).length / sup.length),
    out: sup.filter((y) => y.out).map((y) => `${y.name}: ${SR.SUP_EVENTS[y.out.kind] ?? y.out.kind}`), stockDays: st.length ? r2(st.reduce((a, v) => a + v.days, 0) / st.length) : 0, ledger: x.ledger?.einkauf ?? 0,
    list: sup.map((y) => ({ id: y.id, name: y.name, npc: y.npc ?? null, ins: Object.entries(y.ins).map(([i, w]) => `${i} ${Math.round(w * 100)} %`).join(', '), rel: y.rel, qual: y.qual, sur: y.sur, con: y.con?.kind ?? 'spot', out: y.out?.kind ?? null })) } : null;
  return { dec: x?.dec?.length ?? 0, oneOff: x?.oneOff?.length ?? 0, buy, ...Object.assign({}, ...STAGES.map((d) => (x ? d.adminRow?.(F, pf) : null) ?? {})), products: (pf.products ?? []).map((p) => ({ name: p.name, cls: p.cls ?? null, q: p.q ?? null, store: p.store ?? null, V: p.V ?? null, DB: p.DB ?? null, unit: p.u?.unit ?? null, P: p.u ? r2(p.u.P) : null, k: p.u ? r2(p.u.k) : null, bill: (p.bill ?? []).map((b) => `${b.in} ${Math.round(b.share * 100)} %${b.via ? ` (${b.via})` : ''}`).join(', ') })) };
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
    einkauf: buyOn(F) ? buyDiag(list) : null,
    ...Object.assign({}, ...STAGES.map((d) => d.diag?.(F, list) ?? {})),   // Stufe 2: logistik
  };
}
/** Diagnose Einkauf (Stufe 1): Ereignisse je Art, Planquote gegen Ist je Kreislauf, Mittel der Abweichungen je E, Spieler gegen Autopilot */
function buyDiag(list) {
  const ev = {}, loop = {}, stat = { player: 0, auto: 0, missed: 0 };
  let n = 0, sumAb = 0, firms = 0, sups = 0, npc = 0, frame = 0, out = 0;
  for (const pf of list) {
    const x = pf.sc;
    if (!x?.sup) continue;
    firms++;
    for (const [k, v] of Object.entries(x.ev ?? {})) ev[k] = (ev[k] ?? 0) + v;
    for (const k of Object.keys(stat)) stat[k] += x.stat?.[k] ?? 0;
    sups += x.sup.length; npc += x.sup.filter((y) => y.npc).length; frame += x.sup.filter((y) => y.con?.kind === 'rahmen').length; out += x.sup.filter((y) => y.out).length;
    const lp = SR.scOf(pf.sector).loop;
    const L = (loop[lp] ??= { plan: 0, ist: 0, q: 0 });
    for (const h of x.hist ?? []) {
      if (!(h.E > 0) || !h.posten?.length) continue;
      n++; sumAb += (h.ab?.einkauf ?? 0) / h.E;
      const a = h.posten.find((y) => y.k === 'ausfall');
      if (a) { L.plan += a.plan / h.E; L.ist += a.ist / h.E; L.q++; }
    }
  }
  const loops = Object.fromEntries(Object.entries(loop).filter(([, v]) => v.q).map(([k, v]) => [k, { planJeE: r4(v.plan / v.q), istJeE: r4(v.ist / v.q), quartale: v.q }]));
  const dec = stat.player + stat.auto;
  return { firmen: firms, lieferanten: sups, anteilBoerse: sups ? r4(npc / sups) : null, anteilRahmen: sups ? r4(frame / sups) : null, stoerungenLaufend: out, ereignisse: ev,
    abweichungJeE: n ? r4(sumAb / n) : null, quartale: n, ausfallJeKreislauf: loops,
    entscheidungen: { spieler: stat.player, autopilot: stat.auto, fristVerpasst: stat.missed, anteilVerpasst: dec ? r4(stat.missed / dec) : null } };
}

// ====================================================================== „Mein Tag“
registerTodo('firmsc', (g, p, ctx) => {
  const F = g.firm;
  const pf = F?.firmOf?.(p.id);
  if (!pf?.sc?.dec?.length || pf.status === 'closed') return [];
  // Stufe 4: Einträge eines Bereichs gehen an den Zuständigen; der Gründer sieht sie nur im Blick
  const mine = (d) => todoOwner(F, pf, p, d.area);
  const watchOnly = (d) => !mine(d) && pf.owner === p.id;
  const vis = pf.sc.dec.filter((d) => mine(d) || watchOnly(d));
  if (!vis.length) return [];
  // höchstens firmScTodoMax Einträge, auch wenn die Spielleitung den Wert gesenkt hat (wichtigste und früheste zuerst)
  const max = Math.max(1, Math.round(Number(F.cfg.firmScTodoMax ?? 3)));
  const list = [...vis].sort((a, b) => SR.prioOf(a.kind) - SR.prioOf(b.kind) || a.due - b.due).slice(0, max);
  const out = list.map((d) => {
    const left = d.due - g.day;
    if (watchOnly(d)) {
      const who = pf.holders?.[areaPid(F, pf, d.area)]?.name ?? 'Die zuständige Person';
      return { id: `firm-sc-${d.id}`, group: 'watch', icon: 'alarm', title: `${pf.name}: ${who} entscheidet`, detail: `${d.title} – ${left <= 0 ? 'Frist heute' : `bis in ${left} Handelstag${left === 1 ? '' : 'en'}`}, sonst gilt „${d.opts.find((o) => o.id === d.rec)?.label ?? 'die Empfehlung'}“. Ihr könnt als Vorstand auch selbst entscheiden.`,
        target: { view: 'gruender', area: d.area === 'einkauf' ? 'geschaeft/einkauf' : d.area === 'logistik' ? 'geschaeft/logistik' : d.area === 'vertrieb' ? 'geschaeft/vertrieb' : 'geschaeft/produkte' } };
    }
    // Einkauf (Stufe 1): Ausfall sofort, Vertrag und Ersatz heute, Warnhinweis im Blick
    // Logistik (Stufe 2): Unwetter und Streik heute (Abschnitt 5.12), Warnhinweis zum Spediteur im Blick
    // Vertrieb (Stufe 3): Angebot und Gegenangebot heute (Abschnitt 6.10)
    const group = d.kind === 'warnung' || d.kind === 'spedwarn' ? 'watch' : d.area === 'logistik' || d.area === 'vertrieb' ? 'today' : SR.prioOf(d.kind) === 0 ? 'urgent' : 'today';
    // Vertrieb: Betrag der Anfrage nennen (Listenwert und erwarteter Deckungsbeitrag nach Forderungskosten)
    const L = d.area === 'vertrieb' ? (pf.sc.pipe ?? []).find((y) => y.id === d.ref) : null;
    const amt = L?.plan ? ` Listenwert ${fmtE(L.R)}, erwarteter Deckungsbeitrag ${fmtE((L.plan.db ?? 0) - (L.plan.ar ?? 0))}.` : '';
    return { id: `firm-sc-${d.id}`, group, icon: 'alarm', title: `${pf.name}: ${d.title}`,
      detail: `${SR.AREAS[d.area] ?? 'Lieferkette'}${amt ? ` –${amt}` : ''} – Empfehlung „${d.opts.find((o) => o.id === d.rec)?.label ?? '–'}“ gilt ${left <= 0 ? 'ab morgen' : `nach ${left} Handelstag${left === 1 ? '' : 'en'}`}.`,
      deadline: ctx.dayStart(Math.max(0, left)), target: { view: 'gruender', area: d.area === 'einkauf' ? 'geschaeft/einkauf' : d.area === 'logistik' ? 'geschaeft/logistik' : d.area === 'vertrieb' ? 'geschaeft/vertrieb' : 'geschaeft/produkte' } };
  });
  return out;
});
// „Bestand knapp“ (Stufe 1): ein Eintrag je Firma unter „Im Blick“, zählt zum Deckel firmScTodoMax
registerTodo('firmscStock', (g, p) => {
  const F = g.firm;
  const pf = F?.firmOf?.(p.id);
  if (!pf?.sc?.stock || pf.status === 'closed' || !todoOwner(F, pf, p, 'einkauf') || !buyOn(F) || pf.sc.auto?.einkauf === 'ruhe') return [];
  const max = Math.max(1, Math.round(Number(F.cfg.firmScTodoMax ?? 3)));
  if ((pf.sc.dec?.length ?? 0) >= max) return [];
  const low = Object.entries(pf.sc.stock).filter(([, v]) => v.tgt >= 5 && v.days < SR.STOCK_LOW).map(([i]) => SR.INDICES[i]?.label ?? i);
  if (!low.length) return [];
  return [{ id: `firm-sc-stock-${pf.id}`, group: 'watch', icon: 'alarm', title: `${pf.name}: Bestand knapp`, detail: `${low.join(', ')}: weniger als ${SR.STOCK_LOW} Tage Sicherheitsbestand – eine Störung trifft jetzt die Produktion.`, target: { view: 'gruender', area: 'geschaeft/einkauf' } }];
});
