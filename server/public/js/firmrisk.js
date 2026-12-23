// Meine Firma: Vorstandsanlässe, Bankgespräch und Preisrisiko, Stufenentscheidung in Projekten (Server: firmanlass.js,
// firmrisk.js, firmops.js; docs/BALANCING.md, Abschnitt 36). Nur Darstellung und Klicks – gerechnet wird auf dem Server.
import { ask } from './ui.js';
import { esc, int } from './util.js';
import { mio } from './firmfmt.js';
import { choiceHtml, anlassChoice, bankChoice, stageChoice, dueTxt } from './firmchoice.js';   // Entscheidung zum Vergleichen
export { dueTxt };
import { clsPickHtml, pickedCls } from './firmsc.js';   // Lieferkette: Preisklasse vor der Markteinführung

const card = (title, body, extra = '') => `<div class="card"${extra}><h2 class="card-h">${title}</h2><div class="body">${body}</div></div>`;
const pc = (x) => `${Math.round((x ?? 0) * 100)} %`;
const dis = (f) => (f.isFounder ? '' : ' disabled');

// ================================================================ Vorstandsanlass
/** Karte des offenen Vorstandsanlasses (oder der letzten Entscheidungen) */
export function anlassHtml(f) {
  const v = f.anlass;
  if (!v) return '';
  const a = v.cur;
  if (!a) {
    if (!v.log?.length) return '';
    return card('Vorstandsanlässe', `<p class="small muted">Etwa einmal je Woche legt der Alltag dem Vorstand eine Entscheidung vor – Frist bis zum Abend.</p>
      <ul class="small firm-dec">${v.log.slice(0, 5).map((x) => `<li>Tag ${int(x.day)}: ${esc(x.title)} (${esc(x.name)}) – ${x.auto ? '<span class="down">Frist verpasst</span>, ' : ''}„${esc(x.choice)}“</li>`).join('')}</ul>
      ${v.pending ? `<p class="small muted">${int(v.pending)} ${v.pending === 1 ? 'Folge zeigt' : 'Folgen zeigen'} sich mit dem nächsten Quartalsbericht.</p>` : ''}`, ' id="firmAnlassLog"');
  }
  return card(`Vorstandsanlass: ${esc(a.title)} <span class="badge-s halt">bis ${esc(dueTxt(a.dueAt))}</span>`, `
    <p>${esc(a.text)}</p>
    ${choiceHtml(anlassChoice(f))}
    <p class="small muted">Keine Antwort ist immer die beste: Was im Mittel mehr bringt, streut stärker.</p>`, ' id="firmAnlassCard"');
}

