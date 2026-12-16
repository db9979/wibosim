// Hinweis im Spiel auf Vorschläge vom reMarkable (Rückkanal): Symbol mit Zahl im Kopf neben der Glocke (nur gekoppelt und
// mit offenen Vorschlägen), Einblendung unten rechts bei einem neuen Stapel (bleibt bis „Jetzt prüfen“ oder „Später“, je
// Stapel nur einmal – auch nach Neuladen), Seitenleiste mit der Bestätigungsliste über der aktuellen Seite (am Handy
// ganzer Bildschirm) und Ziel des Eintrags in „Mein Tag“.
// Daten: Eintrag „rm-vorschlaege“ in „Mein Tag“ (Nachricht „todo“ über den WebSocket, Server src/remarkable/hinweis.js);
// ohne Verbindung fragt das Modul GET /api/remarkable/hinweis jede Minute ab. Bestätigen und Verwerfen wie im Dialog
// „Vom reMarkable“ (rmback.js: proposalHtml, proposalAct).
import { S, sub, loggedIn } from './state.js';
import { api, conn } from './net.js';
import { openModal } from './ui.js';
import { esc, $, store, setText } from './util.js';
import { icon } from './icons.js';
import { registerTodoAct } from './today.js';
import { proposalHtml, proposalAct, openRmBack } from './rmback.js';
import { hintOf, badgeLabel, badgeNum, wantToast, toastHtml, drawerHeadHtml } from './rmhintcore.js';

const OPEN = new Set(['offen', 'unklar']);
/** Push oder geteilter Link: /#vom-remarkable öffnet die Liste, sobald der Spieler angemeldet ist */
let startOpen = typeof location !== 'undefined' && location.hash === '#vom-remarkable';
let fallback = null;   // Stand aus der Rückfall-Abfrage (ohne WebSocket)
let local = null;      // Zahl nach einer Entscheidung, bis „Mein Tag“ nachzieht ({n, at})
let drawer = null;

const pid = () => S.profile?.id ?? '';
const seenOf = () => Number(store.get('rmSeen', {})?.[pid()] ?? 0) || 0;
function markSeen(batch) {
  if (!pid() || !(batch > 0)) return;
  const m = store.get('rmSeen', {}) ?? {};
  if ((Number(m[pid()]) || 0) >= batch) return;
  m[pid()] = batch;
  const keys = Object.keys(m);
  if (keys.length > 8) delete m[keys[0]];
  store.set('rmSeen', m);
}

/** aktueller Hinweis: „Mein Tag“, ohne Verbindung die Rückfall-Abfrage, kurz nach einer Entscheidung die neue Zahl */
function current() {
  if (!loggedIn()) return null;
  let h = conn.state !== 'open' && fallback ? (fallback.n > 0 ? fallback : null) : hintOf(S.todo);
  if (local && Date.now() - local.at < 15_000) h = local.n > 0 ? { ...(h ?? { batch: 0, batchN: 0, kinds: {}, moved: [], text: '' }), n: local.n } : null;
  return h;
}

// ================================================================ Symbol im Kopf
function paintBadge(h) {
  const btn = $('#rmHintBtn');
  if (!btn) return;
  btn.hidden = !h?.n;
  if (!h?.n) return;
  setText($('#rmHintN'), badgeNum(h.n));
  btn.setAttribute('aria-label', badgeLabel(h.n));
  btn.title = badgeLabel(h.n);
  btn.setAttribute('aria-expanded', String(!!drawer));
}

// ================================================================ Einblendung unten rechts
function hideToast() {
  $('#rmHintToast')?.remove();
  document.body.classList.remove('rmh-on');
}
function showToast(h) {
  let el = $('#rmHintToast');
  if (el && Number(el.dataset.batch) === h.batch && Number(el.dataset.n) === h.n) return;
  if (!el) {
    el = document.createElement('div');
    el.id = 'rmHintToast';
    el.className = 'rmh-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-label', 'Neue Vorschläge vom reMarkable');
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rmh]');
      if (!b) return;
      const batch = Number(el.dataset.batch);
      markSeen(batch);
      hideToast();
      if (b.dataset.rmh === 'jetzt') openRmDrawer();
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); markSeen(Number(el.dataset.batch)); hideToast(); } });
    document.body.append(el);
  }
  el.dataset.batch = String(h.batch);
  el.dataset.n = String(h.n);
  el.classList.toggle('rmh-moved', !!h.moved?.length);
  el.innerHTML = toastHtml(h);
  document.body.classList.add('rmh-on');
  document.documentElement.style.setProperty('--rmh-h', `${el.offsetHeight || 140}px`);
}

