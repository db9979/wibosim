// Spielerfirmen, Erweiterungspaket 1: Patente und Lizenzen (firmip.js), Großkunden (firmclients.js), aktivistische
// Aktionäre (firmactivist.js), Quartals-Telefonkonferenz (firmcall.js). Dieses Modul bündelt die Einhängepunkte, damit
// firm.js und die übrigen gemeinsamen Dateien nur je eine Zeile brauchen (markiert mit „Paket 1“).
//
// Bewertung: Klumpenrisiko (Großkunden) und Streuung nach der Telefonkonferenz wirken als kleiner Abschlag im selben
// Kanal wie der Glaubwürdigkeitsabschlag (fundamentals.fundamentalValue liest f.credLog). Der Abschlag steht getrennt in
// pf.p1risk; f.credLog = pf.credLog + pf.p1risk wird täglich und nach jedem Bericht abgeglichen (firm.js und firmgov.js
// setzen f.credLog bei eigenen Änderungen auf pf.credLog zurück).
import * as IP from './firmip.js';
import * as CL from './firmclients.js';
import * as ACT from './firmactivist.js';
import * as CALL from './firmcall.js';
import { registerTodo } from './todo.js';
import { r2 } from './util.js';
import { revenueOf } from './firmops.js';
import { mio } from './firmstrat.js';

export { IP, CL, ACT, CALL };

/** Bewertungsabschlag (log.) einer notierten Firma aus Klumpenrisiko und Streuung */
export function riskOf(F, pf) {
  if (pf.status !== 'listed') return 0;
  const k = (CL.on(F) ? pf.clients?.risk ?? 0 : 0) + (CALL.on(F) ? CALL.riskOf(pf.call?.disp ?? 0) : 0);
  return r2(Math.min(0.04, k) * 1e4) / 1e4;
}
/** f.credLog mit dem Abschlag abgleichen (in der Neubewertung, außer während des eigenen Berichts) */
export function sync(F, pf, s) {
  const f = s?.fund;
  if (!f || pf.status !== 'listed' || s.delisted) return;
  const k = riskOf(F, pf);
  pf.p1risk = k;
  const want = r2(((pf.credLog ?? 0) + k) * 1e5) / 1e5;
  if (Math.abs((f.credLog ?? 0) - want) < 1e-6) return;
  if (F.inRep === pf.symbol) f.credLog = want; else F.g.econ.revalue(() => { f.credLog = want; });
}

