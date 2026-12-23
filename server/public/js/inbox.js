// Posteingang als eigene Seite – aufgebaut wie ein Mailprogramm:
// links Ordner, in der Mitte die Liste (nach Tagen gruppiert, Gleichartiges gebündelt), rechts die Lesespalte.
// Markieren (Stern), Archivieren, Löschen, Suche, Mehrfachauswahl und Tastaturkürzel.
import { art, emptyArt } from './art.js';
import { S, sub, changed, loggedIn } from './state.js';
import { request } from './net.js';
import { toast, ask } from './ui.js';
import { esc, $, int, when, time, patch, store, plural } from './util.js';
import { icon } from './icons.js';
import { itemBadge } from './badges.js';
import { rateHtml } from './textrate.js';   // Daumen am Wochenbrief (nur Offline-Text)
import { openAlerts } from './alerts.js';
import { illHtml, articleMotifPlan } from './art/ill.js';   // Szenenbild über Meldungen mit Nachrichtencharakter (Motivfoto, sonst gezeichnet)
import { inboxArticle } from './art/motifspec.js';
import { initDm, dmListHtml, convRowHtml, convs, convBy, dmUnread, renderThreadPane, renderComposePane, loadThread, dmAct, threadState } from './dm.js';

// ---------------------------------------------------------------- Ordner
const FOLDERS = [
  { k: 'all', label: 'Alle', ic: 'inbox' },
  { k: 'unread', label: 'Ungelesen', ic: 'mail' },
  { k: 'msgs', label: 'Nachrichten', ic: 'chat' },
  { k: 'star', label: 'Markiert', ic: 'star' },
  { k: 'markt', label: 'Markt & Kursalarme', ic: 'bell', kinds: ['alert', 'analysis', 'interview', 'paper'] },
  { k: 'orders', label: 'Orders & Depot', ic: 'exchange', kinds: ['order', 'margin', 'deriv', 'regulator', 'coach', 'weekletter'] },
  { k: 'firmen', label: 'Unternehmen', ic: 'handshake', kinds: ['corporate', 'agm', 'ipo', 'firm'] },
  { k: 'politik', label: 'Politik', ic: 'parliament', kinds: ['politics'] },
  { k: 'social', label: 'Battles & Soziales', ic: 'swords', kinds: ['battle', 'tournament', 'social', 'clan'] },
  { k: 'progress', label: 'Fortschritt', ic: 'trophy', kinds: ['quest', 'level', 'achievement', 'weekly', 'season'] },
  { k: 'system', label: 'System', ic: 'wrench' },
  { k: 'archive', label: 'Archiv', ic: 'archive' },
];
const KIND_FOLDER = Object.fromEntries(FOLDERS.flatMap((f) => (f.kinds ?? []).map((k) => [k, f.k])));
const folderOf = (i) => KIND_FOLDER[i.kind] ?? 'system';

// ---------------------------------------------------------------- Zustand der Seite
let folder = FOLDERS.some((f) => f.k === store.get('inboxFolder')) ? store.get('inboxFolder') : 'all';
let query = '';
let selId = null;              // geöffnete Meldung; „c:Name“ = Unterhaltung, „new“ = neue Nachricht
let composeTo = '';
const picked = new Set();      // Mehrfachauswahl
const openGroups = new Set();  // aufgeklappte Bündel
let detail = false;            // schmale Bildschirme: Lesespalte statt Liste
const PAGE = 30;               // Liste gekürzt: so viele Zeilen, dann „Weitere anzeigen“
let limit = PAGE;
let pickMode = false;          // Handy: Kästchen erst nach langem Druck auf eine Meldung oder „Auswählen“
const LONG_MS = 450;           // so lange gilt ein Druck als „lang“

const items = () => S.inbox?.items ?? [];
const byId = (id) => items().find((i) => i.id === id);

function inFolder(i, k) {
  if (k === 'archive') return !!i.arch;
  if (k === 'star') return !!i.star;
  if (i.arch) return false;
  if (k === 'all') return true;
  if (k === 'unread') return !i.read;
  return folderOf(i) === k;
}
const count = (k) => (k === 'msgs' ? dmUnread() : items().filter((i) => inFolder(i, k) && (k === 'star' || k === 'archive' ? true : !i.read)).length);
const selConv = () => (selId?.startsWith('c:') ? selId.slice(2) : null);
/** Unterhaltungen, die im aktuellen Ordner bzw. in der Suche zusätzlich erscheinen */
function extraConvs() {
  const q = query.trim().toLowerCase();
  if (q) return convs().filter((c) => `${c.with} ${c.last}`.toLowerCase().includes(q));
  if (folder === 'star') return convs().filter((c) => c.star);
  if (folder === 'archive') return convs().filter((c) => c.arch);
  return [];
}

