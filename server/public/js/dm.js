// Nachrichten zwischen Spielern im Posteingang (Ordner „Nachrichten“).
// Liste der Unterhaltungen, Verlauf mit Antwortfeld, neue Nachricht, Blockieren und Melden.
// Wer schreiben darf, stellt jeder selbst ein (Profil → Einstellungen): alle, Freunde & Clan (Voreinstellung), niemand.
import { emptyArt } from './art.js';
import { S, changed } from './state.js';
import { request, on } from './net.js';
import { toast, ask, browserNotify } from './ui.js';
import { esc, int, time } from './util.js';
import { avatar } from './avatar.js';
import { icon } from './icons.js';
import { ppAttrs, fieldError } from './playerpick.js';

export const DM_MAX = 1000;
export const POLICY_LABEL = { all: 'Alle Spieler', friends: 'Nur Freunde & Clan', none: 'Niemand' };

const thread = { with: null, msgs: [], canWrite: false, why: '', blocked: false, loading: false };
const drafts = new Map();          // Entwurf je Gesprächspartner (bleibt beim Wechseln erhalten)
let rerender = () => {};
let current = () => null;          // aktuell geöffnete Unterhaltung (Name) laut Posteingang

export const convs = () => S.dms?.convs ?? [];
export const convBy = (name) => convs().find((c) => c.with === name) ?? null;
export const dmUnread = () => S.dms?.unread ?? 0;
const shortTime = (ts) => { const d = new Date(ts), t = new Date(); return d.toDateString() === t.toDateString() ? time(ts) : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }); };

function setDms(dms) { if (dms) { S.dms = dms; changed('dms'); } }

// ---------------------------------------------------------------- Liste
export function convRowHtml(c, { sel = false } = {}) {
  const id = `c:${c.with}`;
  return `<li class="ib-row ib-conv${c.unread ? ' unread' : ''}${sel ? ' sel' : ''}" data-id="${esc(id)}">
    <span class="ib-chk"></span>
    <button type="button" class="ib-star${c.star ? ' on' : ''}" data-dm="star" data-with="${esc(c.with)}" aria-pressed="${c.star}" aria-label="${c.star ? 'Markierung entfernen' : 'Markieren'}">${icon('star', { size: 16 })}</button>
    <span class="ib-ic"><span class="dm-av${c.gone ? ' gone' : ''}" aria-hidden="true">${avatar(c.with, { size: 30, muted: !!c.gone })}</span></span>
    <button type="button" class="ib-main" data-dm="open" data-with="${esc(c.with)}">
      <span class="ib-t">${c.unread ? '<i class="ib-dot" aria-label="ungelesen"></i>' : ''}${esc(c.with)}${c.blocked ? ' <span class="chip">blockiert</span>' : ''}</span>
      <span class="ib-p">${c.lastMine ? 'Du: ' : ''}${esc(c.last)}</span></button>
    <span class="ib-time">${esc(shortTime(c.ts))}${c.unread ? `<span class="ib-n">${int(c.unread)}</span>` : ''}</span></li>`;
}

/** Liste für den Ordner „Nachrichten“ */
export function dmListHtml(selName) {
  const list = convs().filter((c) => !c.arch);
  const pol = S.dms?.policy ?? 'friends';
  return `<div class="ib-lhead"><b>Nachrichten</b><span class="muted small">${int(list.length)}</span>
      <button type="button" class="btn small ib-readf" data-dm="new">${icon('plus', { size: 14 })} Neue Nachricht</button></div>
    <p class="muted small ib-note">Dir schreiben dürfen: <b>${esc(POLICY_LABEL[pol])}</b> · <button type="button" class="linkish" data-act="user">ändern</button></p>
    ${list.length ? `<ul class="ib-list" role="list">${list.map((c) => convRowHtml(c, { sel: c.with === selName })).join('')}</ul>`
      : emptyArt('chat', 'Schreib Freunden oder Clan-Mitgliedern – über „Neue Nachricht“ oder im Profil eines Spielers.', { title: 'Noch keine Nachrichten', btn: '<button type="button" class="btn small" data-dm="new">Neue Nachricht</button>' })}`;
}