// ================================================================ Bank und Preisrisiko
const COV_TXT = { ok: 'eingehalten', warn: 'knapp – Vorwarnung', bruch: 'gebrochen' };
export function bankHtml(f) {
  const r = f.risk;
  if (!r) return '';
  const c = r.cov ?? {}, L = c.limits;
  const fx = (x) => (x == null || Math.abs(x) > 50 ? '–' : x.toLocaleString('de-DE', { maximumFractionDigits: 1 }));
  const talk = choiceHtml(bankChoice(f));
  const insts = (r.insts ?? []).filter((x) => x.share > 0.001).map((x) => `<li>${esc(x.label)}: Anteil am Geschäft ${pc(x.share)}, abgesichert ${pc(x.cover)}${x.hit ? ` – ein deutlicher Schock kostet etwa ${mio(x.hit)}` : ''}</li>`).join('');
  return card(`Bank und Risiko${r.talk ? ' <span class="badge-s halt">Bankgespräch</span>' : ''}`, `
    ${r.talk ? `<p><b>Die Bank verlangt eine Antwort bis Handelstag ${int(r.talk.due)}</b> (noch ${int(Math.max(0, r.talk.left))} Handelstag${r.talk.left === 1 ? '' : 'e'}): ${esc((r.talk.reasons ?? []).join(', '))}. Ohne Antwort kündigt sie den Kredit; ein weiterer Bruch danach bedeutet die Insolvenz.</p>${talk}` : ''}
    <p class="small">Kreditauflagen: <b>${esc(COV_TXT[c.state] ?? '–')}</b> · ${c.lev != null && c.lev < 0 ? `Nettokasse ${r.nd != null ? mio(-r.nd) : ''} (keine Nettoschulden)${L ? ` – Grenze ${fx(L.lev)}-faches EBITDA an Nettoschulden` : ''}` : `Verschuldung ${fx(c.lev)}-faches EBITDA${r.nd != null && r.nd > 0 ? ` (Nettoschulden ${mio(r.nd)})` : ''}${L ? ` (Grenze ${fx(L.lev)}, Vorwarnung ab ${fx(L.warnLev)})` : ''}`} · Zinsdeckung ${fx(c.icr)}${L ? ` (mindestens ${fx(L.icr)})` : ''} · Note ${esc(c.rating ?? '–')}${L ? ` (Grenze ${esc(L.n)})` : ''}.</p>
    <p class="small muted">Unterhalb von BBB kostet jede Notenstufe Zinsaufschlag auf die Nettoschulden${r.nextFee ? ` – beim nächsten Bericht etwa ${mio(r.nextFee)}` : ''}${r.interest ? `; bisher ${mio(r.interest)}` : ''}. ${r.waivers ? `Die Bank hat ${int(r.waivers)}-mal verzichtet (höchstens zweimal). ` : ''}${r.called ? '<b>Die Bank hat gekündigt</b> – ein weiterer Bruch in den nächsten Berichten bedeutet die Insolvenz.' : ''}</p>
    ${r.talk ? '<details class="tm-fold" data-k="bank-risk"><summary>Preisrisiko und Verlauf</summary>' : '<h3 class="h4">Preisrisiko</h3>'}
    <p class="small">Seltene Preisschocks (je Rohstoff und Dollar etwa ${pc(r.shockP)} je Quartal) treffen alle Firmen zugleich – nur den nicht abgesicherten Teil. Offenes Risiko: <b>${mio(r.openE)}</b> bei einem einfachen Schock${r.adj ? `, das kostet <b>${(r.adj).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Notenstufen</b>` : ''}${r.valueK ? ` und ${r.valueE ? `etwa ${mio(r.valueE)} Firmenwert (${pc(r.valueK)})` : `${pc(r.valueK)} Bewertung`}` : ''}. Schwankende Gewinne senken den Multiple ebenfalls (Streuung zuletzt ${pc(r.vol)}).</p>
    ${insts ? `<ul class="small">${insts}</ul>` : ''}
    ${r.last ? `<p class="small muted">Letzter Schock (${esc(r.last.inst)}, Tag ${int(r.last.day)}): ${mio(r.last.hit)} Schaden${r.last.saved ? `, ${mio(r.last.saved)} abgesichert` : ''}.</p>` : ''}
    ${r.log?.length ? `<ul class="small firm-dec">${r.log.slice(0, 4).map((x) => `<li>Tag ${int(x.day)}: ${esc(x.what)}</li>`).join('')}</ul>` : ''}${r.talk ? '</details>' : ''}`, ' id="firmBankCard"');
}

// ================================================================ Stufenentscheidung im Projekt
export function pickHtml(f, x) {
  const k = x.pick;
  if (!k) return '';
  return `<div class="fp-pick" id="fpPick-${esc(x.id)}" role="group" aria-label="Stufenentscheidung ${esc(x.name)}">
    <p class="small"><b>Befund: ${esc(k.signalLabel)}</b> – ${esc(k.signalText)} Wie geht es mit ${esc(k.stage)} weiter? Frist ${esc(dueTxt(k.dueAt))}.</p>
    ${clsPickHtml(x, k, dis(f))}
    ${choiceHtml(stageChoice(f, x))}</div>`;
}

/** Klicks (aus firmctl.initFirmCtl): true, wenn behandelt */
export async function riskAct(act, a, run) {
  if (act === 'firmAnlassOpt') {
    if (await ask({ title: `„${a.dataset.label}“ wählen?`, text: 'Die Entscheidung lässt sich nicht zurücknehmen; manche Folgen zeigen sich erst mit dem nächsten Quartalsbericht.', ok: `„${a.dataset.label}“ wählen`, cancel: 'Noch überlegen' })) run('firmAnlass', { option: a.dataset.opt }, `Vorstandsanlass: „${a.dataset.label}“ gewählt.`);
    return true;
  }
  if (act === 'firmBankOpt') {
    if (await ask({ title: `Bank: „${a.dataset.label}“?`, text: 'Die Antwort an die Bank lässt sich nicht zurücknehmen.', ok: `„${a.dataset.label}“`, cancel: 'Noch überlegen', danger: a.dataset.opt === 'nichts' })) run('firmBank', { option: a.dataset.opt }, `Bankgespräch: „${a.dataset.label}“.`);
    return true;
  }
  if (act === 'firmLiqOpt') {
    if (await ask({ title: `Liquidität: „${a.dataset.label}“?`, text: 'Die Maßnahme lässt sich nicht zurücknehmen; die Kosten stehen als Einmaleffekt im Quartal.', ok: `„${a.dataset.label}“`, cancel: 'Noch überlegen' })) run('firmLiq', { option: a.dataset.opt }, `Liquidität: „${a.dataset.label}“.`);
    return true;
  }
  if (act === 'firmStageOpt') {
    if (a.dataset.opt === 'stopp' && !(await ask({ title: 'Projekt beenden?', text: 'Die bisherigen Kosten sind verloren; es entstehen keine weiteren.', ok: 'Projekt beenden', cancel: 'Weiterlaufen lassen', danger: true }))) return true;
    const cls = a.dataset.opt === 'stopp' ? null : pickedCls(a);   // Lieferkette: Preisklasse vor der Markteinführung
    run('firmProject', { op: 'stage', id: a.dataset.id, choice: a.dataset.opt, ...(cls ? { cls } : {}) }, `Projekt: „${a.dataset.label}“.`);
    return true;
  }
  return false;
}
