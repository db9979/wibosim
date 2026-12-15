// Benachrichtigungen: Einstellungsseite je Spieler (welche Hinweise, auf welchem Weg, Ruhezeiten) und die Anzeige
// eingehender Hinweise. Ob ein Hinweis ankommt, entscheidet die gemeinsame Prüfung in notifycore.js – für Meldungen
// des Servers schon dort (er schickt die erlaubten Wege als `ch` mit), für Rundsendungen hier mit demselben Code.
import { S, changed, loggedIn } from './state.js';
import { on, api } from './net.js';
import { toast, openModal, browserNotify } from './ui.js';
import { esc, store } from './util.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { burstFrom } from './celebrate.js';
import { cheerTournament } from './fx/cheer.js';
import { openSettings } from './account.js';
import { pushDeviceHtml } from './pwa.js';   // Team App
import { NOTIF_CATS, NOTIF_CHANNELS, EINK_SYS_CATS, INTERVIEW_SCOPES, RELATED_HINT, DM_PREVIEWS, PAPER_KINDS, WATCH_KINDS, WATCH_SCOPES, WATCH_MODES, normPrefs, defaultPrefs, route, inQuiet } from './notifycore.js';

/** Arten mit eigenem Live-Hinweis (Feierkarte, Battle-Toast): die Posteingangs-Meldung zeigt dann keinen zweiten Toast */
const LIVE = new Set(['achievement', 'level', 'quest', 'battle', 'unlock']);
/** ohne `ch` (älterer Server): wie bisher nur Kursalarm und Zuteilung als Toast */
const LEGACY_TOAST = new Set(['alert', 'ipo']);
const CH_IC = { toast: 'bell', inbox: 'inbox', push: 'phone', taby: 'bolt', eink: 'chip' };
const EINK_OFF = 'Kein Infomonitor gekoppelt';

export const myPrefs = () => normPrefs(S.profile?.notifyPrefs);
const devTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; } };

/** Rundsendungen ohne Prüfung am Server (z. B. Misstrauensvotum, HV-Ergebnis): gleiche Regel wie am Server */
export function noticeOk(cat, ch = 'toast') {
  if (!loggedIn()) return ch === 'toast';
  return !!route(myPrefs(), cat, { now: Date.now() })[ch];
}
/** Live-Nachricht mit `ch` vom Server: Weg erlaubt? (fehlt `ch`, wie bisher anzeigen) */
export const chOk = (m, ch = 'toast') => m?.ch?.[ch] !== false;

/** Einen Hinweis aus dem Posteingang bzw. einen reinen Hinweis anzeigen */
export function showNotice(item, ch) {
  if (!item) return;
  const c = ch ?? { toast: LEGACY_TOAST.has(item.kind), push: true };
  if (c.push) browserNotify(item.title, item.text ?? '');
  if (!c.toast || LIVE.has(item.kind)) return;
  const a = item.action ?? {};
  if (item.kind === 'tournament' && /^Turniersieg/.test(item.title ?? '')) { cheerTournament((item.title ?? '').split(' · ').slice(1).join(' · '), { text: item.text }); return; }
  if (item.kind === 'alert') toast(item.text ?? '', 'warn', { title: item.title, logo: a.symbol, badge: 'alert', ms: 8000 });
  else if (item.kind === 'ipo' && /^Zuteilung/.test(item.title ?? '')) burstFrom(toast(item.text ?? '', 'gold', { title: item.title, art: 'rocket', ms: 8000 }), 'sparks', { n: 30 });
  else if (item.kind === 'interview' && a.interview) {
    toast(`${esc(item.text ?? '')} <button type="button" class="linkish" data-act="stageInterview" data-id="${esc(a.interview)}">Interview lesen</button>`, 'info', { title: item.title, html: true, art: 'chat', ms: 9000 });
  } else if (item.kind === 'paper') {
    toast(`Neue Ausgabe: „${esc(item.text ?? '')}“ <button type="button" class="linkish" data-act="paperView">Zeitung lesen</button>`, 'info', { title: 'Die Schlussglocke', html: true, art: 'paper', ms: 8000 });
  } else toast(item.text ?? '', 'info', { title: item.title, badge: item.kind, logo: a.symbol, ms: 7000 });
}

// ---------------------------------------------------------------- Einstellungsseite
const tabyOn = () => !!store.get('taby', null)?.paired;
/** Infomonitor gekoppelt? (Profil: Zahl der Geräte; Spalte sonst ausgegraut) */
const einkOn = () => (S.profile?.einkDevices ?? 0) > 0;