function visible() {
  const q = query.trim().toLowerCase();
  if (q) return items().filter((i) => `${i.title} ${i.text ?? ''} ${(i.facts ?? []).map((f) => `${f.k} ${f.v}`).join(' ')}`.toLowerCase().includes(q)); // Suche in allen Ordnern
  return items().filter((i) => inFolder(i, folder));
}

// ---------------------------------------------------------------- Tage & Bündel
const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
function bucket(ts) {
  const today = dayStart(Date.now()), d = dayStart(ts);
  if (d >= today) return 'Heute';
  if (d >= today - 86_400_000) return 'Gestern';
  if (d >= today - 6 * 86_400_000) return 'Diese Woche';
  return 'Älter';
}
const shortTime = (ts) => (dayStart(ts) >= dayStart(Date.now()) ? time(ts) : new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }));

/** Gleichartiges am selben Tag zusammenfassen: erledigte Aufgaben, Kursalarme je Wert */
function groupKey(i) {
  if (i.kind === 'quest') return `quest|${dayStart(i.ts)}`;
  if (i.kind === 'alert' && i.action?.symbol) return `alert|${i.action.symbol}|${dayStart(i.ts)}`;
  return null;
}
/** XP einer Aufgaben-Meldung: neu im Titel („Aufgabe geschafft: +30 XP“), ältere im Text („(+30 XP gutgeschrieben)“) */
const questXp = (m) => Number((/\+(\d+) XP/.exec(m.title ?? '') ?? /\+(\d+) XP/.exec(m.text ?? ''))?.[1]) || 0;
function groupTitle(g) {
  const n = g.members.length, f = g.members[0];
  if (f.kind === 'quest') {
    const xp = g.members.reduce((a, m) => a + questXp(m), 0);
    return xp ? `Stark: +${int(xp)} XP für ${n} Aufgaben` : `Stark: ${n} Aufgaben geschafft`;
  }
  return `${n} Kursalarme ${f.action.symbol}`;
}
/** Vorschauzeile eines Bündels: bei Aufgaben zuerst der Weg zur nächsten Stufe (aus der neuesten Meldung), dann die Aufgaben */
function groupPreview(g) {
  const f = g.members[0];
  if (f.kind !== 'quest') return g.members.map((m) => m.text ?? m.title).join(' · ');
  const next = /Noch [\d.]+ XP bis Stufe \d+\./.exec(f.text ?? '')?.[0];
  const names = g.members.map((m) => /„([^“]+)“/.exec(m.text ?? '')?.[1] ?? String(m.text ?? m.title).replace(/\s*\(\+\d+ XP[^)]*\)\s*$/, ''));
  return [next, ...names].filter(Boolean).join(' · ');
}

/** Zeilen der Liste: { day } Überschriften, { item } Einzelne, { group } Bündel (+ aufgeklappt ihre Mitglieder) */
function rows() {
  const list = visible();
  const bundle = !query.trim() && folder !== 'star';
  const groups = new Map();
  if (bundle) for (const i of list) { const k = groupKey(i); if (k) (groups.get(k) ?? groups.set(k, []).get(k)).push(i); }
  const out = [], done = new Set();
  let lastDay = null;
  for (const i of list) {
    if (done.has(i.id)) continue;
    const d = bucket(i.ts);
    if (d !== lastDay) { out.push({ day: d }); lastDay = d; }
    const k = bundle ? groupKey(i) : null;
    const members = k ? groups.get(k) : null;
    if (members && members.length > 1) {
      for (const m of members) done.add(m.id);
      const g = { id: `g:${k}`, members };
      out.push({ group: g });
      if (openGroups.has(g.id)) for (const m of members) out.push({ item: m, sub: true });
    } else out.push({ item: i });
  }
  return out;
}

// ---------------------------------------------------------------- HTML
/** farbiges Abzeichen je Art (js/badges.js); mit Wertpapier: Firmenlogo mit kleinem Abzeichen */
function itemIcon(i, size = 28) { return itemBadge(i, size); }

