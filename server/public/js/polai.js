// Politik: KI-Texte (Team P) – Darstellung der erzählenden Politik-Texte aus polai.js: Begründung von Vorlagen aus den
// Nachrichten, Ausschussbericht „Was ändert sich für wen?“, TV-Duell und Wahlkampf, Koalitionsverhandlungen und -vertrag,
// Wahlprogramme, Misstrauensvotum (Begründung/Erwiderung), Bürgerfragen und die politische Lage im Morgenbriefing.
// Texte vom Sprachmodell tragen by: 'ki' und das kleine „KI“-Kürzel. Alles wird escaped – Modelltexte sind nur Daten.
import { S, changed, loggedIn } from './state.js';
import { request, on } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, patch } from './util.js';
import { icon } from './icons.js';
import { kiTag, paras, speechHtml } from './stage.js';
import { rateHtml } from './textrate.js';   // Daumen an der politischen Lage (nur Offline-Text)
import { emptyArt } from './art.js';
import { dayLbl } from './days.js';
import { partyLogo } from './art/partylogo.js';

const ANSWER_LEN = [30, 600];
const PROGRAM_LEN = [40, 700];
const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c ?? '')) ? c : '#888888');
const pmark = (p, size = 20) => partyLogo(p ? { id: p.id, short: p.short, color: color(p.color) } : null, { size });

// ================================================================ Gesetzgebung
/** Begründung einer Vorlage aus den Nachrichten (Wirkung aus festen Bausteinen) */
export function reasonHtml(e) {
  if (!e?.reason) return '';
  return `<p class="pai-reason small">${icon('news', { size: 14 })} <b>Warum jetzt?</b> ${esc(e.reason)}${e.ki ? ' <span class="stage-ki" title="Titel und Begründung vom Sprachmodell vorgeschlagen – die Wirkung stammt aus einem festen Baustein des Spiels">KI</span>' : ''}</p>`;
}

/** Ausschussbericht „Was ändert sich für wen?“ – eingeklappt */
export function reportHtml(rep, { open = false } = {}) {
  if (!rep?.text) return '';
  return `<details class="pai-report"${open ? ' open' : ''}><summary>${icon('users', { size: 14 })} Ausschussbericht: Was ändert sich für wen?</summary>
    <div class="pai-report-t">${paras(rep.text)}${kiTag(rep.by)}</div></details>`;
}

// ================================================================ Wahlkampf & Koalition
const SCENE_ICON = { duel: 'chat', rally: 'megaphone', patzer: 'warn' };
function sceneHtml(sc) {
  const party = (id) => S.government?.parties?.find((p) => p.id === id);
  const body = sc.kind === 'duel'
    ? `<ol class="pai-proto">${sc.lines.map((l) => `<li class="${l.party ? '' : 'mod'}">${l.party ? pmark(party(l.party), 18) : ''}<b>${esc(l.who)}:</b> ${esc(l.text)}</li>`).join('')}</ol>`
    : `<p class="small">${esc(sc.lines?.[0]?.text ?? '')}</p>`;
  return `<li class="pai-scene k-${esc(sc.kind)}"><details${sc.kind === 'duel' ? '' : ' open'}><summary>${icon(SCENE_ICON[sc.kind] ?? 'megaphone', { size: 15 })} <b>${esc(sc.title)}</b>
    <span class="muted small">${dayLbl(sc.day)}${sc.topics?.length ? ` · ${sc.topics.map((t) => esc(t)).join(', ')}` : ''}</span></summary>${body}${kiTag(sc.by)}</details></li>`;
}
/** TV-Duell, Kundgebungen und Patzer der laufenden Wahl */
export function scenesHtml(scenes) {
  if (!scenes?.length) return '';
  return `<h3 class="h4">${icon('megaphone', { size: 16 })} Wahlkampf</h3><ul class="plain pai-scenes">${scenes.map(sceneHtml).join('')}</ul>
    <p class="muted small">Wer ein Duell gewinnt oder eine Kundgebung gut übersteht, entscheiden die Regeln des Spiels – die Texte erzählen es nur.</p>`;
}
/** Chronik der Koalitionsverhandlungen und der Koalitionsvertrag als Text */
export function talksHtml(t) {
  if (!t?.steps?.length) return '';
  return `<details class="pai-talks"><summary>${icon('handshake', { size: 15 })} <b>Koalitionsverhandlungen</b> <span class="muted small">(${int(t.steps.length)} Schritte)</span></summary>
    <ol class="pai-chron">${t.steps.map((s) => `<li><b>${esc(s.title)}</b><p class="small">${esc(s.text)}${kiTag(s.by)}</p></li>`).join('')}</ol></details>
    ${t.contract?.text ? `<details class="pai-contract"><summary>${icon('doc', { size: 15 })} <b>Koalitionsvertrag im Wortlaut</b></summary><div class="small">${paras(t.contract.text)}${kiTag(t.contract.by)}</div></details>` : ''}`;
}