function cellHtml(cat, ch, v) {
  if (!cat.ch.includes(ch.k)) return `<span class="np-cell np-na" role="cell"><span aria-hidden="true">–</span><span class="sr">${esc(ch.label)}: nicht verfügbar</span></span>`;
  const off = ch.k === 'eink' && !einkOn();
  const tip = off ? `${cat.label}: ${ch.label} – ${EINK_OFF}` : `${cat.label}: ${ch.label}`;
  return `<span class="np-cell${off ? ' np-off' : ''}" role="cell"><label class="toggle np-tg" title="${esc(tip)}">
    <input type="checkbox" data-np="${cat.k}" data-ch="${ch.k}" ${v ? 'checked' : ''} ${off ? 'disabled' : ''}><span></span><span class="sr">${esc(tip)}</span></label>
    <span class="np-cap" aria-hidden="true">${esc(ch.short)}</span></span>`;
}

/** Zeilen nur für den Infomonitor: Pflichtmeldungen (kommen auf den anderen Wegen immer) und Ad-hoc deiner Werte */
function sysRowsHtml(pr, chans) {
  const ek = chans.find((c) => c.k === 'eink');
  const rest = chans.length - 1;
  return `<div class="np-row np-sub" role="row"><span role="rowheader" class="np-subh">${icon('chip', { size: 15 })}<span><b>Zusätzlich auf dem Infomonitor</b>
      <small class="muted">Diese Meldungen kommen im Spiel immer an (Orders, Margin, Aufsicht, Spielleitung) bzw. stehen in den Nachrichten (Ad-hoc). Hier wählst du nur, ob sie auch auf dem Gerät erscheinen.${einkOn() ? '' : ` <b>${EINK_OFF}.</b>`}</small></span></span></div>
    ${EINK_SYS_CATS.map((cat) => `<div class="np-row" role="row">
      <span class="np-topic" role="rowheader"><span class="np-ic">${icon(cat.ic, { size: 18 })}</span><span class="np-txt"><b>${esc(cat.label)}</b><small class="muted">${esc(cat.desc)}</small></span></span>
      <span class="np-cell np-fix" role="cell" style="grid-column: span ${rest}"><span class="muted small">${cat.k === 'adhoc' ? 'in den Nachrichten' : 'kommt immer an'}</span></span>
      ${cellHtml(cat, ek, pr.c[cat.k]?.eink)}</div>`).join('')}`;
}

/** Zeitung: welche Ausgaben (Abo je Art – gilt für Hinweise und E-Mail; lesen lassen sich alle im Archiv) */
function paperKindsHtml(pr) {
  return `<span class="np-scope np-paper" role="group" aria-label="Ausgaben der Zeitung"><small class="muted">Ausgaben (auch für die E-Mail):</small>
    ${PAPER_KINDS.map((k) => `<label class="check small" title="${esc(k.when)}"><input type="checkbox" data-nppaper="${k.k}" ${pr.paper?.[k.k] ? 'checked' : ''}> ${esc(k.label)} <small class="muted">${esc(k.when)}</small></label>`).join('')}</span>`;
}

