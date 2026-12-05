// Versionsanzeige, „Was ist neu?“ und Update-Erkennung.
// – Die Versionsnummer steht im Menü; ein Klick öffnet das Änderungsprotokoll.
// – Nach einem Update zeigt das Spiel einmalig „Was ist neu?“: gebündelt alle Neuerungen seit dem letzten Besuch
//   des Spielers (Server: whatsnew.js, Maßstab ist die zuletzt gesehene Version des Kontos), höchstens 8 Punkte sichtbar.
// – Hinweis vor einem geplanten Update („Kurzes Update um 03:00“, updgate.js) und Kennzeichen „TESTINSTANZ“.
// – Startet der Server neu (Update), verbindet sich der Client selbst wieder; läuft danach eine neue Version,
//   lädt die Seite neu (sofort, wenn gerade nichts eingegeben wird – sonst nach Rückfrage).
import { art } from './art.js';
import { api, on, getToken } from './net.js';
import { S, sub } from './state.js';
import { openModal, toast } from './ui.js';
import { esc } from './util.js';
import { supportButton, supportNote } from './support.js';

const SEEN_KEY = 'wibo.seenVersion';
let loaded = null;      // Build, mit dem diese Seite geladen wurde
let loadedVersion = null; // Versionsnummer dazu
let current = null;     // zuletzt gemeldete Version des Servers
let banner = null;
let reloadTimer = null;

const store = {
  get: () => { try { return localStorage.getItem(SEEN_KEY); } catch { return null; } },
  set: (v) => { try { localStorage.setItem(SEEN_KEY, v); } catch { /* egal */ } },
};
// Version, die dieser Browser beim letzten Besuch gesehen hat – gelesen, bevor „hello“ sie überschreibt
// (Rückfall für Konten, die noch keine gesehene Version auf dem Server haben)
const prevLocal = store.get();

const TYPE_LABEL = { neu: 'Neu', besser: 'Verbessert', fix: 'Behoben' };
const dateDe = (d) => { const [y, m, t] = String(d).split('-'); return t ? `${t}.${m}.${y}` : esc(d); };

/** Änderungsprotokoll anzeigen; highlight = ab welcher Version „neu für dich“ markiert wird */
export async function showChangelog({ since = null, title = 'Was ist neu?' } = {}) {
  let data;
  try { data = await api('/api/changelog', { auth: false }); } catch (e) { toast(e.message, 'err'); return; }
  const v = data.version;
  const newer = (ver) => since && cmp(ver, since) > 0;
  const html = `<div class="dlg-head">${art('sparkles', { cls: 'dlg-head-art' })}<h2>${esc(title)}</h2></div>
    <p class="muted small">Du spielst WiBoSim <b>${esc(v.version)}</b>${v.build && v.build !== 'dev' ? ` · Build ${esc(v.build)}` : ''}${v.builtAt ? ` · gebaut ${esc(new Date(v.builtAt).toLocaleString('de-DE'))}` : ''}.</p>
    ${supportNote()}
    <div class="changelog">${data.changelog.map((e) => `<section class="cl-entry${newer(e.version) ? ' cl-new' : ''}">
      <h3 class="h4">Version ${esc(e.version)} <span class="muted small">· ${dateDe(e.date)}</span>${newer(e.version) ? ' <span class="chip new">neu für dich</span>' : ''}</h3>
      <p class="cl-title">${esc(e.title)}</p>
      <ul>${e.items.map((i) => `<li><span class="cl-type cl-${esc(i.type)}">${esc(TYPE_LABEL[i.type] ?? i.type)}</span> ${esc(i.text)}</li>`).join('')}</ul>
    </section>`).join('')}</div>`;
  openModal(html, { label: 'Änderungsprotokoll', wide: true });
}

/** Versionsvergleich „1.2.3“ */
function cmp(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}

/** Versionsknopf in ein Element einsetzen (z. B. unten im Menü) */
export function mountVersion(el) {
  if (!el) return;
  el.innerHTML = `${supportButton('Unterstützen')}<button type="button" class="ver-btn" data-act="changelog" title="Änderungsprotokoll anzeigen">${current ? `v${esc(current.version)}` : 'Version'}</button>`;
}
function refreshButtons() { for (const b of document.querySelectorAll('.ver-btn')) b.textContent = current ? `v${current.version}` : 'Version'; }

function typingNow() {
  const a = document.activeElement;
  return !!a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) && String(a.value ?? '').length > 0;
}

