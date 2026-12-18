// Team Daten (Client): „Meine Daten“ im Profil (Datenexport, Konto löschen, Link zum Datenschutzhinweis) und die
// sparsame, gebündelte Meldung der Nutzungsstatistik (Ansichten, Reiter, Gerätetyp – höchstens alle paar Minuten).
import { S } from './state.js';
import { getToken, setToken } from './net.js';
import { toast, openModal } from './ui.js';
import { esc } from './util.js';
import { icon } from './icons.js';
import { art } from './art.js';

export const POLICY_URL = '/datenschutz';

/** Link zum Datenschutzhinweis (öffnet in neuem Tab, damit der Spielstand offen bleibt) */
export const policyLink = (label = 'Datenschutzhinweis', cls = '') => `<a class="dat-link ${cls}" href="${POLICY_URL}" target="_blank" rel="noopener">${esc(label)}</a>`;

/** Fieldset für „Profil & Einstellungen“ */
export function privacyFieldsetHtml() {
  return `<fieldset class="dat-fs"><legend>Meine Daten</legend>
    <p class="muted small">Was WiBoSim über dich speichert und wofür, steht im ${policyLink()}. Hier lädst du alles zu deinem Konto herunter oder löschst es.</p>
    <div class="dat-actions">
      <button type="button" class="btn ghost small" data-dat="export">${icon('doc', { size: 16 })} Meine Daten herunterladen (JSON)</button>
      <button type="button" class="btn ghost small danger-t" data-dat="delete">${icon('trash', { size: 16 })} Konto löschen …</button>
    </div>
  </fieldset>`;
}

async function download(url, fallbackName) {
  const r = await fetch(url, { headers: { authorization: `Bearer ${getToken()}` } });
  if (!r.ok) { let j = null; try { j = await r.json(); } catch { /* egal */ } throw new Error(j?.error || `Fehler ${r.status}`); }
  const blob = await r.blob();
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function bindPrivacy(el, closeSettings) {
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-dat]');
    if (!b) return;
    if (b.dataset.dat === 'export') {
      b.disabled = true;
      try { await download('/api/me/export', 'wibosim-daten.json'); toast('Deine Daten wurden heruntergeladen.', 'ok'); } catch (ex) { toast(ex.message, 'err'); } finally { b.disabled = false; }
    } else if (b.dataset.dat === 'delete') { closeSettings?.(); openDeleteDialog(); }
  });
}

/** Bestätigungsdialog „Konto löschen“: Name eintippen + Passwort */
export function openDeleteDialog() {
  const p = S.profile;
  if (!p) return;
  const { el, close } = openModal(`
    <div class="dlg-art">${art('logout', { cls: 'dlg-art-i' })}</div>
    <h2>Konto endgültig löschen?</h2>
    <p>Das lässt sich <b>nicht rückgängig machen</b>. Dabei passiert:</p>
    <ul class="dat-list small">
      <li>Offene Orders werden storniert, laufende Battles beendet (zählen als aufgegeben).</li>
      <li>Du verlässt Clan und Partei; Fondsanteile werden ausgezahlt bzw. aufgelöst.</li>
      <li>Depot, Journal, private Nachrichten, Coach-Notizen, Saisonrückblicke und Zugangsschlüssel werden gelöscht.</li>
      <li>Kommentare und Analysen bleiben stehen, in Ranglisten und Chroniken steht statt deines Namens „(gelöschtes Konto)“.</li>
      <li>Aus den täglichen Sicherungen verschwinden die Daten, sobald diese überschrieben werden.</li>
    </ul>
    <p class="small muted">Tipp: Lade vorher deine Daten herunter (Profil → Meine Daten).</p>
    <form id="datDelForm" novalidate>
      <div class="field"><label for="datDelName">Zur Bestätigung deinen Spielernamen eingeben: <b>${esc(p.name)}</b></label><input id="datDelName" autocomplete="off" autocapitalize="off" spellcheck="false" required></div>
      <div class="field"><label for="datDelPw">Passwort</label><input id="datDelPw" type="password" autocomplete="current-password" required></div>
      <p class="err-line" id="datDelErr" role="alert"></p>
      <div class="dlg-actions">
        <button type="button" class="btn ghost" data-dd="cancel">Abbrechen</button>
        <button type="submit" class="btn dat-danger" id="datDelBtn" disabled>Konto löschen</button>
      </div>
    </form>`, { label: 'Konto löschen' });
  const nameI = el.querySelector('#datDelName'), pwI = el.querySelector('#datDelPw'), btn = el.querySelector('#datDelBtn');
  const upd = () => { btn.disabled = nameI.value.trim() !== p.name || pwI.value.length < 1; };
  nameI.addEventListener('input', upd); pwI.addEventListener('input', upd);
  el.querySelector('[data-dd="cancel"]').addEventListener('click', () => close());
  el.querySelector('#datDelForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      const r = await fetch('/api/me/delete', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${getToken()}` }, body: JSON.stringify({ confirm: nameI.value.trim(), password: pwI.value }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Fehler ${r.status}`);
      setToken(null);
      close();
      toast('Dein Konto wurde gelöscht. Danke fürs Mitspielen!', 'ok', { ms: 6000 });
      setTimeout(() => location.replace('/'), 1800);
    } catch (ex) { el.querySelector('#datDelErr').textContent = ex.message; upd(); }
  });
}