// ---------------------------------------------------------------- Lesespalte
function bubbles() {
  if (thread.loading && !thread.msgs.length) return '<p class="muted pad">Lade Unterhaltung …</p>';
  if (!thread.msgs.length) return '<p class="muted pad">Noch keine Nachrichten in dieser Unterhaltung.</p>';
  let lastDay = '';
  return thread.msgs.map((m) => {
    const day = new Date(m.ts).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
    const sep = day !== lastDay ? `<li class="dm-day">${esc(day)}</li>` : '';
    lastDay = day;
    return `${sep}<li class="dm-msg ${m.mine ? 'mine' : 'theirs'}" data-mid="${Math.trunc(Number(m.id)) || 0}"><div class="dm-bubble"><p>${esc(m.text)}</p>
      <span class="dm-meta">${esc(time(m.ts))}${m.mine ? '' : ` · <button type="button" class="linkish" data-dm="report" data-mid="${Math.trunc(Number(m.id)) || 0}">Melden</button>`}</span></div></li>`;
  }).join('');
}

function composerHtml(name) {
  if (!thread.canWrite) return `<p class="muted small dm-why">${icon('lock', { size: 14 })} ${esc(thread.why || 'Du kannst hier gerade nicht antworten.')}</p>`;
  return `<form class="dm-form" data-dm-form="reply" data-with="${esc(name)}">
    <label class="sr" for="dmText">Antwort an ${esc(name)}</label>
    <textarea id="dmText" rows="3" maxlength="${DM_MAX}" placeholder="Antwort an ${esc(name)} …">${esc(drafts.get(name) ?? '')}</textarea>
    <div class="dm-foot"><span class="muted small" data-dm-count>${int((drafts.get(name) ?? '').length)} / ${DM_MAX}</span><span class="muted small dm-hint">Enter = Zeilenumbruch · ${navigator.platform?.startsWith('Mac') ? '⌘' : 'Strg'}+Enter = senden</span>
      <button type="submit" class="btn small">Senden</button></div></form>`;
}

/** Lesespalte für eine Unterhaltung – Verlauf und Antwortfeld getrennt, damit Tippen nie überschrieben wird */
export function renderThreadPane(pane, name) {
  const c = convBy(name);
  if (pane._dmWith !== name || !pane.querySelector('.dm-thread')) {
    pane._dmWith = name;
    pane._html = null;
    pane.innerHTML = `<div class="ib-tools" role="toolbar" aria-label="Unterhaltung bearbeiten">
        <button type="button" class="btn ghost small ib-back" data-ib="back">${icon('back', { size: 16 })} Zurück</button>
        <span class="dm-tools"></span></div>
      <div class="dm-thread"><div class="dm-head"></div><ul class="dm-msgs" aria-live="polite"></ul><div class="dm-compose"></div></div>`;
  }
  const tb = (k, ic, label, cls = '') => `<button type="button" class="btn ghost small${cls}" data-dm="${k}" data-with="${esc(name)}" aria-label="${esc(label)}" title="${esc(label)}">${ic}<span class="ib-lbl"> ${esc(label)}</span></button>`;
  const tools = [
    tb(c?.star ? 'unstar' : 'star', icon('star', { size: 15, cls: c?.star ? 'on' : '' }), c?.star ? 'Markiert' : 'Markieren'),
    tb(c?.arch ? 'unarchive' : 'archive', icon('archive', { size: 15 }), c?.arch ? 'Zurücklegen' : 'Archivieren'),
    tb('delete', icon('trash', { size: 15 }), 'Löschen', ' danger'),
    tb(thread.blocked ? 'unblock' : 'block', icon('shield', { size: 15 }), thread.blocked ? 'Blockierung aufheben' : 'Blockieren'),
  ].join('');
  const tEl = pane.querySelector('.dm-tools');
  if (tEl._html !== tools) { tEl.innerHTML = tools; tEl._html = tools; }
  const head = `<div class="ib-rhead"><span class="ib-ic"><span class="dm-av big" aria-hidden="true">${avatar(name, { size: 40, muted: !!c?.gone })}</span></span><div><h2><button type="button" class="linkish" data-act="profile" data-name="${esc(name)}">${esc(name)}</button></h2>
    <p class="muted small">${c?.gone ? 'Konto gelöscht' : 'Unterhaltung'}${thread.blocked ? ' · blockiert' : ''}</p></div></div>`;
  const hEl = pane.querySelector('.dm-head');
  if (hEl._html !== head) { hEl.innerHTML = head; hEl._html = head; }
  const list = pane.querySelector('.dm-msgs');
  const html = bubbles();
  if (list._html !== html) {
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 40 || !list._html;
    list.innerHTML = html; list._html = html;
    if (atEnd) list.scrollTop = list.scrollHeight;
  }
  const comp = pane.querySelector('.dm-compose');
  const key = `${name}|${thread.canWrite}|${thread.why}`;
  if (comp._key !== key) { comp._key = key; comp.innerHTML = composerHtml(name); }
}

