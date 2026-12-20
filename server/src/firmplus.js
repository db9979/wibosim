// Spielerfirmen, Paket „Strategie“: Einhängepunkt für firm.js und die übrigen Firmenmodule. Bündelt
//   firmesg.js    Verantwortungs-Rating (A–E), nachhaltiger Umbau, Nachhaltigkeitsbericht, Grünfonds, Boykott
//   firmsubs.js   Tochterfirmen und Holding (Budgetanteil, Verkauf, Abspaltung, Teilbörsengang)
//   firmabroad.js Auslandsmärkte in den Nachbarländern (Währung, Zölle, Anlauf, Rückzug)
//   firmlabor.js  Betriebsrat und Tarifrunde (einmal im Jahr, Warnstreik, Schlichtung, Streik)
// Zustand: an der Firma pf.esg, pf.subs/pf.subsLog, pf.abroad, pf.labor; übergreifend F.plus (Wechselkurse, Zölle,
// Grünfonds) – alles im Firmen-Schnappschuss (Diagnose-Export: Bereich meta:firm).
import * as C from './firmops.js';
import * as ESG from './firmesg.js';
import * as SUBS from './firmsubs.js';
import * as AB from './firmabroad.js';
import * as LAB from './firmlabor.js';
import * as BUY from './firmbuy.js';
import { registerTodo } from './todo.js';
import { budgetFree, budgetKinds } from './firmstrat.js';

export { ESG, SUBS, AB, LAB };
/** neue Strategien der Simulation (scripts/firmsim.mjs, Hebel und Börsengang in firmbot.js) */
export const STRATS_F = ['gruenbauer', 'greenwash', 'auslandzocker', 'holding', 'tarifhart'];

const live = (pf) => pf.status !== 'closed' && pf.status !== 'ipo';
/** Zustand anlegen (ältere Spielstände ziehen nach) */
export function ensure(F, pf) {
  F.plus ??= {};
  budgetKinds();
  ESG.ensure(pf, F); SUBS.ensure(pf); AB.ensure(pf); LAB.ensure(F, pf);
  return pf;
}

// ====================================================================== Takt (firm.js)
/** täglich je Firma (nach Schritt C) */
export function day(F, pf) {
  if (!C.on(F) || !live(pf)) return;
  const s = F.stockOf(pf);
  if (!s?.fund) return;
  ensure(F, pf);
  try { ESG.day(F, pf, s); } catch (e) { console.warn('[firma/verantwortung]', pf.id, e.message); }
  try { LAB.day(F, pf, s); } catch (e) { console.warn('[firma/tarif]', pf.id, e.message); }
  try { SUBS.day(F, pf); } catch (e) { console.warn('[firma/toechter]', pf.id, e.message); }
}
/** täglich über alle Firmen: Wechselkurse und Zölle, Grünfonds */
export function dayAll(F) {
  if (!C.on(F)) return;
  F.plus ??= {};
  try { AB.dayAll(F); } catch (e) { console.warn('[firma/ausland]', e.message); }
  try { ESG.dayAll(F); } catch (e) { console.warn('[firma/gruenfonds]', e.message); }
}
/** Quartalsbericht (nach Schritt C, Tiefe und Zukäufen; vor Gewinnbrücke und Quartalsnote) */
export function quarter(F, pf, s) {
  if (!C.on(F)) return;
  ensure(F, pf);
  for (const [k, fn] of [['tarif', LAB.quarter], ['personal', LAB.hrQuarter], ['ausland', AB.quarter], ['toechter', SUBS.quarter], ['verantwortung', ESG.quarter]]) {
    try { fn(F, pf, s); } catch (e) { console.warn(`[firma/${k}]`, pf.id, e.message); }
  }
}
export function shiftDays(pf, d) { ESG.shiftDays(pf, d); SUBS.shiftDays(pf, d); AB.shiftDays(pf, d); LAB.shiftDays(pf, d); }
export function shiftAll(F, d) { AB.shiftAll(F, d); }
export function onClose(F, pf) { try { ESG.onClose(F, pf); } catch (e) { console.warn('[firma/plus]', e.message); } }

// ====================================================================== Brücken (spinoff.js, ipo.js, firmbuy.js, firmmarket.js, firmdepth.js)
export const onSpinoff = (F, rec, child, x) => SUBS.onSpinoff(F, rec, child, x);
export const carveFund = (F, x) => SUBS.carveFund(F, x);
export const onCarveListed = (F, x, s) => SUBS.onCarveListed(F, x, s);
export const onCarveCancelled = (F, x) => SUBS.onCarveCancelled(F, x);
export const adopt = (F, pf, s, x) => SUBS.adopt(F, pf, s, x);
export const subsidyK = (F, pf) => ESG.subsidyK(F, pf);
export const adjustCands = (F, pf, list) => ESG.adjustCands(F, pf, list);