/** täglich nach dem Firmentakt (firm.js newDay) */
export function dayAll(F) {
  for (const pf of F.active()) {
    if (pf.status === 'ipo') continue;
    try {
      IP.day(F, pf);
      CL.day(F, pf);
      if (pf.status === 'listed') {
        ACT.day(F, pf);
        CALL.day(F, pf);
        if (F.g.day % 3 === 0) ACT.rivals(F, pf);
        sync(F, pf, F.stockOf(pf));
      }
    } catch (e) { console.warn('[firma/paket1]', pf.id, e.message); }
  }
}
/** nach jedem Quartalsbericht (firm.js #afterReport, nach P.reportEnd) */
export function quarter(F, pf, s, q) {
  try { IP.quarter(F, pf, s); } catch (e) { console.warn('[firma/patente]', pf.id, e.message); }
  try { CL.quarter(F, pf, s); } catch (e) { console.warn('[firma/kunden]', pf.id, e.message); }
  if (pf.status === 'listed') {
    try { CALL.quarter(F, pf, s, q); } catch (e) { console.warn('[firma/telko]', pf.id, e.message); }
    sync(F, pf, s);
  }
}
/** nach der Analysten-Einschätzung (firm.js onEarnings): Klumpenrisiko und Streuung als Begründung */
export function coverage(F, pf, s) {
  const cov = pf.coverage;
  if (!cov || pf.status !== 'listed') return;
  const x = pf.clients;
  if (CL.on(F) && x?.cluster) {
    const top = CL.topOf(x);
    cov.why.push(`Klumpenrisiko: größter Kunde mit ${Math.round(top * 100)} % des Umsatzes`);
    if (!x.clusterNews) {
      x.clusterNews = true;
      const title = `Börsenzeitung: Klumpenrisiko bei ${pf.name} – ein Großkunde steht für ${Math.round(top * 100)} % des Umsatzes, Analysten rechnen einen Abschlag ein`;
      F.g.addNews({ id: `firmcl-${pf.id}-${F.g.day}`, title, source: 'Börsenzeitung', real: false, sentiment: -0.1, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol], ts: Date.now() }, false);
    }
  } else if (x) x.clusterNews = false;
  if (CALL.on(F) && (pf.call?.disp ?? 0) >= 0.2) cov.why.push(`Streuung der Schätzungen ${CALL.dispLabel(pf.call.disp)} (Telefonkonferenz)`);
}
/** vertrauliche Ansicht für die Gründergruppe (firm.js #detail) */
export function view(F, pf, p) {
  if (pf.status === 'ipo' || pf.status === 'closed') return null;
  const safe = (fn) => { try { return fn(); } catch (e) { console.warn('[firma/paket1]', e.message); return null; } };
  return { ip: safe(() => IP.view(F, pf, p)), clients: safe(() => CL.view(F, pf)), act: safe(() => ACT.view(F, pf)), call: safe(() => CALL.view(F, pf)), risk: pf.p1risk ?? 0 };
}
/** öffentliche Ansicht (firm.js publicInfo) */
export function publicView(F, pf, p) {
  if (pf.status === 'ipo' || pf.status === 'closed') return null;
  const safe = (fn) => { try { return fn(); } catch (e) { console.warn('[firma/paket1]', e.message); return null; } };
  return { ip: safe(() => IP.publicView(F, pf)), clients: safe(() => CL.publicView(F, pf)), act: safe(() => ACT.publicView(F, pf, p)), call: safe(() => CALL.publicView(F, pf)), risk: pf.p1risk ?? 0 };
}
/** Spieler-Aktionen (firm.js firmActions) */
export function actions(game, need) {
  const F = game.firm;
  return {
    firmPatent: (p, m) => ({ firm: IP.act(F, need(p), { op: m.op, id: m.id, to: m.to, fee: m.fee, quarters: m.quarters, k: m.k, offer: m.offer, suit: m.suit, lic: m.lic }) }),
    firmClient: (p, m) => ({ firm: CL.act(F, need(p), { id: m.id, choice: m.choice, over: m.over === true }) }),
    firmActivist: (p, m) => ACT.act(F, need(p), { op: m.op, symbol: m.symbol, kind: m.kind, conseq: m.conseq, target: m.target, id: m.id }),
    firmActStatement: (p, m) => ({ firm: ACT.statement(F, need(p), { id: m.id, text: m.text }) }),
    firmCallAnswer: (p, m) => ({ firm: CALL.answer(F, need(p), { answers: m.answers && typeof m.answers === 'object' ? m.answers : {}, texts: m.texts && typeof m.texts === 'object' ? m.texts : {} }) }),
  };
}
export function shiftDays(pf, d) { IP.shiftDays(pf, d); CL.shiftDays(pf, d); ACT.shiftDays(pf, d); CALL.shiftDays(pf, d); }
export function onClose(F, pf) { try { IP.onClose(F, pf); } catch (e) { console.warn('[firma/patente]', e.message); } }
// Hauptversammlung (firm.js agmItems/agmWeights/agmApply/agmPlan)
export const agmItems = (F, s, items) => ACT.agmItems(F, s, items);
export const agmWeights = (F, s) => ACT.agmWeights(F, s);
export const agmApply = (F, m, s, results) => ACT.agmApply(F, m, s, results);
export const agmPlanCheck = (F, p, o) => ACT.agmPlanCheck(F, p, o);
/** Misstrauensvotum (firmplay.gate) */
export const restriction = (F, pf) => ACT.restriction(F, pf);
/** Rivalen als Gründer (firmbot.act) */
export function bot(F, pf, p, strat, tryDo) {
  IP.bot(F, pf, p, strat, tryDo);
  CL.bot(F, pf, p, strat, tryDo);
  if (pf.status === 'listed') CALL.bot(F, pf, p, strat, tryDo);
}
/** Spielleitung: Kurzüberblick je Firma */
export function adminRow(pf) { return { ip: IP.adminRow(pf), clients: CL.adminRow(pf), act: ACT.adminRow(pf), risk: pf.p1risk ?? 0 }; }