/** Neue Nachricht: Empfänger + Text */
export function renderComposePane(pane, to = '') {
  if (pane._dmWith === '\u0000new' && pane.querySelector('.dm-new')) return;
  pane._dmWith = '\u0000new';
  pane._html = null;
  pane.innerHTML = `<div class="ib-tools"><button type="button" class="btn ghost small ib-back" data-ib="back">${icon('back', { size: 16 })} Zurück</button></div>
    <form class="dm-form dm-new" data-dm-form="new">
      <h2>Neue Nachricht</h2>
      <div class="field"><label for="dmTo">An (Spielername)</label><input id="dmTo" ${ppAttrs('dm')} required minlength="3" maxlength="20" value="${esc(to)}" placeholder="Name suchen oder Vorschlag wählen"></div>
      <div class="field"><label for="dmText">Nachricht</label><textarea id="dmText" rows="6" maxlength="${DM_MAX}" required placeholder="Deine Nachricht …"></textarea></div>
      <div class="dm-foot"><span class="muted small" data-dm-count>0 / ${DM_MAX}</span><button type="submit" class="btn">Senden</button></div>
      <p class="muted small">Nachrichten sind privat zwischen euch beiden. Keine Links, höchstens ${int(DM_MAX)} Zeichen. Wer schreiben darf, stellt jeder selbst ein – voreingestellt sind Freunde und Clan.</p>
    </form>`;
  setTimeout(() => pane.querySelector(to ? '#dmText' : '#dmTo')?.focus(), 0);
}

// ---------------------------------------------------------------- Laden & Aktionen
export async function loadThread(name) {
  if (thread.with !== name) Object.assign(thread, { with: name, msgs: [], canWrite: false, why: '', blocked: false });
  thread.loading = true;
  rerender();
  try {
    const r = await request('dmThread', { with: name });
    Object.assign(thread, r.thread, { loading: false });
    const c = convBy(name);
    if (c && c.unread) { c.unread = 0; S.dms.unread = r.thread.unread; changed('dms'); }
  } catch (e) { thread.loading = false; toast(e.message, 'err'); }
  rerender();
}

export async function dmAct(names, op, { quiet = false } = {}) {
  const list = Array.isArray(names) ? names : [names];
  if (op === 'delete' && !(await ask({ title: list.length > 1 ? `${list.length} Unterhaltungen löschen?` : `Unterhaltung mit ${list[0]} löschen?`, text: 'Sie verschwindet nur bei dir – dein Gegenüber behält sie. Schreibt ihr euch wieder, erscheinen nur neue Nachrichten.', ok: 'Löschen', danger: true }))) return false;
  try {
    const r = await request('dmAct', { with: list, op }, { feedback: !quiet });
    setDms(r.dms);
    if (!quiet) toast({ archive: 'Unterhaltung archiviert.', unarchive: 'Unterhaltung zurück in den Nachrichten.', delete: 'Unterhaltung gelöscht.', star: 'Unterhaltung markiert.', unstar: 'Markierung entfernt.', unread: 'Als ungelesen markiert.', read: 'Als gelesen markiert.' }[op] ?? 'Erledigt.', 'ok');
    return true;
  } catch (e) { toast(e.message, 'err'); return false; }
}

export async function blockToggle(name, block) {
  if (block && !(await ask({ title: `${name} blockieren?`, text: `${name} kann dir dann keine Nachrichten mehr schicken, und die Unterhaltung wandert ins Archiv. Aufheben geht jederzeit – hier oder unter Profil → Einstellungen.`, ok: 'Blockieren', danger: true }))) return;
  try {
    const r = await request(block ? 'dmBlock' : 'dmUnblock', { with: name });
    setDms(r.dms);
    thread.blocked = block;
    toast(block ? `${name} ist blockiert.` : `Blockierung von ${name} aufgehoben.`, 'ok');
    if (thread.with === name) loadThread(name);
  } catch (e) { toast(e.message, 'err'); }
}

