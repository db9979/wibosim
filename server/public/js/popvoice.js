// Bevölkerung (Politik → Bevölkerung / Vorlagen): Stimmungsbericht der Woche, Umfrage-Kommentar im Wahlkampf und
// „Frag das Volk“ – Test einer Vorlage vor dem Einbringen (Server: popvoice.js). Texte vom Sprachmodell tragen ein
// kleines „KI“-Kürzel; alle Zahlen kommen aus den Regeln des Spiels.
import { S, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, eur, int, patch } from './util.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { rateHtml } from './textrate.js';
import { pplPic } from './art/pplui.js';   // Porträts der befragten Menschen (erfunden)

const GROUP_ICON = { arbeit: 'helmet', rente: 'glasses', unter: 'briefcase', jung: 'cap', land: 'tractor' };
const GROUP_SHORT = { arbeit: 'Beschäftigte', rente: 'Rentner', unter: 'Unternehmen', jung: 'Junge Leute', land: 'Land' };
export const kiTag = (by) => (by === 'ki' ? ' <span class="ki-badge" title="Vom Sprachmodell formuliert – die Zahlen stammen aus dem Spiel">KI</span>' : '');

let last = null;           // {res, usedToday} – letztes eigenes Ergebnis von „Frag das Volk“
let loadedFor = null;      // für welchen Spieler das letzte Ergebnis geholt wurde
let busy = false;

// ================================================================ Stimmungsbericht und Umfrage-Kommentar
function weekHtml(w) {
  if (!w) return '<p class="muted">Der erste Stimmungsbericht erscheint mit dem nächsten Handelstag – danach jede Woche (alle fünf Handelstage).</p>';
  const chips = (w.groups ?? []).map((x) => `<li class="pv-chip">${icon(GROUP_ICON[x.id] ?? 'users', { size: 15 })}<span>${esc(GROUP_SHORT[x.id] ?? x.id)}</span>
    <b class="num ${x.mood >= 57 ? 'up' : x.mood <= 43 ? 'down' : ''}">${int(x.mood)}</b>${x.change ? `<span class="small ${x.change > 0 ? 'up' : 'down'}"><span aria-hidden="true">${x.change > 0 ? '▲' : '▼'}</span>${int(Math.abs(x.change))}<span class="sr"> Punkte ${x.change > 0 ? 'mehr' : 'weniger'} als in der Vorwoche</span></span>` : ''}</li>`).join('');
  return `<p class="pv-meta muted small">${icon('calendar', { size: 14 })} ${esc(dayLbl(w.day, { wd: true }))} · Stimmung 0–100, Pfeil = Veränderung zur Vorwoche</p>
    <ul class="plain pv-chips">${chips}</ul>
    <p class="pv-text">${esc(w.text)}${kiTag(w.by)}${rateHtml(w)}</p>${reportageHtml(w.reportage, w.groups)}`;
}
/** Reportage „Stimmung in Wiborien“: eine Person je Bevölkerungsgruppe (erfunden, Stimmung aus dem Spiel) */
function reportageHtml(r, groups = []) {
  if (!r?.lines?.length) return '';
  return `<details class="pv-rep"><summary>${icon('news', { size: 15 })} <b>Reportage: ${esc(r.title ?? 'Stimmung in Wiborien')}</b>${kiTag(r.by)}</summary>
    <ul class="plain pv-rep-l">${r.lines.map((x) => `<li>${pplPic(x.who || x.group, { size: 36, seed: `${x.who}|${x.group}|rep`, role: x.group, mood: groups.find((g) => g.id === x.group)?.mood ?? 50, label: x.who ? `Porträt: ${x.who}` : 'Porträt' })}<div><p class="small muted">${esc(x.who ?? '')}</p><p class="small">${esc(x.text)}</p></div></li>`).join('')}</ul></details>`;
}
function pollHtml(n) {
  if (!n) return '<p class="muted small">Erscheint zum Auftakt des Wahlkampfs und kurz vor der Wahl: Welche Bevölkerungsgruppe wandert zu welcher Partei?</p>';
  return `<p class="pv-meta muted small">${icon('ballot', { size: 14 })} ${esc(n.phase === 'end' ? 'Kurz vor der Wahl' : 'Wahlkampfauftakt')} · ${esc(dayLbl(n.day, { wd: true }))}</p>
    <p class="pv-text">${esc(n.text)}${kiTag(n.by)}</p>`;
}
/** Teil der Ansicht „Bevölkerung“ (aus politics.js#renderVolk) */
export function renderPopVoice(pop) {
  if ($('#plWeek')) patch($('#plWeek'), weekHtml(pop?.week));
  if ($('#plPollNote')) patch($('#plPollNote'), pollHtml(pop?.pollNote));
}