const groupById = new Map();
function rowHtml(r) {
  if (r.day) return `<li class="ib-day" role="presentation">${esc(r.day)}</li>`;
  if (r.group) {
    const g = r.group, f = g.members[0], unread = g.members.some((m) => !m.read), open = openGroups.has(g.id);
    groupById.set(g.id, g);
    // Bündel wie eine Meldung: Haken wählt alle Meldungen darin, Stern markiert alle (an, wenn alle markiert sind)
    const nPick = g.members.filter((m) => picked.has(m.id)).length, allPick = nPick === g.members.length, starAll = g.members.every((m) => m.star);
    return `<li class="ib-row ib-group${unread ? ' unread' : ''}${allPick ? ' picked' : ''}" data-gid="${esc(g.id)}">
      <label class="ib-chk"><input type="checkbox" data-ib="pickGroup" data-gid="${esc(g.id)}" ${allPick ? 'checked' : ''} ${nPick && !allPick ? 'data-mixed="1"' : ''} aria-label="Alle ${int(g.members.length)} Meldungen auswählen: ${esc(groupTitle(g))}"></label>
      <button type="button" class="ib-star${starAll ? ' on' : ''}" data-ib="starGroup" data-gid="${esc(g.id)}" aria-pressed="${starAll}" aria-label="${starAll ? 'Markierung aller entfernen' : 'Alle markieren'}">${icon('star', { size: 16 })}</button>
      <span class="ib-ic">${itemIcon(f)}</span>
      <button type="button" class="ib-main" data-ib="group" data-gid="${esc(g.id)}" aria-expanded="${open}">
        <span class="ib-t">${unread ? '<i class="ib-dot" aria-label="ungelesen"></i>' : ''}${esc(groupTitle(g))}</span>
        <span class="ib-p">${esc(open ? 'Zum Zuklappen antippen' : groupPreview(g))}</span></button>
      <span class="ib-time">${esc(shortTime(f.ts))}<span class="ib-n">${int(g.members.length)}</span></span></li>`;
  }
  const i = r.item;
  return `<li class="ib-row${i.read ? '' : ' unread'}${i.id === selId ? ' sel' : ''}${r.sub ? ' sub' : ''}${picked.has(i.id) ? ' picked' : ''}" data-id="${esc(i.id)}">
    <label class="ib-chk"><input type="checkbox" data-ib="pick" data-id="${esc(i.id)}" ${picked.has(i.id) ? 'checked' : ''} aria-label="Auswählen: ${esc(i.title)}"></label>
    <button type="button" class="ib-star${i.star ? ' on' : ''}" data-ib="star" data-id="${esc(i.id)}" aria-pressed="${!!i.star}" aria-label="${i.star ? 'Markierung entfernen' : 'Markieren'}">${icon('star', { size: 16 })}</button>
    <span class="ib-ic">${itemIcon(i)}</span>
    <button type="button" class="ib-main" data-ib="open" data-id="${esc(i.id)}">
      <span class="ib-t">${i.read ? '' : '<i class="ib-dot" aria-label="ungelesen"></i>'}${esc(i.title)}</span>
      <span class="ib-p">${esc(i.text ?? '')}</span></button>
    <span class="ib-time">${esc(shortTime(i.ts))}</span></li>`;
}

/** Zeilen bis zur Grenze `limit` (Tagesüberschriften zählen nicht); liefert auch, wie viele Zeilen fehlen */
function cut(all) {
  const out = [];
  let n = 0;
  for (const r of all) {
    if (r.day) { out.push(r); continue; }
    if (n >= limit) break;
    out.push(r); n++;
  }
  if (out.at(-1)?.day) out.pop();
  return { rs: out, rest: all.filter((r) => !r.day).length - n };
}