function showBanner(html, kind = 'info') {
  if (!banner) {
    banner = document.createElement('div');
    banner.className = 'update-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    document.body.append(banner);
    banner.addEventListener('click', (e) => {
      const b = e.target.closest('[data-upd]');
      if (!b) return;
      if (b.dataset.upd === 'reload') location.reload();
      else if (b.dataset.upd === 'hide') hideBanner();
      else if (b.dataset.upd === 'later') { clearTimeout(reloadTimer); hideBanner(); toast('Bitte lade die Seite bald neu – sonst können Funktionen fehlen.', 'info', { title: 'Neue Version' }); }
    });
  }
  banner.className = `update-banner ${kind}`;
  banner.innerHTML = html;
  banner.hidden = false;
}
function hideBanner() { if (banner) banner.hidden = true; }
function showMaintenance(mt) { showBanner(`${art('gear', { cls: 'ban-art' })}<span><b>Wartung:</b> ${esc(mt.text ?? 'Der Handel ist kurz pausiert.')}</span>`, 'maintenance'); }

function onNewVersion(v) {
  clearTimeout(reloadTimer);
  const go = () => { if (typingNow()) { reloadTimer = setTimeout(go, 5000); return; } location.reload(); };
  // Gleiche Versionsnummer, aber neuer Build (z. B. Fehlerbehebung): nicht „Neue Version 0.9.0“ melden, die man schon hat
  const head = loadedVersion && v.version === loadedVersion ? '<b>Das Spiel wurde aktualisiert</b> –' : `<b>Neue Version ${esc(v.version)}</b> ist da –`;
  showBanner(`<span>${head} die Seite wird gleich neu geladen.</span>
    <span class="ub-acts"><button type="button" class="btn" data-upd="reload">Jetzt neu laden</button><button type="button" class="btn ghost" data-upd="later">Später</button></span>`, 'new');
  reloadTimer = setTimeout(go, 8000);
}

/** Einmalig aus app.js aufrufen */
export function initVersion() {
  on('hello', (m) => {
    const v = m.version;
    if (!v) return;
    current = v;
    refreshButtons();
    if (!loaded) {
      loaded = v.build;
      loadedVersion = v.version;
      hideBanner();
      // „Was ist neu?“ kommt nach der Anmeldung gebündelt vom Server (checkWhatsNew); neue Spieler sehen es nicht
      store.set(v.version);
      if (v.test) markTestInstance();
      if (m.maintenance) showMaintenance(m.maintenance);
      else if (m.updSoon) showUpdSoon(m.updSoon);
      return;
    }
    if (v.build !== loaded) onNewVersion(v);
    else if (m.maintenance) showMaintenance(m.maintenance);
    else if (m.updSoon) showUpdSoon(m.updSoon);
    else hideBanner();
  });
  // Geplantes Update: Hinweis einige Minuten vorher (at = null: zurückgenommen)
  on('updSoon', (m) => { if (m.at) showUpdSoon(m); else if (banner?.classList.contains('upd-soon')) hideBanner(); });
  sub('profile', () => {
    if (!S.profile) { wnAsked = false; return; }
    if (wnAsked) return;
    wnAsked = true;
    setTimeout(checkWhatsNew, 1500);
  });
  // Admin-Seite (ohne WebSocket): Test-Instanz über /api/version erkennen
  if (!document.getElementById('verNav')) api('/api/version', { auth: false }).then((v) => { if (v?.test) markTestInstance(); }).catch(() => {});
  // Neuaufsetzen der Börse: Wartungshinweis, danach lädt die Seite mit dem neuen Spielstand neu
  on('maintenance', (m) => { if (m.maintenance) showMaintenance(m.maintenance); else if (banner?.classList.contains('maintenance')) hideBanner(); });
  on('reload', (m) => {
    showBanner(`<span><b>${esc(m.text ?? 'Neuer Spielstand')}</b> Die Seite wird neu geladen …</span>`, 'maintenance');
    setTimeout(() => location.reload(), 1500 + Math.random() * 2500);   // nicht alle Clients in derselben Sekunde
  });
  on('restart', (m) => {
    showBanner(`<span>${m.reason === 'update' ? '<b>Der Server wird aktualisiert</b> – gleich geht es weiter …' : '<b>Der Server startet neu</b> – gleich geht es weiter …'}</span>`, 'restart');
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="changelog"]')) { e.preventDefault(); showChangelog(); }
  });
}

// ---------------------------------------------------------------- Team Betrieb 2: Update-Hinweis, Testinstanz, „Was ist neu“ gebündelt
let wnAsked = false;