function paint() {
  const h = current();
  paintBadge(h);
  if (!h || drawer) { if (!h) hideToast(); return; }
  if (wantToast(h, seenOf())) showToast(h);
  else hideToast();
}

// ================================================================ Seitenleiste mit der Bestätigungsliste
function listHtml(st, since) {
  if (!st) return '<p class="muted small">Lade …</p>';
  if (!st.paired) return `<p class="small">${icon('lock')} Erst unter Profil &amp; Einstellungen → „reMarkable koppeln“ dein Gerät verbinden.</p>`;
  const open = st.proposals.filter((p) => OPEN.has(p.status) && p.live);
  const just = st.proposals.filter((p) => !(OPEN.has(p.status) && p.live) && (p.decided ?? p.updated ?? 0) >= since).slice(0, 10);
  return `${drawerHeadHtml(st)}
    ${open.length ? `<ul class="rmb-list" role="list" aria-label="Offene Vorschläge">${open.map(proposalHtml).join('')}</ul>` : `<p class="rmh-d-empty">${icon('check-circle', { size: 18 })} Keine offenen Vorschläge mehr.</p>`}
    ${just.length ? `<h3 class="rmh-d-h">Gerade entschieden</h3><ul class="rmb-list" role="list">${just.map(proposalHtml).join('')}</ul>` : ''}`;
}

/** Bestätigungsliste als Seitenleiste öffnen (Escape, Schließen-Knopf und „Zurück“ schließen; Fokus kehrt zurück) */
export async function openRmDrawer() {
  if (drawer) { drawer.el.focus(); return; }
  const h = current();
  if (h) markSeen(h.batch);
  hideToast();
  let st = null, since = 0;
  const m = openModal(`<div class="rmh-d"><h2>${icon('reader')} Vom reMarkable</h2><div class="rmh-d-body" aria-live="polite"><p class="muted small">Lade …</p></div>
    <div class="rmh-d-foot"><button type="button" class="linkish" data-rmh="voll">Formulare, Abholen und Tagebuch</button></div></div>`,
  { cls: 'rmh-drawer', label: 'Vom reMarkable: Vorschläge bestätigen', onClose: () => { drawer = null; paint(); } });
  m.el.parentElement?.classList.add('rmh-bg');
  drawer = m;
  paintBadge(current());
  const body = m.el.querySelector('.rmh-d-body');
  const draw = () => {
    if (!body.isConnected) return;
    const had = body.contains(document.activeElement) ? document.activeElement.closest('.rmb-prop')?.dataset.id ?? null : null;
    body.innerHTML = listHtml(st, since);
    if (had !== null || document.activeElement === document.body) {
      // die bearbeitete Karte ist weg: Fokus auf den nächsten offenen Vorschlag, sonst auf die Liste
      const next = body.querySelector('.rmb-prop [data-rmb="ok"]:not([disabled])') ?? body.querySelector('[data-rmb]') ?? m.el;
      next.focus({ preventScroll: false });
    }
  };
  m.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rmb], [data-rmh]');
    if (!b) return;
    if (b.dataset.rmh === 'voll') { m.close(); openRmBack('vorschlaege'); return; }
    const ns = await proposalAct(b.dataset.rmb, b, b.closest('.rmb-prop'), st);
    if (ns) { st = ns; draw(); }
  });
  try {
    st = await api('/api/remarkable/vorschlaege', { feedback: false });
    since = st.now ?? 0;
  } catch (e) { if (body.isConnected) body.innerHTML = `<p class="err-line">${esc(e.message)}</p>`; return; }
  draw();
}

// ================================================================ Start
export function initRmHint() {
  const btn = $('#rmHintBtn');
  if (btn && !btn.querySelector('svg')) btn.insertAdjacentHTML('afterbegin', icon('reader', { size: 20 }));
  btn?.addEventListener('click', () => openRmDrawer());
  registerTodoAct('rmback', () => openRmDrawer());
  sub('todo profile', () => {
    local = null;
    paint();
    if (startOpen && loggedIn() && S.todo) { startOpen = false; openRmDrawer(); }
  });
  document.addEventListener('wibo:rmback', (e) => { local = { n: Number(e.detail?.openCount) || 0, at: Date.now() }; paintBadge(current()); });
  document.addEventListener('wibo:rmopen', () => { if (loggedIn()) openRmDrawer(); else startOpen = true; });
  // Rückfall ohne WebSocket: jede Minute die schmale Abfrage (nur sichtbarer Tab, nur angemeldet)
  setInterval(async () => {
    if (!loggedIn() || conn.state === 'open' || document.visibilityState !== 'visible') return;
    try { fallback = await api('/api/remarkable/hinweis', { feedback: false }); paint(); } catch { /* später wieder */ }
  }, 60_000);
}