function listHtml() {
  const all = rows();
  const { rs, rest } = cut(all);
  const q = query.trim();
  const fl = FOLDERS.find((f) => f.k === folder);
  const ids = all.filter((r) => r.item).map((r) => r.item.id);
  const allPicked = ids.length && ids.every((id) => picked.has(id));
  const nConv = extraConvs().length;
  const found = visible(), nAll = found.length + nConv, nNew = q ? 0 : found.filter((i) => !i.read).length;   // zählt jede Meldung, auch die in Bündeln
  const inArch = folder === 'archive' && !q;
  const bulk = picked.size ? `<div class="ib-bulk" role="toolbar" aria-label="Auswahl bearbeiten"><b>${int(picked.size)} ausgewählt</b>
      <button type="button" class="btn ghost small" data-ib="bulk" data-op="read">Gelesen</button>
      <button type="button" class="btn ghost small" data-ib="bulk" data-op="unread">Ungelesen</button>
      <button type="button" class="btn ghost small" data-ib="bulk" data-op="star">${icon('star', { size: 14 })} Markieren</button>
      <button type="button" class="btn ghost small" data-ib="bulk" data-op="${inArch ? 'unarchive' : 'archive'}">${icon('archive', { size: 14 })} ${inArch ? 'Zurücklegen' : 'Archivieren'}</button>
      <button type="button" class="btn ghost small danger" data-ib="bulk" data-op="delete">${icon('trash', { size: 14 })} Löschen</button>
      <button type="button" class="btn ghost small" data-ib="unpick">Auswahl aufheben</button></div>` : '';
  const head = `<div class="ib-lhead"><label class="ib-chk"><input type="checkbox" data-ib="pickAll" ${allPicked ? 'checked' : ''} ${ids.length ? '' : 'disabled'} aria-label="Alle sichtbaren auswählen"></label>
    <b>${esc(q ? `Suche: „${q}“` : fl.label)}</b><span class="muted small ib-total">${int(nAll)} ${plural(nAll, 'Meldung', 'Meldungen')}${nNew ? ` · ${int(nNew)} ungelesen` : ''}</span>
    <button type="button" class="btn ghost small ib-pickb" data-ib="pickMode" aria-pressed="${pickMode}">${pickMode ? 'Fertig' : 'Auswählen'}</button>
    ${!q && count(folder) && folder !== 'archive' && folder !== 'star' ? '<button type="button" class="btn ghost small ib-readf" data-ib="readFolder">Alle gelesen</button>' : ''}</div>`;
  const empty = q ? emptyArt('inbox', 'Keine Meldung passt zu deiner Suche.', { size: 'sm' })
    : folder === 'archive' ? emptyArt('inbox', 'Archivierte Meldungen landen hier.', { title: 'Das Archiv ist leer' })
    : folder === 'star' ? emptyArt('star', 'Der Stern hält Wichtiges fest – markierte Meldungen werden nie automatisch gelöscht.', { title: 'Nichts markiert' })
    : folder === 'unread' ? emptyArt('sparkles', 'Du bist auf dem neuesten Stand.', { title: 'Alles gelesen' })
    : emptyArt('inbox', 'In diesem Ordner liegt gerade nichts.', { title: 'Keine Meldungen' });
  const cv = extraConvs();
  const convPart = cv.length ? `<ul class="ib-list" role="list"><li class="ib-day" role="presentation">Nachrichten</li>${cv.map((c) => convRowHtml(c, { sel: c.with === selConv() })).join('')}</ul>` : '';
  return `${head}${bulk}${q ? '<p class="muted small ib-note">Suche in allen Ordnern, auch im Archiv und in Nachrichten.</p>' : ''}${convPart}
    ${rs.length ? `<ul class="ib-list" role="list">${rs.map(rowHtml).join('')}</ul>${rest > 0 ? `<button type="button" class="td-more ib-more" data-ib="more">Weitere ${int(Math.min(rest, PAGE))} anzeigen <span class="muted">(noch ${int(rest)})</span></button>` : ''}` : cv.length ? '' : empty}`;
}

function actionButtons(i) {
  const a = i.action ?? {}, out = [];
  if (a.rematch) out.push(`<button type="button" class="btn small" data-act="rematch" data-id="${esc(a.rematch)}">Revanche</button>`);   // Handler in battles.js
  if (a.tab) out.push(`<button type="button" class="btn small" data-act="view" data-view="${esc({ battles: 'battles', quests: 'fortschritt', clans: 'clans' }[a.tab] ?? 'markt')}">Öffnen</button>`);
  // label: eigene Beschriftung des Knopfs („Zur Abstimmung“), sonst „Ansehen“ bzw. „Öffnen“
  if (a.polTab) out.push(`<button type="button" class="btn small" data-act="polTab" data-tab="${esc(a.polTab)}">${esc(a.label || 'Ansehen')}</button>`);   // Team Haushalt: Unterseite der Politik
  if (a.view) out.push(`<button type="button" class="btn small" data-act="view" data-view="${esc(a.view)}"${a.area ? ` data-area="${esc(a.area)}"` : ""}>${esc(a.label || 'Öffnen')}</button>`);
  if (a.challenge) out.push(`<button type="button" class="btn small" data-act="challengeName" data-name="${esc(a.challenge)}">Zum Battle herausfordern</button>`);
  if (a.profile) out.push(`<button type="button" class="btn ghost small" data-act="profile" data-name="${esc(a.profile)}">Profil ansehen</button>`);
  if (a.tutorial) out.push('<button type="button" class="btn small" data-act="tutorial">Einführung starten</button>');
  if (a.recap) out.push('<button type="button" class="btn small" data-act="recap">Rückblick</button>');
  if (a.interview) out.push(`<button type="button" class="btn small" data-act="stageInterview" data-id="${esc(a.interview)}">Interview lesen</button>`);
  if (a.paper) out.push('<button type="button" class="btn small" data-act="paperView">Zeitung lesen</button>');
  if (a.rmBack) out.push('<button type="button" class="btn small" data-act="rmBack">Vom reMarkable öffnen</button>');   // Vorschläge aus Formularen (rmback.js)
  if (a.symbol) {
    out.push(`<button type="button" class="btn small" data-act="sym" data-sym="${esc(a.symbol)}">Zu ${esc(a.symbol)}</button>`);
    if (i.kind === 'alert') out.push(`<button type="button" class="btn ghost small" data-ib="alerts" data-sym="${esc(a.symbol)}">Kursalarme ${esc(a.symbol)}</button>`);
  }
  return out.join('');
}

