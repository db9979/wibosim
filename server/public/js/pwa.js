// Team App: WiBoSim als App – Service Worker anmelden, Web Push auf diesem Gerät ein-/ausschalten (Abschnitt „Auf
// diesem Gerät“ unter Einstellungen → Benachrichtigungen), Hinweis „Zum Home-Bildschirm“ für iPhone/iPad, Knopf
// „Als App installieren“ (Android/Chrome), Sprung aus einer Benachrichtigung in den passenden Bereich und die Zahl
// ungelesener Meldungen am App-Symbol. Eigenständig über index.html geladen.
import { S, loggedIn } from './state.js';
import { api, getToken } from './net.js';
import { toast, closeAllModals } from './ui.js';
import { esc, store, when } from './util.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { iosInfo, iosPushOk, iosBrowser, deviceState, navTarget, keyBytes } from './pwacore.js';

const nav = typeof navigator !== 'undefined' ? navigator : {};
const ios = iosInfo(nav.userAgent, { platform: nav.platform, maxTouchPoints: nav.maxTouchPoints });
const standalone = () => nav.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: minimal-ui)').matches;
const env = { sw: 'serviceWorker' in nav, push: typeof window !== 'undefined' && 'PushManager' in window, notif: typeof window !== 'undefined' && 'Notification' in window };

let reg = null;            // ServiceWorkerRegistration
let sub = null;            // PushSubscription dieses Geräts
let srv = null;            // {key, enabled}
let mine = null;           // {enabled, devices, max}
let busy = false;
let installEvt = null;     // beforeinstallprompt (Android/Chrome/Edge)
let msg = '';              // letzte Rückmeldung im Abschnitt

// ---------------------------------------------------------------- Service Worker
async function registerSw() {
  if (!env.sw || !window.isSecureContext) return;
  try {
    reg = await nav.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    reg.update?.().catch(() => {});
    if (env.push) sub = await reg.pushManager.getSubscription();
  } catch (e) { console.warn('[app] Service Worker', e?.message); }
  nav.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'wibo-nav') goTo(e.data.url); });
}

/** Sprung aus einer Benachrichtigung: Bereich wechseln bzw. Firmenporträt öffnen (ohne Neuladen) */
export async function goTo(url) {
  const t = navTarget(url, location.origin);
  if (!t) return;
  if (t.symbol) { const m = await import('./portrait.js'); m.openPortrait(t.symbol); return; }
  if (t.rm) { document.dispatchEvent(new CustomEvent('wibo:rmopen')); return; }   // Bestätigungsliste (rmhint.js)
  if (t.dm) {            // private Nachricht: Posteingang → Nachrichten → Unterhaltung (wartet kurz, bis die Liste da ist)
    for (let i = 0; i < 25 && !S.dms; i++) await new Promise((r) => setTimeout(r, 200));
    const m = await import('./inbox.js');
    m.openDmWith(t.dm, view);
    return;
  }
  view(t.view, t.area ? { area: t.area } : {});
}

/** Bereich wechseln – gleiche Navigation wie die Menüknöpfe (app.js) */
function view(v, o = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.hidden = true;
  b.dataset.act = 'view';
  b.dataset.view = v;
  if (o.area) b.dataset.area = o.area;   // Meine Firma: Bereich
  document.body.append(b);
  b.click();
  b.remove();
}

// ---------------------------------------------------------------- Abo
let permQ = null;          // Permissions-API (manche Browser melden Notification.permission verzögert bzw. abweichend)
const perm = () => (!env.notif ? null : Notification.permission === 'granted' || permQ === 'granted' ? 'granted' : Notification.permission);
async function queryPerm() {
  try { const q = await nav.permissions?.query({ name: 'notifications' }); if (q) { permQ = q.state; q.onchange = () => { permQ = q.state; redraw(); }; } } catch { /* egal */ }
}
const myId = () => store.get('pushId', null);
const state = () => deviceState({ ios, standalone: standalone(), ...env, perm: perm(), subscribed: !!sub && !!mine?.devices?.some((d) => d.id === myId()), server: srv?.enabled !== false });

async function loadServer() {
  try { srv = await api('/api/push/key', { auth: false }); } catch { srv = null; }
  if (loggedIn()) { try { mine = await api('/api/push/mine'); } catch { mine = null; } }
}