// ================================================================ Misstrauensvotum
export function noConfSpeechesHtml(nc) {
  if (!nc?.motion?.text && !nc?.reply?.text) return '';
  return `<div class="stage-debate-g pai-nc">${speechHtml(nc.motion, { side: 'contra' })}${speechHtml(nc.reply, { side: 'pro' })}</div>
    <p class="muted small">Links die Begründung des Antrags, rechts die Erwiderung der Regierung.</p>`;
}

// ================================================================ Wahlprogramme
let sugg = null;   // letzter Vorschlag für das eigene Programm {partyId, text, by, pending}
export function programsHtml(gv) {
  const list = (gv?.parties ?? []).filter((p) => p.program?.text || (!p.npc && p.id === gv.me?.party));
  if (!list.length) return emptyArt('doc', 'Die Wahlprogramme erscheinen mit dem nächsten Handelstag.', { size: 'sm' });
  return `<ul class="plain pai-progs">${list.map((p) => `<li><details${p.id === gv.me?.party ? ' open' : ''}><summary>${pmark(p, 22)}<b>${esc(p.short)}</b> <span class="muted small">${esc(p.name)}</span>${p.program?.by === 'spieler' ? ' <span class="badge-s battle">von der Partei</span>' : ''}</summary>
    ${p.program?.text ? `<div class="small">${paras(p.program.text)}${kiTag(p.program.by)}</div>` : '<p class="muted small">Noch kein Programm veröffentlicht.</p>'}</details></li>`).join('')}</ul>`;
}
/** Formular für die eigene Spielerpartei (Gründer/in speichert, Mitglieder holen Vorschläge) */
export function programFormHtml(gv) {
  const me = gv?.me;
  const pp = (gv?.parties ?? []).find((p) => !p.npc && p.id === me?.party);
  if (!loggedIn() || !pp) return '';
  const cur = sugg?.partyId === pp.id ? sugg : null;
  return `<form id="ppForm" class="pai-ppform" novalidate>
    <h3 class="h4">Programm der ${esc(pp.short)}</h3>
    <div class="field"><label for="ppText">Kurzprogramm (${PROGRAM_LEN[0]}–${PROGRAM_LEN[1]} Zeichen)</label>
      <textarea id="ppText" rows="5" maxlength="${PROGRAM_LEN[1]}" ${me?.founder ? '' : 'readonly'}>${esc(cur?.text ?? pp.program?.text ?? '')}</textarea></div>
    <p class="muted small" id="ppHint" aria-live="polite">${cur?.pending ? 'Das Sprachmodell formuliert noch – der Vorschlag oben ist die Vorlage aus den Positionen der Partei.' : cur ? `Vorschlag ${cur.by === 'ki' ? 'vom Sprachmodell' : 'aus den Positionen der Partei'} – frei bearbeitbar.` : 'Der Vorschlag entsteht aus den Positionen der Partei; danach frei bearbeitbar.'}</p>
    <div class="pai-row"><button type="button" class="btn ghost small" data-act="ppSuggest">Vorschlag holen</button>
      ${me?.founder ? '<button type="submit" class="btn small">Programm veröffentlichen</button>' : '<span class="muted small">Veröffentlichen kann die Gründerin bzw. der Gründer der Partei.</span>'}</div>
    <p class="muted small">Öffentlich sichtbar. Bitte keine echten Parteien, Personen oder Links – Wiborien ist erfunden.</p></form>`;
}

