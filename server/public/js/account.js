// Konto: Anmeldung/Registrierung, Profil-Einstellungen (E-Mail, Benachrichtigungen, Passwort), Abmelden, Admin-Einrichtung.
import { art } from './art.js';
import { motionPrefHtml, bindMotionPref } from './fx/motion.js';   // Animationen reduzieren
import { wxPrefHtml, bindWxPref } from './fx/wxanim.js';   // Wetter animieren (an, dezent, aus)
import { genOn, setGenOn } from './art/ill.js';   // Fotos vom Bildmodell statt gezeichneter Bilder
import { heatPrefHtml, bindHeatPref } from './heatpref.js';   // Farben der Kurskarten
import { S, changed, sub } from './state.js';
import { POLICY_LABEL } from './dm.js';
import { api, request, setToken, getToken, trail } from './net.js';
import { toast, openModal, closeAllModals } from './ui.js';
import { esc, int, num, store, timeS } from './util.js';
import { soundOn, setSound, unlockSound, playConfirm } from './sound.js';
import { themeChooser } from './theme.js';
import { pendingInvite, inviteHeadHtml, afterRegister, inviteFieldsetHtml } from './invite.js';
import { agentKeysFieldsetHtml, bindAgentKeys } from './agentkeys.js';
import { calSubFieldsetHtml, bindCalSub } from './calsub.js';   // Kalender abonnieren (iCal)
import { remarkableFieldsetHtml, bindRemarkable } from './remarkable.js';   // reMarkable koppeln (PDF-Ausgaben)
import { tabyFieldsetHtml, bindTaby } from './taby.js';
import { privacyFieldsetHtml, bindPrivacy, policyLink } from './privacy.js';
import { unlFieldsetHtml } from './unlockui.js';
import { avatarFieldsetHtml } from './imgupload.js';
import { ipShareHtml, bindIpShare } from './ipshare.js';
import { AID_MODES, normPrefs } from './notifycore.js';   // Lesehilfe unter Mitteilungen der Firmen

let onAuthed = async () => {};
let onLoggedOut = () => {};

export function initAccount({ authed, loggedOut }) { onAuthed = authed; onLoggedOut = loggedOut; }