/**
 * Erneuerungs-Geheimnis des Abos in IndexedDB (dort liest es der Service Worker bei pushsubscriptionchange; localStorage
 * erreicht er nicht). op: 'get' | 'put' | 'del'
 */
export function renewSecret(op, val) {
  return new Promise((done) => {
    try {
      const rq = indexedDB.open('wibo-push', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
      rq.onerror = () => done(null);
      rq.onsuccess = () => {
        const db = rq.result, tx = db.transaction('kv', op === 'get' ? 'readonly' : 'readwrite'), st = tx.objectStore('kv');
        const q = op === 'get' ? st.get('renew') : op === 'del' ? st.delete('renew') : st.put(String(val), 'renew');
        q.onsuccess = () => done(q.result ?? null);
        q.onerror = () => done(null);
        tx.oncomplete = () => db.close();
      };
    } catch { done(null); }
  });
}

/** Abo beim Server melden (nach dem Einschalten, nach dem Anmelden, bei neuem Server-Schlüssel) */
async function report(s) {
  const r = await api('/api/push/subscribe', { method: 'POST', body: { subscription: s.toJSON() }, feedback: false });
  if (r.renew) { await renewSecret('put', r.renew); store.set('pushRenew', true); }
  delete r.renew;
  store.set('pushId', r.id);
  store.set('pushKey', srv?.key ?? null);
  store.set('webpush', true);
  mine = r;
}

async function enable() {
  if (!env.notif) return;
  // Erst die Erlaubnis – direkt im Tipp (iOS verlangt die Geste), noch vor jedem Netzwerkzugriff
  const p = await Notification.requestPermission();
  permQ = p;
  if (p !== 'granted') { msg = p === 'denied' ? 'Benachrichtigungen wurden abgelehnt.' : 'Keine Erlaubnis erteilt.'; return; }
  if (!reg) await registerSw();
  if (!reg) throw new Error('Service Worker konnte nicht gestartet werden');
  if (!srv?.key) await loadServer();
  if (!srv?.key) throw new Error('Server nicht erreichbar');
  sub = await reg.pushManager.getSubscription();
  if (sub && store.get('pushKey', null) && store.get('pushKey', null) !== srv.key) { await sub.unsubscribe().catch(() => {}); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(srv.key) });
  await report(sub);
  msg = 'Push ist auf diesem Gerät eingeschaltet.';
}

async function disable() {
  const s = sub ?? (await reg?.pushManager.getSubscription());
  if (s) {
    try { mine = await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: s.endpoint }, feedback: false }); } catch { /* trotzdem lokal abmelden */ }
    await s.unsubscribe().catch(() => {});
  }
  sub = null;
  store.del('pushId');
  store.del('webpush');
  store.del('pushRenew');
  await renewSecret('del');
  msg = 'Push ist auf diesem Gerät aus.';
}

/** Nach dem Anmelden / beim Start: Abo da, aber dem Server unbekannt oder alter Schlüssel → neu melden */
async function sync() {
  if (!loggedIn() || !reg || !env.push || perm() !== 'granted') return;
  sub = await reg.pushManager.getSubscription();
  if (!sub) { store.del('webpush'); return; }
  if (!srv) await loadServer();
  if (!srv?.enabled) return;
  const keyChanged = store.get('pushKey', null) && srv.key && store.get('pushKey', null) !== srv.key;
  if (keyChanged) { await sub.unsubscribe().catch(() => {}); sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(srv.key) }); }
  // neu melden: neuer Schlüssel, dem Server unbekannt oder noch ohne Erneuerungs-Geheimnis (Abo aus älterer Version)
  if (keyChanged || !mine?.devices?.some((d) => d.id === myId()) || !store.get('pushRenew', false)) await report(sub).catch(() => {});
  else store.set('webpush', true);
}

// ---------------------------------------------------------------- Abschnitt „Auf diesem Gerät“
const SHARE_SVG = '<svg class="ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M8 9H6.5A1.5 1.5 0 0 0 5 10.5v9A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 17.5 9H16M12 15V3M8.5 6.5 12 3l3.5 3.5"/></svg>';
const ADD_SVG = '<svg class="ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.5v7M8.5 12h7"/></svg>';