// ================================================================ Bürgerfragen
function qHtml(q, mine = false) {
  return `<li class="pai-q${mine ? ' mine' : ''}"><p class="pai-q-who small muted">${icon('chat', { size: 14 })} ${esc(q.asker)} an <b>${esc(q.name)}</b> (${esc(q.office)}) · ${dayLbl(q.day)}</p>
    <blockquote class="pop-voice">„${esc(q.text)}“${kiTag(q.by)}</blockquote>
    ${q.answer ? `<p class="small pai-ans"><b>${q.ansBy === 'buero' ? 'Antwort des Büros' : 'Antwort'}:</b> ${esc(q.answer)}${q.ansBy === 'buero' && q.ansKi ? kiTag('ki') : ''}${q.good ? ' <span class="badge-s earn">bürgernah</span>' : ''}</p>` : ''}
    ${mine ? `<form class="pai-qform" data-id="${esc(q.id)}" novalidate><div class="field"><label for="cqText-${esc(q.id)}">Deine Antwort (${ANSWER_LEN[0]}–${ANSWER_LEN[1]} Zeichen, bis Ende von ${esc(dayLbl(q.due))})</label>
      <textarea id="cqText-${esc(q.id)}" rows="3" maxlength="${ANSWER_LEN[1]}"></textarea></div><button type="submit" class="btn small">Antwort veröffentlichen</button>
      <p class="muted small">Ohne Antwort bis zur Frist antwortet dein Büro neutral. Konkrete, eigene Antworten bringen einen Punkt Bürgernähe (begrenzt je Saison).</p></form>` : ''}</li>`;
}
export function questionsHtml(pa, gv) {
  const ai = pa?.ai ?? {};
  const mine = ai.mine ?? [];
  const done = ai.questions ?? [];
  const civic = gv?.me?.civic ?? 0;
  return `${mine.length ? `<h3 class="h4">Frage an dich</h3><ul class="plain pai-qs">${mine.map((q) => qHtml(q, true)).join('')}</ul>` : ''}
    ${loggedIn() && civic ? `<p class="small">Deine Bürgernähe in dieser Saison: <b>${int(civic)}</b> Punkte</p>` : ''}
    ${done.length ? `<ul class="plain pai-qs">${done.map((q) => qHtml(q)).join('')}</ul>`
      : mine.length ? '' : emptyArt('chat', 'Bürgerinnen und Bürger stellen Amtsträgern unter den Spielern Fragen – Ministerinnen, Regierungschef/in und Abgeordneten.', { size: 'sm' })}`;
}
/** Bürgerfragen-Formular nur neu aufbauen, wenn sich die offenen Fragen ändern (Eingaben bleiben erhalten) */
export function renderQuestions(el, pa, gv) {
  if (!el) return;
  const key = `${(pa?.ai?.mine ?? []).map((q) => q.id).join(',')}|${(pa?.ai?.questions ?? []).map((q) => `${q.id}:${q.ansKi ? 1 : 0}`).join(',')}|${gv?.me?.civic ?? 0}`;
  if (el._paiKey === key) return;
  el._paiKey = key;
  patch(el, questionsHtml(pa, gv));
}

// ================================================================ Morgenbriefing
export function polBriefHtml(b) {
  if (!b?.text) return '';
  return `<h3 class="h4">Politische Lage</h3><p class="small">${esc(b.text)}${kiTag(b.by)}${rateHtml(b)}</p>
    <p class="muted small">Was ansteht und wen es betreffen könnte – keine Prognose für Kurse. <button type="button" class="linkish" data-act="view" data-view="parlament">Zur Gesetzgebung</button></p>`;
}

