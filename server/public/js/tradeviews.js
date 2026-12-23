// Handelsansichten (Umschalter oben in „Handel“): Klassisch | Liste | Terminal | Heatmap.
// „Klassisch“ ist die bisherige Seite, unverändert. Die anderen Ansichten liegen in #tvHost und nutzen dieselben
// Bausteine statt eigener Kopien: Das Orderticket (#ticketCard, Prüfung und Senden in trade.js), der Kurschart
// (Zeitraumleiste und Leinwand) und das Orderbuch (#book) werden beim Wechsel an ihren neuen Platz gehängt und beim
// Zurückwechseln wieder an ihren alten. Wo das Ticket nicht fest steht (Terminal, Heatmap, Liste am Handy), öffnet
// „Kaufen“/„Verkaufen“ es als Seitenleiste bzw. am Handy als Blatt von unten.
// Die Wahl gilt je Spieler (localStorage, tvcore.js); Kennzahlen für Woche/Monat/Saison, RSI und Tagesverlauf kommen
// über die Aktion „mstats“, nur solange eine der Ansichten offen ist (höchstens einmal je Minute).
import { S, sub } from './state.js';
import { request } from './net.js';
import { store, esc, $ } from './util.js';
import { selectSymbol, ticketSide } from './trade.js';
import { MODES, MODE_LABEL, readPrefs, writePrefs } from './tvcore.js';
import { createListView } from './tvlist.js';
import { createTermView } from './tvterm.js';
import { createHeatView } from './tvheat.js';

const phone = () => matchMedia('(max-width: 760px)').matches;
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const uid = () => S.profile?.id ?? 'gast';

let prefs = readPrefs(store, uid());
let prefsUid = uid();
document.addEventListener('wibo:heat', () => { prefs = readPrefs(store, uid()); });   // Farbwahl der Karten geändert (heatpref.js)
let peek = false;          // „Details“ aus Liste/Heatmap: kurz die klassische Seite zeigen, Wahl bleibt gespeichert
let cur = 'off';           // gerade gezeigte (wirksame) Ansicht
let dockOpen = false;
let views = {};
let stats = null, statsAt = 0, statsDay = null, statsTimer = 0, statsBusy = false;
const homes = new Map();   // Element → {parent, next}: Platz in der klassischen Seite

/** wirksame Ansicht: 'off' außerhalb von Handel; am Handy zeigt „Handel“ immer die klassische Detailseite */
function effective() {
  if (S.view !== 'markt' && S.view !== 'handeln') return 'off';
  if (phone() && S.view === 'handeln') return 'classic';
  if (peek) return 'classic';
  if (prefs.mode === 'terminal' && phone()) return 'list';
  return prefs.mode;
}

// ---------------------------------------------------------------- gemeinsame Bausteine umhängen
const nodes = () => ({ ticket: $('#ticketCard'), bar: $('#stockCol .chart-bar') ?? $('#tvHost .chart-bar'), wrap: $('#chart')?.closest('.chart-wrap'), book: $('#book') });
function remember() {
  for (const el of Object.values(nodes())) if (el && !homes.has(el)) homes.set(el, { parent: el.parentElement, next: el.nextElementSibling });
}
function home(el) {
  const h = homes.get(el);
  if (!el || !h || el.parentElement === h.parent) return;
  if (h.next && h.next.parentElement === h.parent) h.parent.insertBefore(el, h.next); else h.parent.append(el);
}
function put(el, slot) { if (el && slot && el.parentElement !== slot) slot.append(el); }

function place(m) {
  const n = nodes();
  const v = views[m];
  // Ticket: fest rechts in der Liste (breit), sonst in der Leiste/dem Blatt
  const ticketSlot = m === 'list' && !phone() ? v?.ticketSlot : (m === 'list' || m === 'terminal' || m === 'heat') ? $('#tvDockBody') : null;
  if (ticketSlot) put(n.ticket, ticketSlot); else home(n.ticket);
  if (m === 'terminal') { put(n.bar, v.chartSlot); put(n.wrap, v.chartSlot); put(n.book, v.bookSlot); }
  else { home(n.bar); home(n.wrap); home(n.book); }
  // Zeitraumleiste und Chart liegen im klassischen Kartenkopf vor der Leinwand
  if (m !== 'terminal' && n.bar && n.wrap && n.bar.nextElementSibling !== n.wrap && n.bar.parentElement === n.wrap.parentElement) n.bar.after(n.wrap);
}