/** Schrittfolge „Zum Home-Bildschirm“ (iPhone/iPad) */
export function iosSteps() {
  const br = iosBrowser(nav.userAgent);
  return `<ol class="pwa-steps">
    <li>${SHARE_SVG}<span>Tippe in ${esc(br)} auf <b>Teilen</b> (Quadrat mit Pfeil nach oben${ios?.ipad ? ', oben rechts' : ', unten in der Leiste'}).</span></li>
    <li>${ADD_SVG}<span>Wähle <b>Zum Home-Bildschirm</b> (ggf. in der Liste nach unten scrollen) und tippe auf <b>Hinzufügen</b>.</span></li>
    <li>${icon('phone', { size: 18 })}<span>Öffne WiBoSim über das neue Symbol und schalte hier <b>Push auf diesem Gerät</b> ein.</span></li></ol>`;
}

function devicesHtml() {
  const list = mine?.devices ?? [];
  if (!list.length || (list.length === 1 && list[0].id === myId() && sub)) return '';   // nur dieses Gerät: steht schon oben
  return `<details class="pwa-devs"><summary>Push ist auf ${list.length === 1 ? 'einem Gerät' : `${list.length} Geräten`} eingeschaltet</summary><ul>
    ${list.map((d) => `<li><span>${icon('phone', { size: 15 })} <b>${esc(d.label)}</b>${d.id === myId() && sub ? ' <span class="badge-s earn">dieses Gerät</span>' : ''}
      <small class="muted">seit ${esc(when(d.created))}${d.lastOk ? ` · zuletzt zugestellt ${esc(when(d.lastOk))}` : ''}</small></span>
      <button type="button" class="btn ghost small" data-pwa="remove" data-id="${esc(d.id)}" aria-label="Push für ${esc(d.label)} entfernen">Entfernen</button></li>`).join('')}</ul></details>`;
}

/** HTML des Abschnitts (für notifyprefs.js); lädt den Stand nach und zeichnet sich dann selbst neu */
export function pushDeviceHtml() {
  if (!loggedIn()) return '';
  if (!srv && !busy) queueMicrotask(refresh);
  return `<section class="pwa-dev" id="pwaDev" aria-labelledby="pwaDevH" aria-live="polite">${deviceBody()}</section>`;
}