/** Faktenzeilen einer Meldung (Ergebnis, eigene Stimme, Stückzahl …); ältere Meldungen haben keine */
function factsHtml(i) {
  const f = Array.isArray(i.facts) ? i.facts.filter((x) => x?.k && x?.v) : [];
  if (!f.length) return '';
  return `<dl class="ib-facts">${f.map((x) => `<div><dt>${esc(x.k)}</dt><dd${x.tone === 'pos' ? ' class="up"' : x.tone === 'neg' ? ' class="down"' : ''}>${esc(x.v)}</dd></div>`).join('')}</dl>`;
}

// Szenenbild im Lesebereich nur für Meldungen, die eine Nachricht tragen (Zeitung, Interview, Politik, Firmenereignisse);
// Direktnachrichten, Orders, Fortschritt und Systemmeldungen bleiben ohne Bild (art/motifspec.js inboxArticle). Mit Foto des
// Motivs vom Bildmodell (Art „Motive“), wenn vorhanden – der Text der Meldung geht dafür nie ans Bildmodell.
function picHtml(i) {
  const x = inboxArticle(i);
  return x ? `<figure class="ib-pic">${illHtml(articleMotifPlan(x))}</figure>` : '';
}

function paneHtml() {
  const i = selId && byId(selId);
  if (!i) {
    const n = count('unread');
    return `<div class="ib-empty">${art(n ? 'inbox' : 'sparkles', { cls: 'ib-empty-art' })}<p>${n ? `${int(n)} ungelesene Meldung${n === 1 ? '' : 'en'}.` : 'Alles gelesen.'}</p>
      <p class="muted small">Tastatur: <kbd>j</kbd>/<kbd>k</kbd> blättern · <kbd>Enter</kbd> öffnen · <kbd>e</kbd> archivieren · <kbd>s</kbd> markieren · <kbd>u</kbd> ungelesen · <kbd>x</kbd> auswählen · <kbd>#</kbd> löschen · <kbd>/</kbd> suchen</p></div>`;
  }
  const fl = FOLDERS.find((f) => f.k === folderOf(i));
  const tb = (op, ic, label, extra = '') => `<button type="button" class="btn ghost small${op === 'delete' ? ' danger' : ''}" data-ib="one" data-op="${op}" aria-label="${esc(label)}" title="${esc(label)}"${extra}>${ic}<span class="ib-lbl"> ${esc(label)}</span></button>`;
  return `<div class="ib-tools" role="toolbar" aria-label="Meldung bearbeiten">
      <button type="button" class="btn ghost small ib-back" data-ib="back">${icon('back', { size: 16 })} Zurück</button>
      ${tb(i.star ? 'unstar' : 'star', icon('star', { size: 15, cls: i.star ? 'on' : '' }), i.star ? 'Markiert' : 'Markieren', ` aria-pressed="${!!i.star}"`)}
      ${tb(i.arch ? 'unarchive' : 'archive', icon('archive', { size: 15 }), i.arch ? 'Zurücklegen' : 'Archivieren')}
      ${tb('unread', icon('mail', { size: 15 }), 'Ungelesen')}
      ${tb('delete', icon('trash', { size: 15 }), 'Löschen')}</div>
    <article class="ib-read">
      ${picHtml(i)}
      <div class="ib-rhead"><span class="ib-ic">${itemIcon(i, 40)}</span><div><h2>${esc(i.title)}</h2>
        <p class="muted small">${esc(when(i.ts))} · ${esc(fl?.label ?? 'System')}${i.arch ? ' · im Archiv' : ''}</p></div></div>
      ${i.text ? `<p class="ib-text">${esc(i.text)}${rateHtml(i)}</p>` : ''}
      ${factsHtml(i)}
      <div class="btn-row">${actionButtons(i)}</div>
    </article>`;
}