/** @param {{invite?: {ok: boolean, code?: string, inviter?: string|null, error?: string}}} [opt] Einladung aus dem Link */
export function openAuth(mode = 'login', msg = '', opt = {}) {
  closeAllModals();
  const inv = S.info?.invites ?? {};
  const only = !!inv.inviteOnly;
  const showCode = only || inv.enabled !== false;
  const code = opt.invite?.ok ? opt.invite.code : pendingInvite();
  const head = opt.invite?.ok ? inviteHeadHtml(opt.invite) : `<div class="dlg-art">${art('key', { cls: 'dlg-art-i' })}</div><h2>Willkommen bei WiBoSim</h2>
    <p class="muted">Die Börsen- und Wirtschaftssimulation von Wiborien – mit Spielgeld, echten Auktionen und einem Parlament, in dem du mitstimmst.</p>
    ${opt.invite ? inviteHeadHtml(opt.invite) : ''}`;
  const { el, close } = openModal(`
    ${head}
    ${msg ? `<p class="banner-in">${esc(msg)}</p>` : ''}
    <div class="seg" role="tablist" aria-label="Anmelden oder registrieren">
      <button type="button" role="tab" data-m="login" aria-selected="${mode === 'login'}">Anmelden</button>
      <button type="button" role="tab" data-m="register" aria-selected="${mode === 'register'}">Registrieren</button></div>
    <form id="authForm" novalidate>
      <div class="field"><label for="aName">Spielername</label><input id="aName" autocomplete="username" required minlength="3" maxlength="20" autofocus></div>
      <div class="field"><label for="aPw">Passwort <span class="muted small" id="pwHint"></span></label><input id="aPw" type="password" required minlength="8"></div>
      <div class="field" id="aMailF"><label for="aMail">E-Mail (optional, für Berichte und Benachrichtigungen)</label><input id="aMail" type="email" autocomplete="email"></div>
      ${showCode ? `<div class="field" id="aInvF"><label for="aInv">Einladungscode ${only ? '<b class="gold-t">(Pflicht)</b>' : '<span class="muted">(optional)</span>'}</label>
        <input id="aInv" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" value="${esc(code)}" ${only ? 'required aria-required="true"' : ''}>
        ${only ? `<small class="muted block">Registrierung derzeit nur mit Einladung – den Code bekommst du von Freunden (Einladungslink) oder von der Spielleitung.${inv.setupOpen ? ' Erstes Konto auf diesem Server? Gib den Einrichtungscode aus dem Server-Log ein – damit wirst du Admin.' : ''}</small>` : ''}</div>` : ''}
      <p class="err-line" id="authErr" role="alert"></p>
      <button type="submit" class="btn wide" id="authBtn">Anmelden</button>
    </form>
    <p class="muted small dat-auth-note">Was beim Mitspielen gespeichert wird: ${policyLink()}.</p>`, { label: 'Anmelden' });
  let m = mode;
  const setMode = (x) => {
    m = x;
    for (const b of el.querySelectorAll('[data-m]')) b.setAttribute('aria-selected', String(b.dataset.m === m));
    el.querySelector('#aMailF').hidden = m !== 'register';
    if (el.querySelector('#aInvF')) el.querySelector('#aInvF').hidden = m !== 'register';
    el.querySelector('#authBtn').textContent = m === 'register' ? 'Konto erstellen' : 'Anmelden';
    el.querySelector('#aPw').autocomplete = m === 'register' ? 'new-password' : 'current-password';
    el.querySelector('#pwHint').textContent = m === 'register' ? '(mindestens 8 Zeichen)' : '';
    const sc = S.info?.startCash;
    if (sc && m === 'register') el.querySelector('#authErr').textContent = '';
  };
  setMode(m);
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m); });
  el.querySelector('#authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = el.querySelector('#aName').value.trim();
    const password = el.querySelector('#aPw').value;
    const err = el.querySelector('#authErr');
    err.textContent = '';
    if (name.length < 3) { err.textContent = 'Name: mindestens 3 Zeichen.'; return; }
    if (m === 'register' && password.length < 8) { err.textContent = 'Passwort: mindestens 8 Zeichen.'; return; }
    const invite = el.querySelector('#aInv')?.value.trim() || undefined;
    if (m === 'register' && only && !invite) { err.textContent = 'Bitte deinen Einladungscode eingeben – ohne Einladung ist die Registrierung derzeit nicht möglich.'; el.querySelector('#aInv').focus(); return; }
    try {
      const body = m === 'register' ? { name, password, email: el.querySelector('#aMail').value.trim() || undefined, invite } : { name, password };
      const r = await api(`/api/${m}`, { method: 'POST', body, auth: false });
      setToken(r.token);
      close();
      await onAuthed(m === 'register');
      if (m === 'register') afterRegister(r.invite);
    } catch (ex) { err.textContent = ex.message; }
  });
}

export async function logout() {
  try { await api('/api/logout', { method: 'POST', feedback: false }); } catch { /* egal */ }
  try { await request('logout'); } catch { /* egal */ }
  setToken(null);
  closeAllModals();
  onLoggedOut();
  toast('Du bist abgemeldet.', 'info');
}