// „Mein Tag“: Fristen der Gründergruppe (Telefonkonferenz, Vertragsverlängerung, Patentangebote, Patentklage)
/** „Jetzt entscheiden“ und Bereichs-Zähler der Firmenseite (firminfo.todo): add(id, level, title, text, due, area, founder) */
export function todo(F, pf, add) {
  if (pf.status === 'closed' || pf.status === 'ipo') return;
  const cur = pf.call?.cur;
  if (CALL.on(F) && cur && !cur.done) {
    const n = cur.qs.filter((q) => !cur.answers[q.id]).length;
    if (n) add(`call-${cur.id}`, 'hint', `Telefonkonferenz ${cur.label} beantworten`, `${n} Analystenfrage${n === 1 ? '' : 'n'} offen – ohne Antwort gilt „vorsichtig“.`, cur.due, 'vorstand/kapitalmarkt');
  }
  for (const c of (CL.on(F) ? pf.clients?.list ?? [] : []).filter((y) => y.renew)) add(`client-${c.id}`, 'hint', `Vertrag mit ${c.name} verlängern`, 'Halten, Rabatt oder Zusatzleistung – ohne Entscheidung gilt „halten“.', c.renew.due, 'geschaeft/kunden');
  for (const o of IP.on(F) ? pf.ip?.offers ?? [] : []) add(`ipoffer-${o.id}`, 'hint', `Patentangebot von ${o.fromName}`, o.kind === 'license' ? 'Lizenz annehmen oder ablehnen.' : 'Kauf annehmen oder ablehnen.', o.due, 'geschaeft/patente');
  for (const c of (IP.on(F) ? pf.ip?.suits ?? [] : []).filter((y) => y.role === 'beklagt' && y.status === 'frist')) add(`suit-${c.id}`, 'warn', `Patentklage von ${c.fromName}`, 'Vergleich oder Gericht – ohne Entscheidung geht es vor Gericht.', c.due, 'geschaeft/patente');
}

registerTodo('firmpaket1', (g, p, ctx) => {
  const F = g.firm;
  const pf = F?.firmOf?.(p.id);
  if (!pf || pf.status === 'closed' || pf.status === 'ipo') return [];
  const out = [], target = { view: 'gruender' };
  const left = (due) => Math.max(0, due - g.day);
  const cur = pf.call?.cur;
  if (CALL.on(F) && cur && !cur.done && cur.qs.some((q) => !cur.answers[q.id])) {
    out.push({ id: `firm-call-${cur.id}`, group: 'today', icon: 'alarm', title: `${pf.name}: Telefonkonferenz ${cur.label} beantworten`, detail: 'Drei Analystenfragen – ohne Antwort gilt „vorsichtig“.', deadline: ctx.dayStart(left(cur.due)), target: { ...target, area: 'vorstand/kapitalmarkt' } });
  }
  const revQ = pf.clients?.list?.some((y) => y.renew) ? revenueOf(F.stockOf(pf)).q : 0;
  for (const c of (CL.on(F) ? pf.clients?.list ?? [] : []).filter((y) => y.renew)) {
    out.push({ id: `firm-client-${c.id}-${c.renew.due}`, group: 'today', icon: 'handshake', title: `${pf.name}: Vertrag mit ${c.name} verlängern`, detail: `${revQ > 0 ? `Umsatz etwa ${mio(c.share * revQ)} je Quartal. ` : ''}Halten, Rabatt oder Zusatzleistung – sonst „halten“.`, deadline: ctx.dayStart(left(c.renew.due)), target: { ...target, area: 'geschaeft/kunden' } });
  }
  for (const o of IP.on(F) ? pf.ip?.offers ?? [] : []) out.push({ id: `firm-ipoffer-${o.id}`, group: 'watch', icon: 'briefcase', title: `${pf.name}: Patentangebot von ${o.fromName}`, detail: o.kind === 'license' ? 'Lizenz annehmen oder ablehnen.' : 'Kauf annehmen oder ablehnen.', target: { ...target, area: 'geschaeft/patente' } });
  for (const c of (IP.on(F) ? pf.ip?.suits ?? [] : []).filter((y) => y.role === 'beklagt' && y.status === 'frist')) {
    out.push({ id: `firm-suit-${c.id}`, group: 'urgent', icon: 'warn', title: `${pf.name}: Patentklage von ${c.fromName}`, detail: 'Vergleich oder Gericht – ohne Entscheidung geht es vor Gericht.', deadline: ctx.dayStart(left(c.due)), target: { ...target, area: 'geschaeft/patente' } });
  }
  return out;
});