function foldersHtml() {
  return FOLDERS.map((f) => {
    const n = count(f.k);
    const show = f.k === 'star' || f.k === 'archive' ? '' : n ? `<span class="ib-cnt">${int(n)}</span>` : '';
    return `<button type="button" class="ib-f${f.k === folder && !query.trim() ? ' on' : ''}" data-ib="folder" data-f="${f.k}" aria-pressed="${f.k === folder && !query.trim()}">${icon(f.ic, { size: 17 })}<span>${esc(f.label)}</span>${show}</button>`;
  }).join('');
}

// ---------------------------------------------------------------- Zeichnen
export function showInbox() {
  const el = $('#v-post');
  if (!el) return;
  if (!loggedIn()) { patch(el, '<div class="card page"><div class="body"><p>Bitte <button type="button" class="linkish" data-act="login">anmelden</button>, um deinen Posteingang zu sehen.</p></div></div>'); return; }
  if (!el.querySelector('.ib')) {
    el._html = null;
    el.innerHTML = `<div class="card page ib${detail ? ' ib--detail' : ''}">
      <div class="ib-top"><h2>Posteingang</h2>
        <label class="ib-search">${icon('search', { size: 16 })}<span class="sr">Posteingang durchsuchen</span><input id="ibQ" type="search" placeholder="Suchen …" autocomplete="off" value="${esc(query)}"></label>
        <button type="button" class="btn ghost small ib-prefs" data-act="notifPrefs" aria-label="Benachrichtigungen einstellen" title="Benachrichtigungen einstellen">${icon('gear', { size: 16 })}<span class="ib-lbl"> Benachrichtigungen</span></button></div>
      <div class="ib-cols"><nav class="ib-folders" aria-label="Ordner"></nav><div class="ib-lcol"></div><div class="ib-pane" aria-live="polite"></div></div></div>`;
  }
  el.querySelector('.ib').classList.toggle('ib--detail', detail);
  el.querySelector('.ib').classList.toggle('ib--pick', pickMode || picked.size > 0);
  patch(el.querySelector('.ib-folders'), foldersHtml());
  const msgs = folder === 'msgs' && !query.trim();
  patch(el.querySelector('.ib-lcol'), msgs ? dmListHtml(selConv()) : listHtml());
  const pane = el.querySelector('.ib-pane');
  if (selConv()) renderThreadPane(pane, selConv());
  else if (selId === 'new') renderComposePane(pane, composeTo);
  else { pane._dmWith = null; patch(pane, paneHtml()); }
}
const rerender = () => { if (S.view === 'post') { showInbox(); for (const x of document.querySelectorAll('#v-post [data-mixed]')) x.indeterminate = true; } };

// ---------------------------------------------------------------- Aktionen
async function act(ids, op, { quiet = false } = {}) {
  if (!ids.length) return;
  if (op === 'delete' && ids.length > 1 && !(await ask({ title: `${ids.length} Meldungen löschen?`, text: 'Gelöschte Meldungen sind endgültig weg. Zum Aufheben lieber archivieren.', ok: 'Löschen', danger: true }))) return;
  try {
    const r = await request('inboxAct', { ids, op }, { feedback: !quiet });
    S.inbox = r.inbox;
    if (op === 'delete') { for (const id of ids) picked.delete(id); if (ids.includes(selId)) { selId = null; detail = false; } }
    if (!quiet) {
      const n = r.n ?? ids.length, w = n === 1 ? 'Meldung' : `${n} Meldungen`;
      const msg = { archive: `${w} archiviert.`, unarchive: `${w} zurück im Posteingang.`, delete: `${w} gelöscht.`, star: `${w} markiert.`, unstar: 'Markierung entfernt.', unread: `${w} als ungelesen markiert.`, read: `${w} als gelesen markiert.` }[op];
      if (msg) toast(msg, 'ok');
    }
    changed('inbox');
  } catch (e) { toast(e.message, 'err'); }
}

function openItem(id) {
  const i = byId(id);
  if (!i) return;
  selId = id; detail = true;
  if (!i.read) { i.read = true; S.inbox.unread = Math.max(0, (S.inbox.unread ?? 1) - 1); act([id], 'read', { quiet: true }); }
  changed('inbox');
  if (matchMedia('(max-width: 1099px)').matches) scrollTo({ top: 0 });
}

