// Versionsanzeige, „Was ist neu?“ und Update-Erkennung.
// – Die Versionsnummer steht im Menü; ein Klick öffnet das Änderungsprotokoll.
// – Nach einem Update zeigt das Spiel einmalig „Was ist neu?“.
// – Startet der Server neu (Update), verbindet sich der Client selbst wieder; läuft danach eine neue Version,
//   lädt die Seite neu (sofort, wenn gerade nichts eingegeben wird – sonst nach Rückfrage).
import { art } from './art.js';
import { api, on } from './net.js';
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
      const seen = store.get();
      // Neue Spieler bekommen nicht gleich das ganze Protokoll; wer schon gespielt hat, sieht einmal „Was ist neu?“
      if (seen && cmp(v.version, seen) > 0) setTimeout(() => showChangelog({ since: seen, title: `Neu in Version ${v.version}` }), 1200);
      store.set(v.version);
      if (m.maintenance) showMaintenance(m.maintenance);
      return;
    }
    if (v.build !== loaded) onNewVersion(v);
    else if (m.maintenance) showMaintenance(m.maintenance);
    else hideBanner();
  });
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