async function report(mid) {
  const m = thread.msgs.find((x) => x.id === mid);
  if (!m) return;
  const ok = await ask({ title: 'Nachricht melden?', text: `„${m.text.length > 160 ? `${m.text.slice(0, 160)} …` : m.text}“ – ein Admin prüft die Nachricht. Bei Beleidigung, Belästigung oder Spam wird sie entfernt und der Absender stummgeschaltet. Du kannst ${thread.with} zusätzlich blockieren.`, ok: 'Melden', danger: true });
  if (!ok) return;
  try { await request('dmReport', { id: mid, reason: '' }); toast('Danke – die Nachricht wurde gemeldet.', 'ok'); } catch (e) { toast(e.message, 'err'); }
}

async function sendForm(f) {
  const ta = f.querySelector('#dmText');
  const to = f.dataset.dmForm === 'new' ? f.querySelector('#dmTo').value.trim() : f.dataset.with;
  const text = ta.value.trim();
  const toEl = f.dataset.dmForm === 'new' ? f.querySelector('#dmTo') : null;
  if (!to) { if (!fieldError(toEl, 'Bitte einen Empfänger angeben')) toast('Bitte einen Empfänger angeben', 'err'); return; }
  if (!text) { toast('Die Nachricht ist leer', 'err'); return; }
  const btn = f.querySelector('[type="submit"]');
  btn.disabled = true;
  try {
    const r = await request('dmSend', { to, text });
    setDms(r.dms);
    drafts.delete(r.with);
    ta.value = '';
    if (thread.with === r.with) { if (!thread.msgs.some((m) => m.id === r.msg.id)) thread.msgs.push(r.msg); }
    openConv(r.with);
  } catch (e) {
    // Empfänger falsch oder nimmt nichts an: Meldung direkt am Feld „An“
    if (!(toEl && /Spieler|nimmt|blockiert|selbst|Rivalen/.test(e.message) && fieldError(toEl, e.message))) toast(e.message, 'err');
  }
  btn.disabled = false;
}

let openConv = () => {};

/**
 * @param {{rerender: Function, current: () => string|null, open: (name: string) => void}} hooks
 */
export function initDm(hooks) {
  rerender = hooks.rerender; current = hooks.current; openConv = hooks.open;
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-dm-form]');
    if (!f) return;
    e.preventDefault();
    sendForm(f);
  });
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'dmText') return;
    const f = e.target.closest('[data-dm-form]');
    if (f?.dataset.dmForm === 'reply') drafts.set(f.dataset.with, e.target.value);
    const c = f?.querySelector('[data-dm-count]');
    if (c) c.textContent = `${e.target.value.length} / ${DM_MAX}`;
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.id === 'dmText' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.target.closest('form')?.requestSubmit(); }
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dm]');
    if (!b) return;
    const k = b.dataset.dm, name = b.dataset.with;
    if (k === 'report') report(Number(b.dataset.mid));
    else if (k === 'block') blockToggle(name, true);
    else if (k === 'unblock') blockToggle(name, false);
    else if (['star', 'unstar', 'archive', 'unarchive', 'delete'].includes(k) && name) {
      const c = convBy(name);
      const op = k === 'star' && c?.star && b.classList.contains('ib-star') ? 'unstar' : k;
      dmAct([name], op, { quiet: b.classList.contains('ib-star') }).then((ok) => { if (ok && op === 'delete') hooks.closed?.(name); });
    }
  });
  on('dm', (m) => {
    const open = current() === m.with && document.visibilityState === 'visible';
    if (thread.with === m.with && !thread.msgs.some((x) => x.id === m.msg.id)) thread.msgs.push(m.msg);
    request('dmList', {}, { feedback: false }).then((r) => {
      setDms(r.dms);
      if (open && !m.msg.mine) request('dmThread', { with: m.with }, { feedback: false }).then((t) => { S.dms.unread = t.thread.unread; const c = convBy(m.with); if (c) c.unread = 0; changed('dms'); }, () => {});
    }, () => {});
    if (!m.msg.mine && !open) {
      toast(m.msg.text.length > 120 ? `${m.msg.text.slice(0, 120)} …` : m.msg.text, 'info', { title: `Nachricht von ${m.with}`, badge: 'dm' });
      browserNotify(`Nachricht von ${m.with}`, m.msg.text);
    }
    rerender();
  });
}

/** Für Profile: „Nachricht schreiben“ öffnet den Posteingang mit dieser Unterhaltung oder einer neuen Nachricht */
export const threadState = thread;