// ================================================================ Aktionen
let hooks = { applyPa: null, applyGov: null };
async function onClick(e) {
  const a = e.target.closest('[data-act="ppSuggest"]');
  if (!a) return;
  e.preventDefault();
  const gv = S.government;
  const partyId = gv?.me?.party;
  const typed = $('#ppText')?.value ?? '';   // vor dem Warten lesen
  try {
    const r = await request('partyProgram', { op: 'suggest' });
    if (!r?.suggestion) return;
    sugg = { partyId, ...r.suggestion };
    const box = $('#ppText');
    if (box && box.value === typed) box.value = sugg.text;   // während des Wartens nichts getippt
    const hint = $('#ppHint');
    if (hint) hint.textContent = sugg.pending ? 'Das Sprachmodell formuliert noch – der Vorschlag oben ist die Vorlage aus den Positionen der Partei.' : 'Vorschlag eingesetzt – frei bearbeitbar.';
  } catch (err) { toast(err.message, 'err'); }
}
async function onSubmit(e) {
  const f = e.target;
  if (f.id === 'ppForm') {
    e.preventDefault();
    const text = $('#ppText')?.value.trim() ?? '';   // vor dem Dialog lesen
    if (text.length < PROGRAM_LEN[0] || text.length > PROGRAM_LEN[1]) { toast(`Programm: ${PROGRAM_LEN[0]} bis ${PROGRAM_LEN[1]} Zeichen`, 'err'); $('#ppText')?.focus(); return; }
    if (!(await ask({ title: 'Programm veröffentlichen?', html: `<p class="small">${esc(text)}</p><p class="muted small">Das Programm erscheint öffentlich bei deiner Partei.</p>`, ok: 'Veröffentlichen' }))) return;
    try { const r = await request('partyProgram', { op: 'save', text }); sugg = null; hooks.applyGov?.(r); toast('Programm veröffentlicht.', 'ok'); } catch (err) { toast(err.message, 'err'); }
  } else if (f.classList?.contains('pai-qform')) {
    e.preventDefault();
    const id = f.dataset.id;
    const ta = f.querySelector('textarea');
    const text = ta?.value.trim() ?? '';   // vor dem Dialog lesen
    if (text.length < ANSWER_LEN[0] || text.length > ANSWER_LEN[1]) { toast(`Antwort: ${ANSWER_LEN[0]} bis ${ANSWER_LEN[1]} Zeichen`, 'err'); ta?.focus(); return; }
    if (!(await ask({ title: 'Antwort veröffentlichen?', html: `<p class="small">${esc(text)}</p><p class="muted small">Frage und Antwort erscheinen als Meldung mit deinem Namen. Pro Frage gibt es nur eine Antwort.</p>`, ok: 'Veröffentlichen' }))) return;
    try {
      const r = await request('citizenAnswer', { id, text });
      hooks.applyPa?.(r);
      if (S.government?.me && Number.isFinite(r?.civic)) { S.government.me.civic = r.civic; changed('government'); }
      toast(r?.reward ? 'Antwort veröffentlicht – ein Punkt Bürgernähe.' : r?.good ? 'Antwort veröffentlicht. Die Punkte für diese Saison sind ausgeschöpft.' : 'Antwort veröffentlicht.', 'ok');
    } catch (err) { toast(err.message, 'err'); }
  }
}
/** politics.js übergibt, wie Antworten in den Zustand übernommen werden */
export function initPolAi(h) {
  hooks = { ...hooks, ...h };
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
  // Modellvorschlag fürs eigene Programm kommt nach (polai.js partyProgram)
  on('partyProgram', (m) => {
    if (!m?.suggestion?.text || m.partyId !== S.government?.me?.party) return;
    const box = $('#ppText');
    const untouched = box && (!box.value.trim() || box.value === sugg?.text);
    sugg = { partyId: m.partyId, ...m.suggestion };
    if (untouched) box.value = sugg.text;
    const hint = $('#ppHint');
    if (hint) hint.textContent = untouched ? 'Vorschlag vom Sprachmodell eingesetzt – frei bearbeitbar.' : 'Ein neuer Vorschlag ist da – deine Eingabe bleibt stehen. „Vorschlag holen“ setzt ihn ein.';
  });
}