// ---------------------------------------------------------------- Seitenleiste/Blatt mit dem Orderticket
function setDock(open, { focus = true } = {}) {
  const d = $('#tvDock');
  if (!d) return;
  const can = cur === 'terminal' || cur === 'heat' || (cur === 'list' && phone());
  dockOpen = !!open && can;
  d.hidden = !dockOpen;
  document.body.classList.toggle('tv-dock-on', dockOpen);
  if (dockOpen && focus) setTimeout(() => { const q = $('#oQty'); if (q && !phone()) q.focus({ preventScroll: true }); else d.querySelector('.tv-dock-x')?.focus({ preventScroll: true }); }, 30);
}

/** Ticket öffnen und Seite wählen (sym: vorher diesen Wert wählen) */
function openTicket(side, sym) {
  if (sym && sym !== S.symbol) selectSymbol(sym);
  if (cur === 'list' && !phone()) { ticketSide(side); $('#ticketCard')?.scrollIntoView({ block: 'nearest', behavior: reduce() ? 'auto' : 'smooth' }); return; }
  setDock(true, { focus: false });
  ticketSide(side);
  if (phone()) $('#tvDock .tv-dock-x')?.focus({ preventScroll: true });
}

/** Details zu einem Wert: die klassische Seite (Chart, Kennzahlen, Reiter, Firmenporträt) – am Handy „Handel“ */
function details(sym) {
  if (sym) selectSymbol(sym);
  if (phone()) { selectSymbol(sym ?? S.symbol, { go: true }); return; }
  peek = true;
  sync();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

// ---------------------------------------------------------------- Kennzahlen (Aktion „mstats“)
async function loadStats(force = false) {
  if (statsBusy || document.hidden) return;
  if (!force && stats && Date.now() - statsAt < 55_000 && statsDay === S.market?.day) return;
  statsBusy = true;
  try {
    const r = await request('mstats', {}, { feedback: false });
    stats = r.mstats; statsAt = Date.now(); statsDay = S.market?.day ?? null;
    views[cur]?.onStats?.();
  } catch { /* ohne Kennzahlen: Spalten zeigen „–“ */ } finally { statsBusy = false; }
}
function statsLoop(on) {
  clearInterval(statsTimer);
  statsTimer = 0;
  if (!on) return;
  loadStats();
  statsTimer = setInterval(() => loadStats(), 60_000);
}

// ---------------------------------------------------------------- Einstellungen
function save(patchObj) {
  prefs = writePrefs(store, uid(), { ...prefs, ...patchObj });
  return prefs;
}
const api = {
  prefs: () => prefs, save, stats: () => stats, openTicket, details, phone, reduce,
  select: (sym) => selectSymbol(sym),
  closeDock: () => setDock(false),
};

// ---------------------------------------------------------------- Umschalter
function barHtml() {
  return `<div class="seg tv-seg" role="radiogroup" aria-label="Ansicht im Handel">${MODES.map((m) => `<button type="button" role="radio" class="tv-m-${m}" data-tvmode="${m}" aria-checked="false" tabindex="-1">${esc(MODE_LABEL[m])}</button>`).join('')}</div>
    <button type="button" class="btn ghost small tv-back" data-act="tvBack" hidden>Zurück zur Ansicht <b></b></button>
    <div class="tv-tools" id="tvTools"></div>
    <button type="button" class="help-q tv-help" data-help="tvAnsichten" aria-label="Hilfe: Ansichten im Handel" title="Hilfe: Ansichten im Handel">?</button>`;
}

function syncBar() {
  const bar = $('#tvBar');
  if (!bar) return;
  const shown = cur === 'classic' && !peek ? 'classic' : peek ? 'classic' : cur;
  for (const b of bar.querySelectorAll('[data-tvmode]')) {
    const on = b.dataset.tvmode === shown;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  const back = bar.querySelector('.tv-back');
  back.hidden = !peek;
  if (peek) back.querySelector('b').textContent = MODE_LABEL[prefs.mode] ?? '';
  const tools = $('#tvTools');
  const html = cur !== 'off' && cur !== 'classic' ? views[cur]?.toolsHtml?.() ?? '' : '';
  if (tools._h !== html) { tools.innerHTML = html; tools._h = html; }
}

function setMode(m) {
  if (!MODES.includes(m)) return;
  peek = false;
  if (m === 'terminal' && phone()) m = 'list';
  save({ mode: m });
  sync();
}

/** Ansicht an den Zustand anpassen (Seitenwechsel, Breite, Wahl, Anmeldung) */
export function tvSync() { sync(); }
function sync() {
  if (!$('#tvHost')) return;
  if (prefsUid !== uid()) { prefsUid = uid(); prefs = readPrefs(store, prefsUid); }
  const m = effective();
  const prev = cur;
  if (m !== prev) views[prev]?.onHide?.();
  cur = m;
  document.body.dataset.tv = m === 'off' ? '' : m;
  remember();
  for (const [k, v] of Object.entries(views)) v.el.hidden = k !== m;
  place(m);
  if (!['terminal', 'heat'].includes(m) && !(m === 'list' && phone())) setDock(false);
  syncBar();
  statsLoop(m === 'list' || m === 'terminal' || m === 'heat');
  if (m !== prev) views[m]?.onShow?.();
}

// ---------------------------------------------------------------- Tastatur
const typing = (t) => !!t?.closest?.('input, textarea, select, [contenteditable="true"]');
function onKey(e) {
  if (cur === 'off' || cur === 'classic' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector('.modal-bg, #prtPage:not([hidden])') && !e.target.closest?.('#tvHost, #tvDock')) return;
  if (e.key === 'Escape' && dockOpen) { e.preventDefault(); setDock(false); return; }
  if (typing(e.target) || e.target.closest?.('#tvDock')) return;
  views[cur]?.onKey?.(e);
}

export function initTradeViews() {
  const main = $('#main');
  const trade = $('#v-trade');
  if (!main || !trade || $('#tvHost')) return;
  trade.insertAdjacentHTML('beforebegin', `<div class="tv-bar" id="tvBar" data-nofeedback>${barHtml()}</div>`);
  trade.insertAdjacentHTML('afterend', `<section class="tv-host" id="tvHost" aria-label="Handel: Ansicht"></section>
    <aside class="tv-dock" id="tvDock" role="dialog" aria-modal="false" aria-label="Orderticket" hidden>
      <div class="tv-dock-h"><b>Orderticket</b><button type="button" class="icon-btn tv-dock-x" data-act="tvDockClose" aria-label="Orderticket schließen" title="Schließen (Esc)">&times;</button></div>
      <div class="tv-dock-b" id="tvDockBody"></div></aside>`);
  const host = $('#tvHost');
  views = { list: createListView(api), terminal: createTermView(api), heat: createHeatView(api) };
  for (const v of Object.values(views)) { v.el.hidden = true; host.append(v.el); }
  remember();

  const bar = $('#tvBar');
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tvmode]');
    if (b) { setMode(b.dataset.tvmode); return; }
    if (e.target.closest('[data-act="tvBack"]')) { peek = false; sync(); return; }
    views[cur]?.onTool?.(e);
  });
  bar.addEventListener('change', (e) => views[cur]?.onTool?.(e));
  // Umschalter wie Optionsfeld: Pfeiltasten wechseln
  bar.querySelector('.tv-seg').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const bs = [...bar.querySelectorAll('[data-tvmode]')].filter((x) => x.offsetParent !== null);
    const i = bs.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const n = e.key === 'Home' ? bs[0] : e.key === 'End' ? bs.at(-1) : bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length];
    n.focus();
    setMode(n.dataset.tvmode);
    bar.querySelector(`[data-tvmode="${n.dataset.tvmode}"]`)?.focus();
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'tvDockClose') setDock(false);
    else if (a.dataset.act === 'tvTrade') { e.preventDefault(); openTicket(a.dataset.side, a.dataset.sym || null); }
  });
  document.addEventListener('keydown', onKey);
  matchMedia('(max-width: 760px)').addEventListener('change', () => sync());
  document.addEventListener('visibilitychange', () => { if (!document.hidden && statsTimer) loadStats(); });

  // Live: nur die gezeigte Ansicht zeichnet; mehrere Ereignisse in einem Bild zusammenfassen
  let raf = 0;
  const due = new Set();
  const later = (k) => { due.add(k); if (!raf) raf = requestAnimationFrame(() => { raf = 0; const v = views[cur]; const ks = [...due]; due.clear(); if (!v) return; for (const x of ks) v[x]?.(); }); };
  sub('market', () => { if (statsTimer && statsDay !== null && S.market?.day !== statsDay) loadStats(true); later('onMarket'); });
  sub('portfolio account pending', () => later('onPortfolio'));
  sub('symbol', () => later('onSymbol'));
  sub('news', () => later('onNews'));
  sub('profile', () => { if (prefsUid !== uid()) sync(); });
  sync();
}