// ================================================================ Frag das Volk
function bars(groups) {
  const rows = [...groups].sort((a, b) => b.amt - a.amt);
  return `<ul class="plain pop-imp pv-imp">${rows.map((g) => `<li><span>${icon(GROUP_ICON[g.id] ?? 'users')} ${esc(GROUP_SHORT[g.id] ?? g.name)}</span>
    <span class="pop-bar" aria-hidden="true"><span class="${g.amt >= 0 ? 'up' : 'down'}" style="width:${Math.min(50, (Math.abs(g.amt) / 0.35) * 50).toFixed(0)}%;${g.amt >= 0 ? 'left:50%' : 'right:50%'}"></span></span>
    <span class="${g.amt > 0.02 ? 'up' : g.amt < -0.02 ? 'down' : 'muted'}">${g.amt > 0.02 ? 'dafür' : g.amt < -0.02 ? 'dagegen' : 'kaum betroffen'}</span></li>`).join('')}</ul>`;
}
function resultHtml(r) {
  if (!r) return '';
  const hint = r.hint?.groups ? Object.entries(r.hint.groups).map(([id, amt]) => ({ id, amt })) : null;
  return `<div class="pv-res" role="status">
    <p class="pv-res-h">${icon('users', { size: 16 })} <b>„${esc(r.title)}“</b>${kiTag(r.by)} <span class="muted small">· Umfrage ${esc(dayLbl(r.day, { wd: true }))}</span></p>
    ${bars(r.groups ?? [])}
    <p class="small">${esc(r.text)}</p>
    ${(r.voices ?? []).map((v) => `<blockquote class="pop-voice ppl-q">${pplPic(v.who, { size: 36, seed: `${v.who}|${v.text}`, role: v.group, mood: v.amt < 0 ? 'worried' : 'smile', label: `Porträt: ${v.who}` })}<span>„${esc(v.text)}“<small class="block muted">– ${esc(v.who)}</small></span></blockquote>`).join('')}
    ${hint ? `<details class="pv-hint"><summary>Einschätzung des Sprachmodells (nur ein Hinweis)</summary>${bars(hint)}${r.hint.reason ? `<p class="small">${esc(r.hint.reason)}</p>` : ''}</details>` : ''}
    ${r.pending ? '<p class="muted small pv-wait" aria-busy="true">Das Sprachmodell formuliert noch – die Einschätzung oben gilt schon.</p>' : ''}
    <p class="muted small">Nur ein Hinweis: Wie die Gruppen wirklich reagieren, ergibt sich beim Beschluss nach den Regeln des Spiels.</p></div>`;
}
/** Knopf und Ergebnis unter dem Formular „Vorlage einbringen“ (Platzhalter #popAskBox aus politics.js) */
export function renderAsk() {
  const box = $('#popAskBox');
  if (!box) return;
  const a = S.population?.ask;
  if (!a?.on || !loggedIn()) { patch(box, ''); return; }
  if (loadedFor !== S.profile?.name) { loadedFor = S.profile?.name; last = null; loadLast(); }
  const used = !!last?.usedToday;
  patch(box, `<div class="pv-ask">
      <button type="button" class="btn ghost pv-ask-btn" data-act="popAsk"${used || busy ? ' disabled' : ''} aria-describedby="pvAskNote">${icon('megaphone', { size: 16 })} Frag das Volk${a.cost ? ` (${eur(a.cost, 0)})` : ''}</button>
      <p class="muted small" id="pvAskNote">${used ? 'Heute hast du das Volk schon gefragt – am nächsten Handelstag wieder.' : `Teste den Entwurf vor dem Einbringen: Wie würden die Bevölkerungsgruppen reagieren? Einmal je Handelstag${a.cost ? `, kostet ${eur(a.cost, 0)} Spielgeld` : ''}.`}</p>
    </div>${resultHtml(last?.res)}`);
}
async function loadLast() {
  try { last = (await request('popAskLast', {}, { feedback: false })).popAsk; renderAsk(); } catch { /* egal */ }
}
async function onAsk() {
  const tpl = $('#propTpl')?.value, sec = $('#propSector')?.value;
  if (!tpl || !sec || busy) return;
  const cost = S.population?.ask?.cost ?? 0;
  const title = $('.prop-title')?.textContent ?? '';
  if (cost && !(await ask({ title: 'Frag das Volk?', html: `<p>Wie käme ${esc(title || 'dein Entwurf')} bei den Bevölkerungsgruppen an?</p><p class="muted small">Die Umfrage kostet <b>${eur(cost, 0)}</b> aus deinem Hauptdepot und geht einmal je Handelstag. Es wird nichts eingebracht.</p>`, ok: `Fragen (${eur(cost, 0)})` }))) return;
  busy = true; renderAsk();
  try {
    const r = await request('popAsk', { template: tpl, sector: sec });
    last = { res: r.popAsk, usedToday: true };
    toast('Die Umfrage ist da – das Ergebnis steht unter dem Formular.', 'ok');
  } catch (err) {
    toast(err.message, 'err');
    if (/heute schon/.test(err.message)) last = { ...(last ?? {}), usedToday: true };
  } finally { busy = false; renderAsk(); }
}

export function initPopVoice() {
  document.addEventListener('click', (e) => { if (e.target.closest('[data-act="popAsk"]')) onAsk(); });
  // Modelltext nachgereicht (oder Modell nicht erreichbar): Ergebnis austauschen
  on('popAsk', (m) => { if (m.popAsk && (!last?.res || last.res.id === m.popAsk.id)) { last = { res: m.popAsk, usedToday: true }; renderAsk(); } });
}
