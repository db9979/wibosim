// Börsencoach (Karte im Depot, Tagesnotiz, „Erklären“) und Hilfe-Chat (Fragen zum Spiel).
// Der Server antwortet immer sofort mit einer Vorlage; formuliert ein Sprachmodell nach, kommt die neue Fassung als
// Nachricht „coachAnswer“ und ersetzt die Antwort an Ort und Stelle. Texte vom Modell tragen ein kleines „KI“-Kürzel.
import { art } from './art.js';
import { S, sub, changed, loggedIn } from './state.js';
import { request, on } from './net.js';
import { openModal, toast } from './ui.js';
import { esc, int } from './util.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { openBook, openHelp, openTerm } from './help.js';
import { rateHtml } from './textrate.js';

const STALE_MS = 90_000;
const LEVEL = { warn: ['warn', 'Achtung'], hint: ['bulb', 'Hinweis'], good: ['check', 'Gut'] };
const SUGGEST = {
  coach: ['Warum hat mein Stopp ausgelöst?', 'Ist mein Depot gut verteilt?', 'Wie hoch sind meine Gebühren?', 'Wie riskant sind meine Hebelprodukte?'],
  help: ['Wie funktioniert ein Stop-Loss?', 'Was kostet eine Order?', 'Wie läuft ein Battle ab?', 'Was ist eine Hauptversammlung?'],
};
const MODE = {
  coach: { title: 'Börsencoach', sub: 'Fragen zu deinem Depot und deinen Aufträgen', art: 'robot', ph: 'Frag den Coach …', act: 'coachAsk' },
  help: { title: 'Hilfe-Chat', sub: 'Fragen zu Regeln und Begriffen – Antworten aus Handbuch und Glossar', art: 'book', ph: 'Deine Frage zum Spiel …', act: 'coachHelp' },
};

let loading = false;
let loadedAt = 0;
const log = { coach: [], help: [] };      // Gesprächsverlauf je Modus (nur für diese Sitzung)
let chat = null;                           // offenes Chat-Fenster {el, close, mode}
let quota = null;
// Bilder einmal erzeugen: die Depot-Karte wird oft neu gezeichnet, gleiche Ausgabe spart DOM-Arbeit
let coachArt = '';
const robot = () => (coachArt ||= art('robot', { cls: 'coach-art' }));

const kiBadge = (by) => (by === 'ki' ? '<span class="ki-badge coach-ki" title="Formuliert vom Sprachmodell auf Grundlage der Spieldaten">KI</span>' : '');
const paras = (t) => String(t ?? '').split(/\n{2,}/).map((x) => `<p>${esc(x)}</p>`).join('');