function deviceBody() {
  const st = state();
  const head = `<h3 class="pwa-h" id="pwaDevH">${icon('phone', { size: 16 })} Auf diesem Gerät</h3>`;
  const dis = busy ? 'disabled aria-busy="true"' : '';
  const install = installEvt && !standalone() ? `<button type="button" class="btn ghost small" data-pwa="install">${icon('plus', { size: 15 })} Als App installieren</button>` : '';
  const note = msg ? `<p class="small pwa-msg">${esc(msg)}</p>` : '';
  let body = '';
  if (st === 'server-off') body = '<p class="small muted">Push-Benachrichtigungen sind auf diesem Server abgeschaltet.</p>';
  else if (st === 'ios-old') body = `<p class="small">Push gibt es auf dem iPhone und iPad erst ab <b>iOS 16.4</b> – und nur, wenn WiBoSim als App auf dem Home-Bildschirm liegt. Als App ablegen geht trotzdem:</p>${iosSteps()}`;
  else if (st === 'ios-install') body = `<p class="small">Auf dem iPhone und iPad kommen Push-Benachrichtigungen nur, wenn WiBoSim <b>als App auf dem Home-Bildschirm</b> liegt (ab iOS 16.4). So geht’s:</p>${iosSteps()}`;
  else if (st === 'unsupported') body = `<p class="small muted">Dieser Browser kann keine Push-Benachrichtigungen empfangen, wenn WiBoSim geschlossen ist.${env.notif ? ' Solange der Tab offen ist, kommen Hinweise trotzdem.' : ''}</p>${env.notif && perm() !== 'granted' ? '<button type="button" class="btn ghost small" data-npact="push">Hinweise im offenen Tab erlauben</button>' : ''}`;
  else if (st === 'denied') body = '<p class="small">Benachrichtigungen sind für WiBoSim <b>blockiert</b>. Erlaube sie in den Website- bzw. App-Einstellungen des Geräts (iPhone: Einstellungen → Mitteilungen → WiBoSim) und lade die Seite neu.</p>';
  else if (st === 'off') body = `<p class="small">Bekomme Kursalarme, Battle-Einladungen und andere Hinweise als Benachrichtigung – auch wenn WiBoSim geschlossen ist. Welche Themen per Push kommen, stellst du oben in der Spalte <b>Push</b> ein.</p>
    <div class="pwa-acts"><button type="button" class="btn" data-pwa="on" ${dis}>${icon('bell', { size: 16 })} Push auf diesem Gerät aktivieren</button>${install}</div>`;
  else {
    const d = mine?.devices?.find((x) => x.id === myId());
    body = `<p class="pwa-on">${icon('check-circle', { size: 18 })}<span><b>Push ist auf diesem Gerät aktiv</b>${d ? ` <small class="muted">(${esc(d.label)})</small>` : ''}<small class="muted block">Gepusht wird nur, wenn WiBoSim nirgends offen im Vordergrund ist – sonst siehst du den Hinweis im Spiel.</small></span></p>
      <div class="pwa-acts"><button type="button" class="btn ghost small" data-pwa="test" ${dis}>${icon('bell', { size: 15 })} Test-Push senden</button>
      <button type="button" class="btn ghost small" data-pwa="off" ${dis}>Deaktivieren</button>${install}</div>`;
  }
  const extra = st === 'ios-install' || st === 'ios-old' || st === 'server-off' ? '' : (st !== 'off' && st !== 'on' && install ? `<div class="pwa-acts">${install}</div>` : '');
  const guide = '<p class="small muted pwa-guide"><button type="button" class="linkish" data-pwa="guide">Anleitung: WiBoSim als App</button></p>';
  return `${head}${body}${extra}${note}${devicesHtml()}${guide}`;
}

function redraw() { const el = document.getElementById('pwaDev'); if (el) el.innerHTML = deviceBody(); }
async function refresh() { busy = true; await loadServer(); busy = false; redraw(); }

async function act(a, el) {
  if (busy && a !== 'guide') return;
  if (a === 'guide') { closeAllModals(); if (hintEl) closeHint(); const h = await import('./help.js'); h.openBook('app'); return; }
  if (a === 'install') { await promptInstall(); redraw(); return; }
  busy = true; msg = ''; redraw();
  try {
    if (a === 'on') await enable();
    else if (a === 'off') await disable();
    else if (a === 'test') { const r = await api('/api/push/test', { method: 'POST', body: { id: myId() }, feedback: false }); mine = r; msg = r.sent ? 'Test-Push ist unterwegs – er erscheint gleich als Benachrichtigung.' : 'Test-Push konnte nicht zugestellt werden.'; }
    else if (a === 'remove') {
      const id = el.dataset.id;
      mine = await api('/api/push/unsubscribe', { method: 'POST', body: { id }, feedback: false });
      if (id === myId()) { await sub?.unsubscribe().catch(() => {}); sub = null; store.del('pushId'); store.del('webpush'); store.del('pushRenew'); renewSecret('del'); }
    }
  } catch (e) { msg = e.message || 'Das hat nicht geklappt.'; }
  busy = false;
  redraw();
}

// ---------------------------------------------------------------- Installieren (Android/Chrome/Edge) und Hinweis für iOS
async function promptInstall() {
  if (!installEvt) return;
  const e = installEvt;
  installEvt = null;
  try { e.prompt(); const r = await e.userChoice; if (r?.outcome === 'accepted') toast('WiBoSim wird als App installiert.', 'ok', { ms: 4000 }); } catch { /* egal */ }
}