// ---------------------------------------------------------------- Meine letzten Aktionen (aus dem Protokoll in net.js)
const ACT_LABEL = {
  order: 'Order', cancel: 'Order gestrichen', cancelAll: 'Alle Orders gestrichen', tender: 'Aktien angedient', ipoSubscribe: 'Börsengang gezeichnet',
  agmVote: 'Stimme in der Hauptversammlung', agmProxy: 'Stimmrechtsvollmacht', agmCounter: 'Gegenantrag zur Hauptversammlung', agmPact: 'Stimmpakt', predictTip: 'Tipp abgegeben', vote: 'Stimme im Parlament', electionVote: 'Wahlstimme', noConfidenceVote: 'Misstrauensvotum',
  propose: 'Vorlage eingebracht', cosign: 'Vorlage mitgezeichnet', withdrawBill: 'Vorlage zurückgezogen', partyFound: 'Partei gegründet', partyJoin: 'Partei beigetreten',
  partyLeave: 'Partei verlassen', lobby: 'Parteispende', challenge: 'Battle-Herausforderung', respond: 'Battle-Einladung beantwortet', rematch: 'Revanche angefragt',
  queue: 'Battle-Suche gestartet', queueLeave: 'Battle-Suche beendet', spectate: 'Battle zuschauen', alertAdd: 'Kursalarm gesetzt', alertEdit: 'Kursalarm geändert', alertDel: 'Kursalarm gelöscht', dmSend: 'Nachricht gesendet', dmAct: 'Unterhaltung bearbeitet', dmBlock: 'Spieler blockiert', dmUnblock: 'Blockierung aufgehoben', dmPolicy: 'Nachrichten-Einstellung geändert', dmReport: 'Nachricht gemeldet', inboxAct: 'Posteingang bearbeitet',
  watch: 'Watchlist geändert', analysisPost: 'Analyse veröffentlicht', analysisLike: 'Analyse bewertet', comment: 'Kommentar geschrieben', follow: 'Spieler gefolgt',
  unfollow: 'Spieler entfolgt', read: 'Meldungen gelesen', claimAdmin: 'Admin eingerichtet', clanCreate: 'Clan gegründet', clanJoin: 'Clan beigetreten',
  clanDecline: 'Clan-Einladung abgelehnt', clanLeave: 'Clan verlassen', clanKick: 'Clan-Mitglied entfernt', clanInvite: 'Clan-Einladung gesendet',
  clanSettings: 'Clan-Einstellungen geändert', clanEmblem: 'Clan-Wappen geändert', fundOpen: 'Clan-Fonds aufgelegt', fundInvest: 'In den Clan-Fonds eingezahlt', fundRedeem: 'Fondsanteile zurückgegeben', fundVoteStart: 'Abstimmung im Clan-Fonds gestartet', fundVote: 'Im Clan-Fonds abgestimmt',
  tourJoin: 'Zum Turnier angemeldet', tourLeave: 'Vom Turnier abgemeldet',
  'POST /api/login': 'Anmeldung', 'POST /api/register': 'Registrierung', 'PUT /api/me': 'Einstellungen gespeichert', 'POST /api/bugreport': 'Fehlerbericht gesendet',
  _conn: 'Verbindung zum Server unterbrochen',
};
const ORDER_T = { limit: 'Limit', market: 'Market', stop: 'Stop-Loss', stoplimit: 'Stop-Limit', takeprofit: 'Take-Profit', trailing: 'Trailing-Stop' };
/** Klartext einer Protokollzeile – nur unkritische Angaben (Symbol, Seite, Stück, Preis); keine Texte, Namen oder Passwörter */
export function trailText(e) {
  const label = ACT_LABEL[e.act];
  if (!label) return null;
  const i = e.info ?? {};
  if (e.act === 'order') {
    const t = ORDER_T[i.orderType] ?? '';
    return `${i.side === 'sell' ? 'Verkauf' : 'Kauf'} ${i.qty ? `${int(Number(i.qty))} ` : ''}${i.symbol ?? ''}${i.price ? ` · Limit ${num(Number(i.price))} €` : t ? ` · ${t}` : ''}`;
  }
  return `${label}${i.symbol ? ` · ${i.symbol}` : ''}`;
}
function trailHtml() {
  const rows = trail.filter((e) => trailText(e)).slice(-25).reverse();
  if (!rows.length) return '<p class="muted small">In dieser Sitzung noch keine Aktionen.</p>';
  return `<ul class="trail-list">${rows.map((e) => `<li><span class="t">${timeS(e.ts)}</span>${e.ok ? '<span class="ok-i" aria-label="erfolgreich">✓</span>' : '<span class="err-i" aria-label="fehlgeschlagen">✗</span>'}
    <span>${esc(trailText(e))}${!e.ok && e.err ? `<span class="why">${esc(e.err)}</span>` : ''}</span></li>`).join('')}</ul>`;
}

// Einstellungen offen und Nachrichten-Stand ändert sich (z. B. Blockierung aufgehoben): Abschnitt neu zeichnen
sub('dms', () => { const f = document.querySelector('#sDm'); if (f) f.innerHTML = `<legend>Nachrichten von Spielern</legend>${dmSettingsHtml()}`; });