/** Coach-Daten laden (höchstens alle 90 s automatisch) */
/** Kopfzeile der Tagesnotiz: Datum mit Wochentag, Handelstag und – bei älterer Notiz – wann sie geschrieben wurde */
export function noteWhen(note, c) {
  const day = note?.day ?? c?.day;
  const d0 = dayLbl(day, { wd: true });
  const lbl = d0.startsWith('Tag ') ? `Handelstag ${int(day)}` : `${d0} · Handelstag ${int(day)}`;   // ohne Kalenderdatum (Turbo) nur der Handelstag
  if (!note?.at || note.day === S.market?.day) return lbl;
  const d = new Date(note.at);
  const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${lbl} · <span title="Die Notiz entsteht zum Handelsschluss; spätere Orders sind darin noch nicht enthalten – die Hinweise darunter sind aktuell.">Stand ${esc(t)} Uhr</span>`;
}

export function loadCoach(force = false) {
  if (!loggedIn() || loading || (!force && S.coach && Date.now() - loadedAt < STALE_MS)) return;
  loading = true;
  request('coach', {}, { feedback: false }).then((r) => { S.coach = r.coach; quota = r.coach?.quota ?? quota; loadedAt = Date.now(); changed('coach'); })
    .catch(() => { loadedAt = Date.now(); })
    .finally(() => { loading = false; });
}

// ---------------------------------------------------------------- Karte im Depot
/** Karte „Börsencoach“ für das Hauptdepot (leer, solange abgeschaltet) */
/** skip: ID eines Hinweises, den die Seite schon anderswo zeigt (Depot: „Coach-Hinweis“ im Kopf) – steht dann nicht doppelt da */
export function coachCardHtml({ skip = null } = {}) {
  if (!loggedIn()) return '';
  if (!S.coach || Date.now() - loadedAt > STALE_MS) queueMicrotask(() => loadCoach());
  const c = S.coach;
  if (c && !c.enabled) return c.helpEnabled ? `<p class="coach-off muted small"><button type="button" class="linkish" data-act="helpChat">${icon('chat')} Frage zum Spiel? Hilfe-Chat öffnen</button></p>` : '';
  if (!c) return `<div class="card coach-card"><h2 class="card-h">Börsencoach</h2><div class="body"><p class="muted">Coach schaut sich dein Depot an …</p></div></div>`;
  const tips = (c.tips ?? []).filter((t) => !skip || t.id !== skip).slice(0, 4);
  const note = c.note;
  const tipLi = (t) => {
    const [ic, lbl] = LEVEL[t.level] ?? LEVEL.hint;
    return `<li class="coach-tip lv-${esc(t.level)}"><span class="coach-lv" title="${lbl}">${icon(ic, { size: 16, label: lbl })}</span>
        <div class="coach-tip-b"><b>${esc(t.title)}</b><span>${esc(t.text)}</span></div>
        <button type="button" class="btn ghost small" data-act="coachTip" data-tip="${esc(t.id)}" data-k="ct-${esc(t.id)}" aria-label="Erklären: ${esc(t.title)}">Erklären</button></li>`;
  };
  // Zwei Hinweise sofort, der Rest und der Marktbericht aufklappbar (die Karte steht im Depot unter den Positionen)
  const more = tips.slice(2);
  return `<div class="card coach-card"><h2 class="card-h">Börsencoach</h2><div class="body">
    <div class="coach-note${note?.pending ? ' is-pending' : ''}">
      ${robot()}
      <div class="coach-note-b"><small class="coach-kicker">Tagesnotiz · ${noteWhen(note, c)} ${kiBadge(note?.by)}</small>
        <p>${esc(note?.text ?? '')}${note?.pending ? '' : rateHtml(note)}</p>${note?.markt ? `<details class="tm-fold coach-markt-f" data-k="coach-markt"><summary>Marktbericht zum Tag</summary><p class="coach-markt small">${esc(note.markt)}${rateHtml(note, 'markt')}</p></details>` : ''}</div>
    </div>
    ${tips.length ? `<ul class="coach-tips" aria-label="Hinweise des Coaches">${tips.slice(0, 2).map(tipLi).join('')}</ul>` : ''}
    ${more.length ? `<details class="tm-fold" data-k="coach-more"><summary>Weitere Hinweise <small class="muted">${more.length}</small></summary><ul class="coach-tips" aria-label="Weitere Hinweise des Coaches">${more.map(tipLi).join('')}</ul></details>` : ''}
    <div class="coach-acts">
      <button type="button" class="btn small" data-act="coachChat">${icon('chat')} Frag den Coach</button>
      ${c.helpEnabled ? `<button type="button" class="btn ghost small" data-act="helpChat">${icon('help')} Hilfe-Chat</button>` : ''}
      <small class="muted coach-disc">Nur für das Spiel – keine Anlageberatung.</small>
    </div>
  </div></div>`;
}

// ---------------------------------------------------------------- Chat-Fenster
function sourcesHtml(items, compact = false) {
  if (!items?.length) return '';
  const attrOf = (r = {}) => (r.term ? `data-cterm="${esc(r.term)}"` : r.help ? `data-chelp="${esc(r.help)}"` : r.book ? `data-cbook="${esc(r.book)}"` : '');
  // Modelltext steht schon da: Quellen nur als kleine Verweise
  if (compact) return `<p class="coach-src-c"><small class="muted">Quellen:</small> ${items.map((x) => `<button type="button" class="chip" ${attrOf(x.ref)}>${esc(x.title)}</button>`).join(' ')}</p>`;
  return `<ul class="coach-src" aria-label="Stellen aus der Hilfe">${items.map((x) => {
    const r = x.ref ?? {};
    const attr = r.term ? `data-cterm="${esc(r.term)}"` : r.help ? `data-chelp="${esc(r.help)}"` : r.book ? `data-cbook="${esc(r.book)}"` : '';
    const ic = r.term ? 'abc' : r.help ? 'help' : 'book';
    return `<li><button type="button" class="coach-src-b" ${attr}>${icon(ic, { size: 16 })}<span><b>${esc(x.title)}</b><small class="muted">${esc(x.kind)}</small><span class="coach-src-t">${esc(x.text)}</span></span></button></li>`;
  }).join('')}</ul>`;
}

function answerHtml(a) {
  const pend = a.pending ? `<p class="coach-typing" role="status"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span> ${a.kind === 'help' ? 'Hilfe' : 'Coach'} formuliert die Antwort …</p>` : '';
  const lim = a.limited ? `<p class="muted small">Dein Kontingent an KI-Antworten für diese Stunde ist aufgebraucht – hier die Antwort aus ${a.kind === 'help' ? 'der Hilfe' : 'der Depot-Analyse'}.</p>` : '';
  return `<div class="coach-msg bot${a.pending ? ' is-pending' : ''}" data-aid="${esc(a.id)}">
    <div class="coach-msg-h">${a.kind === 'help' ? icon('book', { size: 14 }) : icon('chip', { size: 14 })} ${a.kind === 'help' ? 'Hilfe' : 'Coach'} ${kiBadge(a.by)}</div>
    <div class="coach-msg-t">${paras(a.text)}</div>${a.pending ? '' : rateLine(a)}${a.kind === 'help' ? sourcesHtml(a.items, a.by === 'ki') : ''}${pend}${lim}</div>`;
}
/** Daumen unter einer Antwort (nur Offline-Texte mit Kennung) */
const rateLine = (a) => { const r = rateHtml(a); return r ? `<p class="coach-rate small">${r}</p>` : ''; };
const questionHtml = (q) => `<div class="coach-msg me"><div class="coach-msg-t"><p>${esc(q)}</p></div></div>`;

function logHtml(mode) {
  const list = log[mode];
  if (!list.length) {
    const m = MODE[mode];
    return `<div class="coach-empty">${art(m.art, { cls: 'coach-empty-art' })}<p class="muted">${mode === 'coach' ? 'Ich kenne dein Depot, deine Aufträge und ausgelösten Stopps. Frag mich etwas – oder tippe auf einen Vorschlag.' : 'Ich suche die passenden Stellen in Handbuch, Glossar und Bereichshilfen.'}</p></div>`;
  }
  return list.map((x) => `${questionHtml(x.q)}${answerHtml(x)}`).join('');
}

function quotaText() {
  if (!quota || !quota.perHour || quota.llm === false) return '';
  return quota.left > 0 ? `Noch ${int(quota.left)} von ${int(quota.perHour)} KI-Antworten in dieser Stunde` : 'KI-Kontingent dieser Stunde aufgebraucht – Antworten kommen aus der Vorlage';
}

function paintChat() {
  if (!chat) return;
  const { el, mode } = chat;
  const m = MODE[mode];
  el.querySelector('.coach-head').innerHTML = `${art(m.art, { cls: 'coach-head-art' })}<div><h2 id="coachTitle">${esc(m.title)}</h2><p class="muted small">${esc(m.sub)}</p></div>`;
  for (const b of el.querySelectorAll('[data-cmode]')) b.setAttribute('aria-pressed', String(b.dataset.cmode === mode));
  const lg = el.querySelector('.coach-log');
  lg.innerHTML = logHtml(mode);
  const last = log[mode].at(-1);
  el.querySelector('.coach-sugg').innerHTML = log[mode].length ? '' : SUGGEST[mode].map((s) => `<button type="button" class="chip" data-csugg="${esc(s)}">${esc(s)}</button>`).join('');
  const inp = el.querySelector('#coachQ');
  inp.placeholder = m.ph;
  el.querySelector('.coach-quota').textContent = quotaText();
  if (last) showAnswer(last.id);
}

function scrollEnd() { const lg = chat?.el.querySelector('.coach-log'); if (lg) lg.scrollTop = lg.scrollHeight; }
/** Frage und Anfang der Antwort sichtbar machen (lange Antworten nicht erst am Ende zeigen) */
function showAnswer(id) {
  const node = chat?.el.querySelector(`[data-aid="${CSS.escape(id)}"]`);
  const lg = chat?.el.querySelector('.coach-log');
  if (!node || !lg) return;
  const q = node.previousElementSibling?.classList.contains('me') ? node.previousElementSibling : node;
  lg.scrollTop = Math.max(0, q.offsetTop - 8);
}

/** Eine Antwort im offenen Fenster ersetzen (Modelltext kam nach) */
function replaceAnswer(a) {
  for (const mode of ['coach', 'help']) {
    const i = log[mode].findIndex((x) => x.id === a.id);
    if (i >= 0) log[mode][i] = { ...log[mode][i], ...a };
  }
  const node = chat?.el.querySelector(`[data-aid="${CSS.escape(a.id)}"]`);
  if (node) { node.outerHTML = answerHtml(a); showAnswer(a.id); }
}

async function send(q, tip) {
  if (!chat) return;
  const mode = chat.mode;
  const text = String(q ?? '').trim();
  if (!tip && text.length < 3) { toast('Bitte stelle eine Frage.', 'info'); return; }
  const lg = chat.el.querySelector('.coach-log');
  if (!log[mode].length) lg.innerHTML = '';
  chat.el.querySelector('.coach-sugg').innerHTML = '';
  const tmp = `t${Date.now()}`;
  lg.insertAdjacentHTML('beforeend', `${questionHtml(text || '…')}<div class="coach-msg bot is-pending" data-aid="${tmp}"><p class="coach-typing" role="status"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span> Einen Moment …</p></div>`);
  scrollEnd();
  const btn = chat.el.querySelector('.coach-send');
  btn.disabled = true;
  try {
    const r = await request(MODE[mode].act, tip ? { tip } : { q: text }, { feedback: false });
    const a = r.answer;
    quota = r.quota ?? quota;
    log[mode].push(a);
    if (log[mode].length > 30) log[mode].shift();
    const node = chat?.el.querySelector(`[data-aid="${tmp}"]`);
    if (node) {
      node.previousElementSibling?.querySelector('p')?.replaceChildren(document.createTextNode(a.q));
      node.outerHTML = answerHtml(a);
    }
    if (chat) chat.el.querySelector('.coach-quota').textContent = quotaText();
    if (a.pending) setTimeout(() => recheck(a.id), 35_000);   // falls die Nachricht unterwegs verloren ging
  } catch (e) {
    chat?.el.querySelector(`[data-aid="${tmp}"]`)?.replaceWith(Object.assign(document.createElement('p'), { className: 'err-line', textContent: e.message }));
  } finally {
    if (chat) { btn.disabled = false; if (log[mode].at(-1)) showAnswer(log[mode].at(-1).id); }
  }
}

async function recheck(id) {
  const open = [...log.coach, ...log.help].find((x) => x.id === id && x.pending);
  if (!open) return;
  try {
    const r = await request('coachResult', { id }, { feedback: false });
    if (r.answer) replaceAnswer(r.answer.pending ? { ...r.answer, pending: false } : r.answer);
  } catch { replaceAnswer({ ...open, pending: false }); }
}

/** Chat öffnen: mode 'coach' | 'help'; optional sofort eine Frage oder „Erklären“ zu einem Hinweis */
export function openCoachChat(mode = 'coach', { q, tip } = {}) {
  if (!loggedIn()) { toast('Bitte melde dich an, um Fragen zu stellen.', 'info'); return; }
  if (S.coach && !S.coach.enabled && mode === 'coach') mode = 'help';
  if (chat) { chat.mode = mode; paintChat(); }
  else {
    const { el, close } = openModal(`
      <div class="coach-head"></div>
      <div class="seg w-auto coach-modes" role="group" aria-label="Wen fragen?">
        ${S.coach?.enabled === false ? '' : '<button type="button" data-cmode="coach">Börsencoach</button>'}
        ${S.coach?.helpEnabled === false ? '' : '<button type="button" data-cmode="help">Hilfe zum Spiel</button>'}
      </div>
      <div class="coach-log" aria-live="polite"></div>
      <div class="coach-sugg chips" aria-label="Vorschläge"></div>
      <form class="coach-form" autocomplete="off">
        <label class="sr" for="coachQ">Deine Frage</label>
        <input id="coachQ" type="text" maxlength="300" enterkeyhint="send" autofocus>
        <button type="submit" class="btn coach-send" aria-label="Frage senden">${icon('go')}</button>
      </form>
      <p class="coach-foot"><small class="coach-quota muted"></small><small class="muted">Nur für das Spiel – keine Anlageberatung.</small></p>`,
    { label: 'Börsencoach und Hilfe-Chat', cls: 'coach-modal', onClose: () => { chat = null; } });
    chat = { el, close, mode };
    el.addEventListener('submit', (e) => { e.preventDefault(); const i = el.querySelector('#coachQ'); const v = i.value; i.value = ''; send(v); });
    el.addEventListener('click', (e) => {
      const m = e.target.closest('[data-cmode]');
      if (m) { chat.mode = m.dataset.cmode; paintChat(); return; }
      const s = e.target.closest('[data-csugg]');
      if (s) { send(s.dataset.csugg); return; }
      const t = e.target.closest('[data-cterm]');
      if (t) { openTerm(t.dataset.cterm); return; }
      const h = e.target.closest('[data-chelp]');
      if (h) { openHelp(h.dataset.chelp); return; }
      const b = e.target.closest('[data-cbook]');
      if (b) { const id = b.dataset.cbook; close(); openBook(id); }
    });
    paintChat();
  }
  if (tip || q) send(q ?? '', tip);
}

export function initCoach() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'coachChat') openCoachChat('coach');
    else if (act === 'helpChat') openCoachChat('help');
    else if (act === 'coachTip') {
      const t = S.coach?.tips?.find((x) => x.id === a.dataset.tip);
      openCoachChat('coach', { tip: a.dataset.tip, q: t?.title });
    }
  });
  on('coachAnswer', (m) => { if (m.answer) replaceAnswer(m.answer); });
  on('coachNote', (m) => { if (S.coach && m.note) { S.coach = { ...S.coach, note: m.note }; changed('coach'); } });
  // neues Depot nach Orders: Hinweise etwas später neu laden
  sub('portfolio', () => { if (S.view === 'depot' && S.coach && Date.now() - loadedAt > STALE_MS) loadCoach(); });
  sub('profile', () => { if (!loggedIn()) { S.coach = null; log.coach = []; log.help = []; quota = null; } });
}