let hintEl = null;
function closeHint() { hintEl?.remove(); hintEl = null; document.body.classList.remove('pwa-hint-on'); store.set('pwaHintDone', true); }
/** Einmaliger Hinweis (schließbar): iPhone/iPad in Safari → „Zum Home-Bildschirm“; Android/Chrome → „Als App installieren“ */
export function showAppHint(kind) {
  if (hintEl || store.get('pwaHintDone', false)) return;
  const iosK = kind === 'ios';
  hintEl = document.createElement('aside');
  hintEl.className = 'pwa-hint';
  hintEl.setAttribute('role', 'dialog');
  hintEl.setAttribute('aria-labelledby', 'pwaHintT');
  hintEl.innerHTML = `${art('rocket', { cls: 'pwa-hint-art' })}<div class="pwa-hint-b"><b id="pwaHintT">WiBoSim als App</b>
    ${iosK ? `<p class="small">Leg WiBoSim auf den Home-Bildschirm: startet wie eine App, ohne Adressleiste${iosPushOk(ios) ? ' – und nur so bekommst du Push-Benachrichtigungen' : ''}.</p>${iosSteps()}`
    : '<p class="small">Installiere WiBoSim als App: eigenes Symbol, eigenes Fenster und Push-Benachrichtigungen, auch wenn der Browser zu ist.</p><div class="pwa-acts"><button type="button" class="btn small" data-pwa="install">Als App installieren</button></div>'}
    <p class="small muted">Die Anleitung findest du jederzeit unter Einstellungen → Benachrichtigungen.</p></div>
    <button type="button" class="toast-x pwa-hint-x" aria-label="Hinweis schließen">${icon('close', { size: 16 })}</button>`;
  hintEl.querySelector('.pwa-hint-x').addEventListener('click', closeHint);
  hintEl.addEventListener('click', (e) => { if (e.target.closest('[data-pwa="install"]')) closeHint(); });
  document.body.append(hintEl);
  document.body.classList.add('pwa-hint-on');
}

// ---------------------------------------------------------------- Zahl ungelesener Meldungen am App-Symbol
let badgeN = -1;
function badge() {
  if (!('setAppBadge' in nav)) return;
  const n = loggedIn() ? (S.inbox?.unread ?? 0) + (S.dms?.unread ?? 0) : 0;
  if (n === badgeN) return;
  badgeN = n;
  (n > 0 ? nav.setAppBadge(n) : nav.clearAppBadge()).catch(() => {});
}

// ---------------------------------------------------------------- Start
function init() {
  if (standalone()) document.documentElement.classList.add('pwa-standalone');
  queryPerm().then(registerSw).then(() => { if (loggedIn()) sync().catch(() => {}); });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; redraw(); });
  window.addEventListener('appinstalled', () => { installEvt = null; redraw(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pwa]');
    if (b) { e.preventDefault(); act(b.dataset.pwa, b); return; }
  });
  // Abmelden: dieses Gerät vorher vom Konto lösen (sonst kämen dessen Pushes weiter hier an)
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-act="logout"]') || !sub || !getToken()) return;
    try { fetch('/api/push/unsubscribe', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', authorization: `Bearer ${getToken()}` }, body: JSON.stringify({ endpoint: sub.endpoint }) }); } catch { /* egal */ }
    store.del('pushId'); store.del('webpush'); store.del('pushRenew'); renewSecret('del');
  }, true);
  let wasIn = false, n = 0, hinted = false;
  // Start aus einer Benachrichtigung (App war geschlossen): Ziel aus der Adresse nach dem Anmelden anspringen
  const startUrl = location.href;
  // nur Unterhaltungen: Bereiche (#depot …) öffnet app.js selbst, das Firmenporträt portrait.js – ein zweiter Sprung
  // würde sonst ein inzwischen geöffnetes Fenster wieder schließen
  let startAt = navTarget(startUrl, location.origin);
  if (!startAt?.dm) startAt = null;
  setInterval(() => {
    n++;
    badge();
    const isIn = loggedIn();
    if (isIn && !wasIn) { mine = null; srv = null; sync().catch(() => {}); }
    if (isIn && startAt) { startAt = null; goTo(startUrl).catch(() => {}); }
    wasIn = isIn;
    // einmaliger Hinweis, sobald angemeldet und nichts anderes im Weg ist
    if (isIn && !hinted && n >= 15 && !document.querySelector('.modal-bg, .tour, #splash, .pwa-hint') && !document.body.classList.contains('prt-open')) {
      hinted = true;
      if (ios && !standalone()) showAppHint('ios');
      else if (installEvt && !standalone()) showAppHint('install');
    }
  }, 2000);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') init();