// ====================================================================== Ansichten
export function view(F, pf, p) {
  if (!C.on(F) || !live(pf)) return null;
  const s = F.stockOf(pf);
  if (!s?.fund) return null;
  ensure(F, pf);
  return {
    esg: ESG.on(F) ? ESG.view(F, pf, s) : null,
    subs: SUBS.on(F) ? SUBS.view(F, pf, s) : null,
    abroad: AB.on(F) ? AB.view(F, pf, s) : null,
    labor: LAB.on(F) ? LAB.view(F, pf, s) : null,
    hr: LAB.hrOn(F) ? LAB.hrView(F, pf, s) : null,   // Paket 5: Personalplan, Weiterbildung, Mitbestimmung
  };
}
export function publicView(F, pf) {
  if (!C.on(F) || pf.status === 'ipo') return null;
  const v = { esg: ESG.publicView(F, pf), subs: SUBS.publicView(F, pf), abroad: AB.publicView(F, pf), labor: LAB.publicView(F, pf) };
  return Object.values(v).some(Boolean) ? v : null;
}
export function adminRow(pf) { return { ...ESG.adminRow(pf), ...SUBS.adminRow(pf), ...AB.adminRow(pf), ...LAB.adminRow(pf) }; }
/** „Als Nächstes“ (firminfo.calendar): add(day, kind, title, detail, level) */
export function calendar(F, pf, add) {
  if (!C.on(F) || !live(pf)) return;
  ensure(F, pf);
  LAB.calendar(F, pf, add); AB.calendar(F, pf, add);
}
/** „Jetzt entscheiden“ (firminfo.todo): add(id, level, title, text, due, area, founder) */
export function todo(F, pf, add) {
  if (!C.on(F) || !live(pf)) return;
  ensure(F, pf);
  LAB.todo(F, pf, add); AB.todo(F, pf, add); SUBS.todo(F, pf, add);
}
// „Mein Tag“: offene Tarifrunde als dringende Entscheidung
registerTodo('firmplus', (g, p, ctx) => {
  const F = g.firm;
  const pf = F?.firmOf?.(p.id);
  const r = pf?.labor?.round;
  if (!r || pf.owner !== p.id || !LAB.on(F)) return [];
  const left = r.due - g.day;
  return [{ id: `firm-tarif-${r.id}`, group: 'urgent', icon: 'warn', title: `${pf.name}: Tarifrunde entscheiden`, detail: left <= 0 ? 'Frist endet heute – sonst Zwangsschlichtung.' : `Gewerkschaft fordert ${r.demand.toLocaleString('de-DE')} %, noch ${left} Handelstag${left === 1 ? '' : 'e'}.`, deadline: ctx.dayStart(Math.max(0, left)), target: { view: 'gruender', area: 'personal/tarif' } }];
});

// ====================================================================== Aktionen (firm.js firmActions)
/** Verantwortung: Umbau bzw. Nachhaltigkeitsbericht (firm.esg – Aktion firmEsg und Beschlussbogen) */
export function esgAct(F, p, o) { return ESG.act(F, p, o); }
export function actions(game, need) {
  return {
    firmEsg: (p, m) => ({ firm: game.firm.esg(need(p), { op: m.op, size: m.size, tone: m.tone, over: m.over === true }) }),
    firmAbroad: (p, m) => ({ firm: AB.act(game.firm, need(p), { op: m.op, id: m.id, quarters: m.quarters, over: m.over === true }) }),
    firmSubs: (p, m) => ({ firm: SUBS.act(game.firm, need(p), { op: m.op, id: m.id, pct: m.pct, keep: m.keep }) }),
    firmLabor: (p, m) => ({ firm: LAB.act(game.firm, need(p), { choice: m.choice }) }),
    firmPersonal: (p, m) => ({ firm: LAB.hrAct(game.firm, need(p), { op: m.op, plan: m.plan, train: m.train, over: m.over === true }) }),
  };
}

// ====================================================================== Bots (firmbot.js act)
export function botAct(F, pf, p, strat, tryDo) {
  if (!C.on(F) || !live(pf) || (pf.reports ?? 0) < 1) return;
  const s = F.stockOf(pf);
  if (!s?.fund) return;
  ensure(F, pf);
  LAB.botAct(F, pf, p, strat, tryDo);
  ESG.botAct(F, pf, p, strat, tryDo, s);
  AB.botAct(F, pf, p, strat, tryDo, s, budgetFree(F, pf, s));
  SUBS.botAct(F, pf, p, strat, tryDo, s, BUY);
}