/** Link „Datenschutz“ unten in der Hauptnavigation (Desktop) */
export function mountPrivacyLink(el) {
  if (!el || el.querySelector('.dat-navlink')) return;
  el.insertAdjacentHTML('beforeend', policyLink('Datenschutz', 'dat-navlink'));
}

// ---------------------------------------------------------------- Nutzungsstatistik (gebündelt)
const SEND_EVERY = 10 * 60_000;       // höchstens alle 10 Minuten …
const KEY = /^[a-z0-9_-]{1,24}$/;
let views = {}, tabs = {}, pending = 0, off = false, lastSend = 0, devSent = false;
const device = () => (matchMedia('(pointer: coarse)').matches && matchMedia('(max-width: 1024px)').matches ? 'm' : 'd');

function bump(obj, k) { obj[k] = (obj[k] ?? 0) + 1; pending++; }

function flushUsage(final = false) {
  if (off || !getToken() || (!pending && devSent)) return;
  if (!final && Date.now() - lastSend < SEND_EVERY) return;
  const body = { views, tabs, ...(devSent ? {} : { dev: device() }) };
  views = {}; tabs = {}; pending = 0; lastSend = Date.now();
  // keepalive: kommt auch beim Schließen des Tabs noch an; ohne Rückmeldung an der Oberfläche
  fetch('/api/usage', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', authorization: `Bearer ${getToken()}` }, body: JSON.stringify(body) })
    .then((r) => r.json()).then((j) => { if (j?.off) off = true; else if (j?.ok) devSent = true; }).catch(() => {});
}

/** Ansichtswechsel (data-view am body) und Reiter-Klicks mitzählen – nur Zähler, gesendet gebündelt */
export function initUsage() {
  let last = document.body.dataset.view;
  new MutationObserver(() => {
    const v = document.body.dataset.view;
    if (v && v !== last) { last = v; if (KEY.test(v)) bump(views, v); flushUsage(); }
  }).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('[role="tab"]');
    if (!t || t.getAttribute('aria-selected') === 'true') return;
    // Kennung des Reiters: data-tab bzw. data-k vor dem Rest; data-act (z. B. „firmTab“) ist der Handler für die ganze Leiste
    const ds = t.dataset;
    const raw = ds.tab ?? ds.k ?? Object.entries(ds).find(([k]) => k !== 'act')?.[1] ?? ds.act;
    const id = String(raw ?? '').toLowerCase().replace(/\//g, '-').replace(/[^a-z0-9_-]/g, '').slice(0, 24);
    const v = String(document.body.dataset.view ?? '').slice(0, 24);
    if (id && KEY.test(v)) bump(tabs, `${v}.${id}`);
  }, { capture: true, passive: true });
  // Kachel „Datenschutz“ (Mehr-Ansicht am Handy): Hinweis in neuem Tab
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-act="privacy"]')) { e.preventDefault(); open(POLICY_URL, '_blank', 'noopener'); } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushUsage(true); });
  addEventListener('pagehide', () => flushUsage(true));
  // erste Meldung (Gerätetyp, Startansicht) nach einer Minute, danach höchstens alle 10 Minuten
  setTimeout(() => flushUsage(true), 60_000);
  setInterval(() => flushUsage(), SEND_EVERY);
}