/** Sichtbare Einzelmeldungen in Listenreihenfolge (für j/k) */
const order = () => (folder === 'msgs' && !query.trim() ? convs().filter((c) => !c.arch).map((c) => `c:${c.with}`)
  : [...extraConvs().map((c) => `c:${c.with}`), ...rows().filter((r) => r.item).map((r) => r.item.id)]);
function step(d) {
  const o = order();
  if (!o.length) return;
  const i = o.indexOf(selId);
  const ni = Math.max(0, Math.min(o.length - 1, i < 0 ? 0 : i + d));
  const n = o[ni];
  if (ni >= limit) limit = ni + PAGE;   // j/k blättert über die gekürzte Liste hinaus
  if (n.startsWith('c:')) openConv(n.slice(2)); else openItem(n);
  document.querySelector(`.ib-row[data-id="${CSS.escape(n)}"]`)?.scrollIntoView({ block: 'nearest' });
}
/** Ziel einer Aktion: Auswahl, sonst die geöffnete Meldung */
const target = () => (picked.size ? [...picked] : selId ? [selId] : []);

function openConv(name) {
  selId = `c:${name}`; detail = true;
  const phone = matchMedia('(max-width: 760px)').matches;
  // Telefon: wie im Messenger direkt zu den neuesten Nachrichten und dem Eingabefeld
  loadThread(name).then(() => { if (phone && selId === `c:${name}`) document.querySelector('#v-post .dm-compose')?.scrollIntoView({ block: 'end' }); });
  if (!phone && matchMedia('(max-width: 1099px)').matches) scrollTo({ top: 0 });
}

/** Von außen (Profil): Unterhaltung mit `name` öffnen, sonst neue Nachricht an ihn */
export function openDmWith(name, go) {
  folder = 'msgs'; store.set('inboxFolder', folder); query = ''; picked.clear();
  if (convBy(name)) openConv(name); else { selId = 'new'; composeTo = name; detail = true; }
  go('post');
}