function showUpdSoon(u) {
  showBanner(`${art('rocket', { cls: 'ban-art' })}<span>${esc(u.text ?? 'Gleich kommt ein kurzes Update.')}</span>
    <span class="ub-acts"><button type="button" class="btn ghost small" data-upd="hide">Verstanden</button></span>`, 'maintenance upd-soon');
}

/** Test-Instanz: deutlich sichtbar im Kopf und im Fenstertitel; Push und Taby sind dort aus (ui.js, taby.js) */
function markTestInstance() {
  const root = document.documentElement;
  if (root.dataset.testInst) return;
  root.dataset.testInst = '1';
  if (!document.title.startsWith('TEST')) document.title = `TEST · ${document.title}`;
  const top = document.querySelector('header.top');
  if (top && !top.querySelector('.test-inst')) top.querySelector('.logo')?.insertAdjacentHTML('afterend', '<span class="test-inst" role="note" title="Kopie des Spielstands zum Ausprobieren – Mails, Push und Taby sind aus. Nichts hier wirkt auf das echte Spiel.">TESTINSTANZ</span>');
}

async function checkWhatsNew() {
  if (!getToken()) return;
  let r;
  try { r = await api('/api/whatsnew', { method: 'POST', body: { local: prevLocal }, feedback: false }); } catch { return; }
  if (r?.show) showWhatsNew(r);
}

const WN_MAX = 8;
const WN_HEAD = { neu: 'Neu', besser: 'Verbessert', fix: 'Behoben' };
/** Höchstens max Punkte sichtbar, ausgewogen über die Gruppen (neu zählt doppelt); liefert je Gruppe die Zahl sichtbarer Punkte */
export function pickVisible(groups, max = WN_MAX) {
  const order = ['neu', 'neu', 'besser', 'fix'];
  const idx = { neu: 0, besser: 0, fix: 0 };
  const len = (g) => groups[g]?.length ?? 0;
  let n = 0;
  while (n < max && order.some((g) => idx[g] < len(g))) {
    for (const g of order) {
      if (n >= max) break;
      if (idx[g] < len(g)) { idx[g]++; n++; }
    }
  }
  return idx;
}

export function whatsNewHtml(r) {
  const vis = pickVisible(r.groups);
  const more = r.total - Object.values(vis).reduce((a, b) => a + b, 0);
  const n = r.versions.length;
  const groups = ['neu', 'besser', 'fix'].filter((g) => r.groups[g]?.length).map((g) => {
    const list = r.groups[g];
    return `<section class="wn-group${vis[g] ? '' : ' wn-more'}" aria-label="${WN_HEAD[g]}">
      <h3 class="wn-h"><span class="cl-type cl-${g}">${WN_HEAD[g]}</span><span class="wn-n">${list.length}</span></h3>
      <ul class="wn-list">${list.map((i, k) => `<li class="${k < vis[g] ? '' : 'wn-more'}"><span class="wn-t">${esc(i.text)}</span></li>`).join('')}</ul></section>`;
  }).join('');
  return `<div class="wn">
    <div class="dlg-head">${art('sparkles', { cls: 'dlg-head-art' })}<div><h2>Neu seit deinem letzten Besuch</h2>
      <p class="muted small wn-sub">Version ${esc(r.since)} → <b>${esc(r.current)}</b> · ${n === 1 ? 'ein Update' : `${n} Updates`}</p></div></div>
    <div class="wn-groups">${groups}</div>
    ${more > 0 ? `<button type="button" class="link-btn wn-all-btn" data-wn="all" aria-expanded="false">Alle ${r.total} Neuerungen anzeigen (${more} weitere)</button>` : ''}
    <div class="dlg-actions"><button type="button" class="btn ghost" data-wn="log">Änderungsprotokoll</button><button type="button" class="btn" data-wn="ok">Weiterspielen</button></div>
  </div>`;
}

function showWhatsNew(r) {
  const { el, close } = openModal(whatsNewHtml(r), { label: 'Neu seit deinem letzten Besuch' });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-wn]');
    if (!b) return;
    if (b.dataset.wn === 'ok') close();
    else if (b.dataset.wn === 'log') { close(); showChangelog({ since: r.since }); }
    else if (b.dataset.wn === 'all') {
      el.querySelector('.wn')?.classList.add('wn-all');
      b.hidden = true;
      el.querySelector('[data-wn="ok"]')?.focus();
    }
  });
}
