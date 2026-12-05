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
import { openSettings } from './account.js';
import { NOTIF_CATS, NOTIF_CHANNELS, INTERVIEW_SCOPES, RELATED_HINT, normPrefs, defaultPrefs, route, inQuiet } from './notifycore.js';

/** Arten mit eigenem Live-Hinweis (Feierkarte, Battle-Toast): die Posteingangs-Meldung zeigt dann keinen zweiten Toast */
const LIVE = new Set(['achievement', 'level', 'quest', 'battle', 'unlock']);
/** ohne `ch` (älterer Server): wie bisher nur Kursalarm und Zuteilung als Toast */
const LEGACY_TOAST = new Set(['alert', 'ipo']);
const CH_IC = { toast: 'bell', inbox: 'inbox', push: 'phone', taby: 'bolt' };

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
const pushState = () => (!('Notification' in window) ? 'none' : Notification.permission === 'granted' && store.get('browserNotify', false) ? 'on' : Notification.permission === 'denied' ? 'denied' : 'off');

function cellHtml(cat, ch, v) {
  if (!cat.ch.includes(ch.k)) return `<span class="np-cell np-na" role="cell"><span aria-hidden="true">–</span><span class="sr">${esc(ch.label)}: nicht verfügbar</span></span>`;
  return `<span class="np-cell" role="cell"><label class="toggle np-tg" title="${esc(`${cat.label}: ${ch.label}`)}">
    <input type="checkbox" data-np="${cat.k}" data-ch="${ch.k}" ${v ? 'checked' : ''}><span></span><span class="sr">${esc(`${cat.label}: ${ch.label}`)}</span></label>
    <span class="np-cap" aria-hidden="true">${esc(ch.short)}</span></span>`;
}

function pageHtml(pr) {
  const chans = NOTIF_CHANNELS.filter((c) => c.k !== 'taby' || tabyOn());
  const ps = pushState();
  const q = pr.quiet;
  const quietNow = inQuiet({ ...q, on: true }, Date.now(), devTz());
  return `<div class="np">
    <div class="np-head">${art('bell', { cls: 'np-art' })}<div><h2>Benachrichtigungen</h2>
      <p class="muted small">Wähle je Thema, ob und auf welchem Weg du Hinweise bekommst. Orders, Margin, Börsenaufsicht und Nachrichten der Spielleitung kommen immer an.</p></div></div>
    <ul class="np-legend" aria-label="Wege">${chans.map((c) => `<li>${icon(CH_IC[c.k], { size: 15 })}<span><b>${esc(c.label)}</b> <span class="muted">${esc(c.hint)}</span></span></li>`).join('')}</ul>
    ${ps === 'on' ? '' : `<p class="np-note">${icon('phone', { size: 15 })}<span>${ps === 'none' ? 'Dieser Browser kann keine Push-Benachrichtigungen anzeigen – die Einstellung gilt für deine anderen Geräte.'
      : ps === 'denied' ? 'Push ist in diesem Browser blockiert. Du kannst es in den Website-Einstellungen des Browsers wieder erlauben.'
        : 'Push ist auf diesem Gerät noch aus.'}</span>${ps === 'off' ? '<button type="button" class="btn ghost small" data-npact="push">Push erlauben</button>' : ''}</p>`}
    <div class="np-grid" role="table" aria-label="Hinweise je Thema und Weg" style="--np-n:${chans.length}">
      <div class="np-row np-th" role="row"><span role="columnheader">Thema</span>${chans.map((c) => `<span role="columnheader" class="np-chh">${icon(CH_IC[c.k], { size: 14 })}<span>${esc(c.label)}</span></span>`).join('')}</div>
      ${NOTIF_CATS.map((cat) => `<div class="np-row" role="row">
        <span class="np-topic" role="rowheader"><span class="np-ic">${icon(cat.ic, { size: 18 })}</span><span class="np-txt"><b>${esc(cat.label)}</b><small class="muted">${esc(cat.desc)}</small>
        ${cat.scope ? `<span class="np-scope"><label class="sr" for="npScope">Welche Interviews</label><select id="npScope" data-npscope="interview">${Object.entries(INTERVIEW_SCOPES).map(([k, v]) => `<option value="${k}" ${pr.scope.interview === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
          <small class="muted np-rel">${esc(RELATED_HINT)}</small></span>` : ''}</span></span>
        ${chans.map((ch) => cellHtml(cat, ch, pr.c[cat.k]?.[ch.k])).join('')}</div>`).join('')}
    </div>
    <fieldset class="np-quiet"><legend>${icon('moon', { size: 15 })} Ruhezeiten</legend>
      <label class="check"><input type="checkbox" id="npQuiet" ${q.on ? 'checked' : ''}> Ruhezeit einschalten</label>
      <div class="np-qrow" ${q.on ? '' : 'hidden'}>
        <label>von <input type="time" id="npFrom" value="${esc(q.from)}" required></label>
        <label>bis <input type="time" id="npTo" value="${esc(q.to)}" required></label>
        <span class="muted small">Uhrzeit dieses Geräts${devTz() ? ` (${esc(devTz())})` : ''}${q.on && quietNow ? ' · <b class="np-now">gerade Ruhezeit</b>' : ''}</span>
      </div>
      <label class="check np-qrow" ${q.on ? '' : 'hidden'}><input type="checkbox" id="npQToast" ${q.toast ? 'checked' : ''}> Auch die Hinweise in der App stummschalten</label>
      <p class="muted small">In der Ruhezeit schweigen Push${tabyOn() ? ' und Taby' : ''}. Der Posteingang sammelt weiter, du verpasst nichts. Pflichtmeldungen kommen immer.</p>
    </fieldset>
    <p class="muted small">E-Mails stellst du unter <button type="button" class="linkish" data-npact="settings">Profil &amp; Einstellungen</button> ein.${tabyOn() ? '' : ' Taby erscheint hier, sobald du es dort verbunden hast.'}</p>
    <p class="err-line" id="npErr" role="alert"></p>
    <div class="dlg-actions np-actions">
      <button type="button" class="btn ghost" data-npact="reset">Vorgaben</button>
      <button type="button" class="btn ghost" data-npact="mute">Alles aus</button>
      <button type="button" class="btn" data-npact="save">Speichern</button>
    </div></div>`;
}

/** Formular → Einstellungen (Taby-Spalte ausgeblendet: bisherigen Wert behalten) */
function readForm(el, base) {
  const out = structuredClone(base);
  for (const i of el.querySelectorAll('[data-np]')) out.c[i.dataset.np][i.dataset.ch] = i.checked;
  const sc = el.querySelector('[data-npscope]');
  if (sc) out.scope.interview = sc.value;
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