export function initInbox() {
  initDm({ rerender: () => rerender(), current: () => (S.view === 'post' ? selConv() : null), open: (n) => { if (folder !== 'msgs' && !extraConvs().some((c) => c.with === n)) { folder = 'msgs'; store.set('inboxFolder', folder); } openConv(n); }, closed: () => { selId = null; detail = false; rerender(); } });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dm]');
    if (!b || !b.closest('#v-post')) return;
    if (b.dataset.dm === 'open') openConv(b.dataset.with);
    else if (b.dataset.dm === 'new') { selId = 'new'; composeTo = ''; detail = true; rerender(); }
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ib]');
    if (!b || !b.closest('#v-post')) return;
    const k = b.dataset.ib;
    if (pickMode && (k === 'open' || k === 'group')) { b.closest('.ib-row')?.querySelector('.ib-chk input')?.click(); return; }   // Auswahl läuft: Antippen wählt
    if (k === 'pickMode') { pickMode = !pickMode; if (!pickMode) picked.clear(); rerender(); }
    else if (k === 'folder') { pickMode = false; limit = PAGE; folder = b.dataset.f; store.set('inboxFolder', folder); query = ''; const q = $('#ibQ'); if (q) q.value = ''; picked.clear(); detail = false; selId = null; threadState.with = null; rerender(); }
    else if (k === 'open') openItem(b.dataset.id);
    else if (k === 'group') { const g = b.dataset.gid; if (openGroups.has(g)) openGroups.delete(g); else openGroups.add(g); rerender(); }
    else if (k === 'star') { const i = byId(b.dataset.id); if (i) act([i.id], i.star ? 'unstar' : 'star', { quiet: true }); }
    else if (k === 'starGroup') { const g = groupById.get(b.dataset.gid); if (g) act(g.members.map((m) => m.id), g.members.every((m) => m.star) ? 'unstar' : 'star', { quiet: true }); }
    else if (k === 'one') { const i = byId(selId); if (i) act([i.id], b.dataset.op); }
    else if (k === 'bulk') act([...picked], b.dataset.op).then(() => { if (b.dataset.op !== 'star') { picked.clear(); pickMode = false; } rerender(); });
    else if (k === 'unpick') { picked.clear(); pickMode = false; rerender(); }
    else if (k === 'readFolder') act(visible().filter((i) => !i.read).map((i) => i.id), 'read');
    else if (k === 'back') { detail = false; rerender(); }
    else if (k === 'more') { limit += PAGE; rerender(); }
    else if (k === 'alerts') openAlerts({ symbol: b.dataset.sym });
  });
  // Langer Druck auf eine Meldung (Handy): Auswahl beginnt mit dieser Meldung. Rollen oder Loslassen vorher bricht ab.
  let press = null, swallow = 0;
  const pressOff = () => { clearTimeout(press?.t); press = null; };
  document.addEventListener('pointerdown', (e) => {
    pressOff();
    const main = e.pointerType !== 'mouse' && !pickMode ? e.target.closest?.('#v-post .ib-row:not(.ib-conv) .ib-main') : null;
    if (!main) return;
    const { id, gid } = main.dataset;
    press = { x: e.clientX, y: e.clientY, t: setTimeout(() => {
      press = null; swallow = Date.now(); pickMode = true;
      for (const x of gid ? groupById.get(gid)?.members.map((m) => m.id) ?? [] : [id]) picked.add(x);
      navigator.vibrate?.(12);
      rerender();
    }, LONG_MS) };
  });
  document.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) pressOff(); });
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { pressOff(); if (swallow) swallow = Date.now(); });
  // der Klick nach dem Loslassen gehört noch zum langen Druck und soll die Meldung nicht öffnen
  document.addEventListener('click', (e) => { const s = swallow; swallow = 0; if (s && Date.now() - s < 500 && e.target.closest?.('#v-post .ib-row')) { e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('contextmenu', (e) => { if (swallow && e.target.closest?.('#v-post .ib-row')) e.preventDefault(); });
  document.addEventListener('change', (e) => {
    const b = e.target.closest('[data-ib]');
    if (!b || !b.closest('#v-post')) return;
    if (b.dataset.ib === 'pick') { if (b.checked) picked.add(b.dataset.id); else picked.delete(b.dataset.id); rerender(); }
    else if (b.dataset.ib === 'pickGroup') { const g = groupById.get(b.dataset.gid); if (g) { for (const m of g.members) { if (b.checked) picked.add(m.id); else picked.delete(m.id); } rerender(); } }
    else if (b.dataset.ib === 'pickAll') { const o = order(); if (b.checked) o.forEach((id) => picked.add(id)); else picked.clear(); rerender(); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'ibQ') return;
    query = e.target.value;
    limit = PAGE;
    detail = false;              // Treffer zeigen (schmale Bildschirme: Liste statt Lesespalte)
    picked.clear();
    rerender();
  });
  // Tastaturkürzel wie im Mailprogramm (nicht beim Schreiben in Feldern, nicht über Dialogen)
  document.addEventListener('keydown', (e) => {
    if (S.view !== 'post' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('.modal-bg.show')) return;
    const t = e.target;
    if (t.matches?.('input, textarea, select, [contenteditable]')) { if (e.key === 'Escape' && t.id === 'ibQ') { t.value = ''; query = ''; t.blur(); rerender(); } return; }
    const k = e.key;
    if (k === 'j' || k === 'ArrowDown') { e.preventDefault(); step(1); }
    else if (k === 'k' || k === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (k === '/') { e.preventDefault(); $('#ibQ')?.focus(); }
    else if (selConv() && !picked.size && ['e', 's', 'u', '#', 'Delete'].includes(k)) {
      const c = convBy(selConv());
      if (!c) return;
      const op = k === 'e' ? (c.arch ? 'unarchive' : 'archive') : k === 's' ? (c.star ? 'unstar' : 'star') : k === 'u' ? 'unread' : 'delete';
      dmAct([c.with], op, { quiet: k === 's' }).then((ok) => { if (ok && (op === 'delete' || op === 'archive')) { selId = null; detail = false; rerender(); } });
    }
    else if (k === 'e') { const ids = target(); const arch = folder === 'archive' && !query.trim(); if (ids.length) act(ids, arch ? 'unarchive' : 'archive').then(() => { picked.clear(); if (!picked.size) step(0); }); }
    else if (k === 's') { const ids = target(); if (ids.length) act(ids, byId(ids[0])?.star ? 'unstar' : 'star', { quiet: ids.length === 1 }); }
    else if (k === 'u') { if (selId) act([selId], byId(selId)?.read ? 'unread' : 'read'); }
    else if (k === 'x') { if (selId) { if (picked.has(selId)) picked.delete(selId); else picked.add(selId); rerender(); } }
    else if (k === '#' || k === 'Delete') { const ids = target(); if (ids.length) act(ids, 'delete'); }
    else if (k === 'Escape') { if (picked.size) picked.clear(); else if (detail) detail = false; else selId = null; rerender(); }
    else return;
  });
  sub('inbox dms', rerender);
}