/** Watchlist-Alarme: für welche Werte, welche Ereignisse, einzeln oder gesammelt (gilt auch für die E-Mail) */
function watchHtml(pr) {
  const w = pr.watch;
  return `<span class="np-scope np-watch" role="group" aria-label="Watchlist-Alarme">
    <span class="np-wk">${WATCH_SCOPES.map((x) => `<label class="check"><input type="checkbox" data-npwatch="${x.k}" ${w[x.k] ? 'checked' : ''}> ${esc(x.label)}</label>`).join('')}</span>
    <small class="muted">Ereignisse:</small>
    <span class="np-wk">${WATCH_KINDS.map((x) => `<label class="check"><input type="checkbox" data-npwk="${x.k}" ${w.k[x.k] ? 'checked' : ''}> ${esc(x.label)}</label>`).join('')}</span>
    <label class="sr" for="npWatchMode">Zustellung</label><select id="npWatchMode" data-npwmode>${Object.entries(WATCH_MODES).map(([k, v]) => `<option value="${k}" ${w.mode === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></span>`;
}

function pageHtml(pr) {
  const chans = NOTIF_CHANNELS.filter((c) => c.k !== 'taby' || tabyOn());
  const q = pr.quiet;
  const quietNow = inQuiet({ ...q, on: true }, Date.now(), devTz());
  return `<div class="np">
    <div class="np-head">${art('bell', { cls: 'np-art' })}<div><h2>Benachrichtigungen</h2>
      <p class="muted small">Wähle je Thema, ob und auf welchem Weg du Hinweise bekommst. Orders, Margin, Börsenaufsicht und Nachrichten der Spielleitung kommen immer an.</p></div></div>
    <ul class="np-legend" aria-label="Wege">${chans.map((c) => `<li${c.k === 'eink' && !einkOn() ? ' class="np-off"' : ''}>${icon(CH_IC[c.k], { size: 15 })}<span><b>${esc(c.label)}</b> <span class="muted">${esc(c.hint)}${c.k === 'eink' && !einkOn() ? ` (${EINK_OFF})` : ''}</span></span></li>`).join('')}</ul>
    ${pushDeviceHtml() /* Team App: Abschnitt „Auf diesem Gerät“ (Web Push, pwa.js) ersetzt den alten Push-Hinweis */}
    <div class="np-grid${chans.length >= 4 ? ' np-many' : ''}" role="table" aria-label="Hinweise je Thema und Weg" style="--np-n:${chans.length}">
      <div class="np-row np-th" role="row"><span role="columnheader">Thema</span>${chans.map((c) => `<span role="columnheader" class="np-chh${c.k === 'eink' && !einkOn() ? ' np-off' : ''}"${c.k === 'eink' && !einkOn() ? ` title="${EINK_OFF}"` : ''}>${icon(CH_IC[c.k], { size: 14 })}<span>${esc(c.label)}</span>${c.k === 'eink' && !einkOn() ? '<small>nicht gekoppelt</small>' : ''}</span>`).join('')}</div>
      ${NOTIF_CATS.map((cat) => `<div class="np-row" role="row">
        <span class="np-topic" role="rowheader"><span class="np-ic">${icon(cat.ic, { size: 18 })}</span><span class="np-txt"><b>${esc(cat.label)}</b><small class="muted">${esc(cat.desc)}</small>
        ${cat.scope ? `<span class="np-scope"><label class="sr" for="npScope">Welche Interviews</label><select id="npScope" data-npscope="interview">${Object.entries(INTERVIEW_SCOPES).map(([k, v]) => `<option value="${k}" ${pr.scope.interview === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
          <small class="muted np-rel">${esc(RELATED_HINT)}</small></span>` : ''}
        ${cat.k === 'paper' ? paperKindsHtml(pr) : ''}
        ${cat.k === 'watch' ? watchHtml(pr) : ''}
        ${cat.preview ? `<span class="np-scope"><label class="sr" for="npDmPrev">Was der Push zeigt</label><select id="npDmPrev" data-npscope="dm">${Object.entries(DM_PREVIEWS).map(([k, v]) => `<option value="${k}" ${pr.scope.dm === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></span>` : '' /* Team App */}</span></span>
        ${chans.map((ch) => cellHtml(cat, ch, pr.c[cat.k]?.[ch.k])).join('')}</div>`).join('')}
      ${sysRowsHtml(pr, chans)}
    </div>
    <fieldset class="np-quiet"><legend>${icon('moon', { size: 15 })} Ruhezeiten</legend>
      <label class="check"><input type="checkbox" id="npQuiet" ${q.on ? 'checked' : ''}> Ruhezeit einschalten</label>
      <div class="np-qrow" ${q.on ? '' : 'hidden'}>
        <label>von <input type="time" id="npFrom" value="${esc(q.from)}" required></label>
        <label>bis <input type="time" id="npTo" value="${esc(q.to)}" required></label>
        <span class="muted small">Uhrzeit dieses Geräts${devTz() ? ` (${esc(devTz())})` : ''}${q.on && quietNow ? ' · <b class="np-now">gerade Ruhezeit</b>' : ''}</span>
      </div>
      <label class="check np-qrow" ${q.on ? '' : 'hidden'}><input type="checkbox" id="npQToast" ${q.toast ? 'checked' : ''}> Auch die Hinweise in der App stummschalten</label>
      <p class="muted small">In der Ruhezeit schweigen Push${tabyOn() ? ' und Taby' : ''}. Der Posteingang sammelt weiter${einkOn() ? ', der Infomonitor zeigt lautlos weiter an' : ''}, du verpasst nichts. Pflichtmeldungen kommen immer.</p>
    </fieldset>
    <p class="muted small">E-Mails stellst du unter <button type="button" class="linkish" data-npact="settings">Profil &amp; Einstellungen</button> ein.${tabyOn() ? '' : ' Taby erscheint hier, sobald du es dort verbunden hast.'}
      ${einkOn() ? 'Der Infomonitor zeigt die Meldungen auf der Seite „Benachrichtigungen“, eilige einmal von selbst – beim nächsten Abruf des Geräts.' : `Der Infomonitor lässt sich wählen, sobald unter <button type="button" class="linkish" data-act="infomonitor">Einstellungen › Infomonitor</button> ein Gerät gekoppelt ist.`}</p>
    <p class="err-line" id="npErr" role="alert"></p>
    <div class="dlg-actions np-actions">
      <button type="button" class="btn ghost" data-npact="reset">Vorgaben</button>
      <button type="button" class="btn ghost" data-npact="mute">Alles aus</button>
      <button type="button" class="btn" data-npact="save">Speichern</button>
    </div></div>`;
}

/** Formular → Einstellungen (Taby-Spalte ausgeblendet bzw. Infomonitor ausgegraut: bisherigen Wert behalten) */
function readForm(el, base) {
  const out = structuredClone(base);
  for (const i of el.querySelectorAll('[data-np]')) out.c[i.dataset.np][i.dataset.ch] = i.checked;
  for (const sc of el.querySelectorAll('[data-npscope]')) out.scope[sc.dataset.npscope] = sc.value;   // Team App: interview und dm
  for (const i of el.querySelectorAll('[data-nppaper]')) out.paper[i.dataset.nppaper] = i.checked;   // Zeitung: Ausgaben im Abo
  for (const i of el.querySelectorAll('[data-npwatch]')) out.watch[i.dataset.npwatch] = i.checked;   // Watchlist-Alarme: Depot, Watchlist
  for (const i of el.querySelectorAll('[data-npwk]')) out.watch.k[i.dataset.npwk] = i.checked;
  const wm = el.querySelector('[data-npwmode]');
  if (wm) out.watch.mode = wm.value;
  out.quiet = { on: el.querySelector('#npQuiet').checked, from: el.querySelector('#npFrom').value || base.quiet.from, to: el.querySelector('#npTo').value || base.quiet.to, toast: el.querySelector('#npQToast').checked, tz: devTz() };
  return normPrefs(out);
}

export function openNotifyPrefs() {
  if (!S.profile) return;
  let pr = myPrefs();
  const { el, close } = openModal(pageHtml(pr), { label: 'Benachrichtigungen', cls: 'np-modal', wide: true });
  const redraw = (next) => { const keep = el.querySelector('.np-grid')?.scrollTop; el.querySelector('.np').outerHTML = pageHtml(next); if (keep) el.querySelector('.np-grid').scrollTop = keep; };
  el.addEventListener('change', (e) => {
    if (e.target.id === 'npQuiet') for (const r of el.querySelectorAll('.np-qrow')) r.hidden = !e.target.checked;
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-npact]');
    if (!b) return;
    const act = b.dataset.npact;
    if (act === 'reset') { pr = defaultPrefs(); redraw(pr); toast('Vorgaben eingesetzt – noch nicht gespeichert.', 'info', { ms: 2500 }); }
    else if (act === 'mute') {
      const cur = readForm(el, pr);
      for (const k of Object.keys(cur.c)) for (const ch of Object.keys(cur.c[k])) cur.c[k][ch] = false;
      pr = cur; redraw(pr);
    } else if (act === 'push') {
      try {
        const perm = await Notification.requestPermission();
        store.set('browserNotify', perm === 'granted');
        if (perm !== 'granted') toast('Push-Benachrichtigungen wurden nicht erlaubt.', 'warn');
      } catch { /* egal */ }
      pr = readForm(el, pr); redraw(pr);
    } else if (act === 'settings') { close(); if (!document.querySelector('#setForm')) openSettings(); }
    else if (act === 'save') {
      const next = readForm(el, pr);
      if (next.quiet.on && next.quiet.from === next.quiet.to) { el.querySelector('#npErr').textContent = 'Ruhezeit: Beginn und Ende dürfen nicht gleich sein.'; return; }
      b.disabled = true;
      try {
        const r = await api('/api/me', { method: 'PUT', body: { notifyPrefs: next } });
        S.profile = { ...S.profile, ...r.profile }; changed('profile');
        toast('Benachrichtigungen gespeichert.', 'ok', { ms: 2500 });
        close();
      } catch (ex) { el.querySelector('#npErr').textContent = ex.message; b.disabled = false; }
    }
  });
}

export function initNotifyPrefs() {
  on('notice', (m) => showNotice(m.item, m.ch));
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act="notifPrefs"]');
    if (!a) return;
    e.preventDefault();
    if (!loggedIn()) return;
    openNotifyPrefs();
  });
}