function dmSettingsHtml() {
  const d = S.dms ?? {}, pol = d.policy ?? 'friends';
  return `<p class="muted small">Wer darf dir schreiben? Antworten auf Unterhaltungen, die du selbst beginnst, sind immer möglich.</p>
    ${Object.entries(POLICY_LABEL).map(([k, v]) => `<label class="check"><input type="radio" name="sDmPol" value="${k}" ${pol === k ? 'checked' : ''}> ${esc(v)}${k === 'friends' ? ' <span class="muted small">(wer dir folgt oder in deinem Clan ist)</span>' : ''}</label>`).join('')}
    ${d.blocks?.length ? `<p class="small"><b>Blockiert:</b></p><ul class="plain dm-blocks">${d.blocks.map((n) => `<li>${esc(n)} <button type="button" class="btn ghost small" data-dm="unblock" data-with="${esc(n)}">Aufheben</button></li>`).join('')}</ul>` : '<p class="muted small">Du hast niemanden blockiert.</p>'}`;
}

/** @param {{section?: string}} [opt] section 'kalender': Abschnitt „Kalender abonnieren“ gleich aufgeklappt */
export function openSettings(opt = {}) {
  const p = S.profile;
  if (!p) { openAuth(); return; }
  const n = p.notify ?? {};
  const NOTI = { battle: 'Battle-Einladungen & -Ergebnisse', season: 'Saisonende & Rückblick', achievements: 'Neue Erfolge', margin: 'Margin-Warnungen & Margin Call', morning: 'Morgenbriefing (vor Börsenöffnung)', daily: 'Tagesbericht (nach Handelsschluss)', paper: 'Börsenzeitung „Die Schlussglocke“ (welche Ausgaben: Benachrichtigungen → Zeitung)', messages: 'Neue Nachrichten von Spielern (wenn du nicht online bist)', watch: 'Watchlist & Depot: Firmenereignisse des Tages (eine Zusammenfassung zum Handelsschluss)' };
  const canNotify = 'Notification' in window;
  const { el, close } = openModal(`
    <h2>Profil &amp; Einstellungen</h2>
    <p class="muted small">${esc(p.name)} · Stufe ${int(p.level)} · Liga ${esc(p.tier)} · Elo ${int(p.elo)}${p.isAdmin ? ' · Admin' : ''}</p>
    <form id="setForm">
      <div class="set-cols"><div class="set-col">
      ${avatarFieldsetHtml()}
      <div class="field"><label for="sMail">E-Mail-Adresse</label><input id="sMail" type="email" value="${esc(p.email ?? '')}" autocomplete="email"></div>
      <p class="np-link">${art('bell', { cls: 'np-link-art' })}<span><b>Hinweise im Spiel</b><small class="muted">Welche Hinweise du bekommst – in der App, im Posteingang, per Push – und Ruhezeiten.</small></span><button type="button" class="btn ghost small" data-act="notifPrefs">Benachrichtigungen</button></p>
      <p class="np-link">${art('eink', { cls: 'np-link-art' })}<span><b>Infomonitor (E-Ink)</b><small class="muted">Xteink X3 als Live-Anzeige: Firmware installieren, koppeln, Seiten wählen.</small></span><button type="button" class="btn ghost small" data-act="infomonitor">Einrichten</button></p>
      <fieldset><legend>E-Mail-Benachrichtigungen ${S.info && !S.info.mailEnabled ? '<span class="muted small">(Mailversand derzeit nicht eingerichtet)</span>' : ''}</legend>
        ${Object.entries(NOTI).map(([k, v]) => `<label class="check"><input type="checkbox" data-notify="${k}" ${n[k] ? 'checked' : ''}> ${esc(v)}</label>`).join('')}
      </fieldset>
      <fieldset id="sDm"><legend>Nachrichten von Spielern</legend>${dmSettingsHtml()}</fieldset>
      <fieldset><legend>Im Browser</legend>
        <label class="check"><input type="checkbox" id="sBrowser" ${canNotify && store.get('browserNotify', false) && Notification.permission === 'granted' ? 'checked' : ''} ${canNotify ? '' : 'disabled'}> Browser-Benachrichtigungen, wenn WiBoSim im Hintergrund ist${canNotify ? '' : ' (nicht unterstützt)'}</label>
        <label class="check"><input type="checkbox" id="sSimple" ${S.simple ? 'checked' : ''}> Einsteiger-Modus (fortgeschrittene Orderarten ausblenden)</label>
        <div class="field"><label for="sAid">Lesehilfe „Zwischen den Zeilen“ unter Mitteilungen der Firmen</label><select id="sAid">${Object.entries(AID_MODES).map(([k, v]) => `<option value="${k}" ${(normPrefs(p.notifyPrefs).aid) === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
        <label class="check"><input type="checkbox" id="sSound" ${soundOn() ? 'checked' : ''}> Leiser Bestätigungston bei ausgeführter Order</label>
        <button type="button" class="btn ghost small" data-set="tutorial">Einführung erneut ansehen</button>
      </fieldset>
      <fieldset><legend>Darstellung</legend>
        <p class="muted small">Farbschema („System“ folgt der Einstellung deines Geräts)</p>
        ${themeChooser()}
        ${motionPrefHtml()}
        ${heatPrefHtml()}
        ${wxPrefHtml()}
        <label class="check"><input type="checkbox" id="sGenPhoto" ${genOn() ? 'checked' : ''}> Fotos vom Bildmodell
          <small class="muted block">Zeigt bei Meldungen und auf der Titelseite der Zeitung Fotos, die ein Bildmodell erzeugt hat, sofern vorhanden, und in „Meine Firma“ die Bilder deiner Firma und ihrer Produkte. Aus: gezeichnete Bilder, „Meine Firma“ ohne Fotos.</small></label>
      </fieldset>
      </div><div class="set-col">
      <fieldset><legend>Passwort ändern</legend>
        <div class="row2"><div class="field"><label for="sOld">Altes Passwort</label><input id="sOld" type="password" autocomplete="current-password"></div>
        <div class="field"><label for="sNew">Neues Passwort (mind. 8 Zeichen)</label><input id="sNew" type="password" autocomplete="new-password" minlength="8"></div></div>
        <label class="check"><input type="checkbox" id="sRevokeKeys" checked> Zugangsschlüssel für KI-Agenten (MCP) ebenfalls widerrufen</label>
        <p class="muted small">Nach dem Wechsel werden alle anderen Sitzungen abgemeldet und laufende KI-Agenten getrennt. Wer dein altes Passwort kannte, könnte sich einen Schlüssel angelegt haben – darum werden die Schlüssel standardmäßig mit widerrufen.</p>
      </fieldset>
      ${ipShareHtml()}
      ${inviteFieldsetHtml()}
      ${unlFieldsetHtml()}
      ${privacyFieldsetHtml()}
      </div></div>
      <h3 class="set-more-h">Selten gebraucht</h3>
      <details class="set-more" id="sMoreCal"><summary>Kalender abonnieren <small class="muted">Termine in der Kalender-App auf iPhone, Mac, Google, Outlook</small></summary>${calSubFieldsetHtml()}</details>
      <details class="set-more" id="sMoreRm"><summary>reMarkable koppeln <small class="muted">Morgenausgabe und Wochenplan als PDF aufs Tablet</small></summary>${remarkableFieldsetHtml()}</details>
      <details class="set-more" id="sMoreAgents"><summary>KI-Agenten (MCP) <small class="muted">eigene Programme mit deinem Depot verbinden</small></summary>${agentKeysFieldsetHtml()}</details>
      <details class="set-more" id="sMoreTaby"><summary>Taby (Mac) <small class="muted">Erinnerungen und Animationen auf dem Mac</small></summary>${tabyFieldsetHtml()}</details>
      <details class="trail-box"><summary>Meine letzten Aktionen</summary>
        <p class="muted small">Was dieses Gerät in dieser Sitzung an den Server geschickt hat – mit Ergebnis. Hilft bei der Frage „Ist mein Befehl angekommen?“.</p>
        ${trailHtml()}
      </details>
      ${p.adminSetupOpen ? `<fieldset><legend>Admin einrichten</legend><p class="muted small">Es gibt noch keinen Admin. Den Einrichtungscode findest du im Server-Log.</p>
        <div class="inline-form"><label class="sr" for="sCode">Einrichtungscode</label><input id="sCode" autocomplete="off" placeholder="Einrichtungscode"><button type="button" class="btn ghost" data-set="claim">Admin werden</button></div></fieldset>` : ''}
      <p class="err-line" id="setErr" role="alert"></p>
      <div class="dlg-actions">
        ${p.isAdmin ? '<a class="btn ghost" href="/admin">Admin-Bereich</a>' : ''}
        <button type="button" class="btn ghost" data-set="logout">Abmelden</button>
        <button type="submit" class="btn">Speichern</button>
      </div>
    </form>`, { label: 'Profil und Einstellungen', cls: 'modal-set' });
  bindAgentKeys(el);
  bindCalSub(el);
  bindRemarkable(el);
  if (opt.section === 'remarkable') { const d = el.querySelector('#sMoreRm'); if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ block: 'start' }), 50); } }
  if (opt.section === 'kalender') { const d = el.querySelector('#sMoreCal'); if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ block: 'start' }), 50); } }
  bindTaby(el);
  bindPrivacy(el, () => close());
  bindIpShare(el);
  bindMotionPref(el);
  bindWxPref(el);
  bindHeatPref(el);
  el.querySelector('#sGenPhoto')?.addEventListener('change', (e) => { setGenOn(e.target.checked); changed('news'); });
  el.querySelector('#sSound').addEventListener('change', (e) => {
    setSound(e.target.checked);
    if (e.target.checked) { unlockSound(); playConfirm({ force: true }); }
    toast(e.target.checked ? 'Bestätigungston eingeschaltet.' : 'Bestätigungston ausgeschaltet.', 'ok', { ms: 2500 });
  });
  el.querySelector('#sSimple').addEventListener('change', (e) => { S.simple = e.target.checked; store.set('simple', S.simple); changed('simple'); });
  el.querySelector('#sBrowser')?.addEventListener('change', async (e) => {
    if (e.target.checked) {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { e.target.checked = false; toast('Browser-Benachrichtigungen wurden nicht erlaubt.', 'warn'); }
      store.set('browserNotify', perm === 'granted');
    } else store.set('browserNotify', false);
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-set]');
    if (!b) return;
    if (b.dataset.set === 'logout') { close(); logout(); }
    else if (b.dataset.set === 'tutorial') { close(); changed('tutorial'); }
    else if (b.dataset.set === 'claim') {
      try {
        const r = await request('claimAdmin', { code: el.querySelector('#sCode').value.trim() });
        S.profile = r.profile; changed('profile');
        toast('Du bist jetzt Admin. Der Admin-Bereich ist unter /admin erreichbar.', 'ok');
        close();
      } catch (ex) { el.querySelector('#setErr').textContent = ex.message; }
    }
  });
  el.addEventListener('change', async (e) => {
    if (e.target.name !== 'sDmPol') return;
    try { const r = await request('dmPolicy', { policy: e.target.value }); S.dms = r.dms; changed('dms'); toast(`Dir schreiben dürfen jetzt: ${POLICY_LABEL[r.dms.policy]}.`, 'ok'); } catch (err) { toast(err.message, 'err'); }
  });
  el.querySelector('#setForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = { email: el.querySelector('#sMail').value.trim(), notify: {} };
    const aid = el.querySelector('#sAid')?.value;
    if (aid && aid !== normPrefs(p.notifyPrefs).aid) body.notifyPrefs = { ...normPrefs(p.notifyPrefs), aid };   // Lesehilfe (notifycore.js aidOn)
    for (const c of el.querySelectorAll('[data-notify]')) body.notify[c.dataset.notify] = c.checked;
    const np = el.querySelector('#sNew').value;
    if (np) {
      if (np.length < 8) { el.querySelector('#setErr').textContent = 'Neues Passwort: mindestens 8 Zeichen.'; return; }
      body.password = np; body.oldPassword = el.querySelector('#sOld').value;
      body.revokeKeys = el.querySelector('#sRevokeKeys').checked;
    }
    try {
      const r = await api('/api/me', { method: 'PUT', body });
      if (r.token) setToken(r.token);
      S.profile = { ...S.profile, ...r.profile }; changed('profile');
      toast(np ? `Gespeichert – Passwort geändert, andere Sitzungen wurden abgemeldet${r.revokedKeys ? `, ${r.revokedKeys === 1 ? 'ein KI-Schlüssel' : `${r.revokedKeys} KI-Schlüssel`} widerrufen` : ''}.` : 'Einstellungen gespeichert.', 'ok');
      close();
    } catch (ex) { el.querySelector('#setErr').textContent = ex.message; }
  });
}

/** novice-Flag am Server setzen (Tutorial beendet/übersprungen) */
export async function setNovice(v) {
  if (!getToken()) return;
  try { const r = await api('/api/me', { method: 'PUT', body: { novice: v }, feedback: false }); S.profile = { ...S.profile, ...r.profile }; changed('profile'); } catch { /* egal */ }
}
