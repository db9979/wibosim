// Firmen-Steckbrief (Server: src/steckbrief.js, Aktion „factCards“): kompakte Karte je NPC-Firma mit Phase, Strategie,
// Vorstand (Note des letzten Vorstandszeugnisses, Glaubwürdigkeit), Umbau-Stufe, Aktivist, Jahresprognose mit letzter
// Änderung und den nächsten drei Terminen.
//  – Watchlist (Termine › Plan): jede Zeile lässt sich aufklappen (fcRowHtml, Knopf fcToggleHtml)
//  – Kürzel als Verweis (data-act="sym" data-sym="…" – überall in der App): Maus darauf → kleine Einblendung;
//    am Handy lange drücken → kleines Blatt von unten (der kurze Tipp öffnet weiter die Aktie)
//  – Firmenporträt: Karte oben (factsTopHtml)
// Die Karten werden je Handelstag zwischengespeichert (Speicher und localStorage); mehrere Anfragen kurz nacheinander
// gehen gebündelt an den Server. Reine Darstellung.
import { S } from './state.js';
import { request, api, isOpen } from './net.js';
import { esc, num, int, store } from './util.js';
import { logo } from './logos.js';
import { icon } from './icons.js';
import { dayLbl } from './days.js';
import { openModal, coarse } from './ui.js';

const KEY = 'factCache';
const MAX_KEEP = 300;
let mem = null;            // {day, cards: {SYM: card|null}}
const waiting = new Map(); // Kürzel → [resolve]
let timer = null;
const openRows = new Set();   // aufgeklappte Watchlist-Zeilen

const today = () => S.market?.day ?? null;
function cache() {
  const d = today();
  if (!mem) { const s = store.get(KEY, null); mem = s && typeof s === 'object' && s.cards ? s : { day: d, cards: {} }; }
  if (d !== null && mem.day !== d) mem = { day: d, cards: {} };   // neuer Handelstag: alles neu holen
  return mem;
}
function save() {
  const c = cache();
  const keys = Object.keys(c.cards);
  if (keys.length > MAX_KEEP) for (const k of keys.slice(0, keys.length - MAX_KEEP)) delete c.cards[k];
  store.set(KEY, c);
}
/** Karte aus dem Zwischenspeicher: undefined = noch nicht geholt, null = keine Karte (keine NPC-Firma) */
export const cachedFact = (sym) => cache().cards[String(sym ?? '').toUpperCase()];

async function flush() {
  timer = null;
  const syms = [...waiting.keys()];
  const res = new Map(syms.map((s) => [s, waiting.get(s)]));
  waiting.clear();
  let r = null;
  try {
    r = isOpen() ? (await request('factCards', { symbols: syms }, { feedback: false })).facts
      : (await api('/api/action/factCards', { method: 'POST', body: { symbols: syms }, feedback: false })).facts;
  } catch { r = null; }
  const c = cache();
  if (r?.cards) {
    if (Number.isFinite(r.day) && c.day == null) c.day = r.day;
    for (const s of syms) c.cards[s] = r.cards[s] ?? null;
    save();
  }
  for (const [s, fns] of res) for (const fn of fns) fn(r?.cards ? c.cards[s] ?? null : undefined);
}

/** Karten holen (aus dem Zwischenspeicher oder gebündelt vom Server) → {SYM: card|null} */
export function loadFacts(symbols) {
  const list = [...new Set((symbols ?? []).map((x) => String(x ?? '').toUpperCase()).filter(Boolean))];
  const c = cache();
  return Promise.all(list.map((s) => (c.cards[s] !== undefined ? Promise.resolve(c.cards[s]) : new Promise((resolve) => {
    if (!waiting.has(s)) waiting.set(s, []);
    waiting.get(s).push(resolve);
    if (!timer) timer = setTimeout(flush, 40);
  })))).then((v) => Object.fromEntries(list.map((s, i) => [s, v[i] ?? null])));
}

// ---------------------------------------------------------------- Darstellung
const PH_CLS = { jung: 'sb-ph-jung', wachstum: 'sb-ph-wachstum', reif: 'sb-ph-reif', niedergang: 'sb-ph-niedergang', erneuerung: 'sb-ph-erneuerung' };
const GRADE_CLS = (n) => (n <= 2 ? 'up' : n >= 5 ? 'down' : '');
const CRED_CLS = { hoch: 'up', gering: 'down' };
/** Termin: Datum mit Wochentag (Handelstag), sonst Uhrzeit aus dem Zeitpunkt (Hauptversammlung) */
function dateTxt(d) {
  if (Number.isFinite(d.day)) return d.dayIn === 0 ? 'heute' : d.dayIn === 1 ? 'morgen' : dayLbl(d.day, { wd: true, year: false });
  if (Number.isFinite(d.ts)) {
    const t = new Date(d.ts);
    return `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][t.getDay()]} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
  }
  return d.when ?? '';
}
const DATE_IC = { earnings: 'bars', agm: 'ballot', product: 'rocket', invday: 'target', exdiv: 'dividend' };
function datesHtml(list) {
  if (!list?.length) return '<p class="sb-none muted small">Keine Termine in Sicht.</p>';
  return `<ul class="sb-dates">${list.map((d) => `<li><span class="sb-d-w">${esc(dateTxt(d))}</span>${icon(DATE_IC[d.kind] ?? 'calendar', { size: 14 })}<span class="sb-d-t">${esc(d.label)}${d.name ? ` <small class="muted">„${esc(d.name)}“</small>` : ''}</span></li>`).join('')}</ul>`;
}
function umbauHtml(u) {
  const steps = Array.from({ length: u.of }, (_, i) => `<i class="${i < u.stage ? 'on' : ''}${u.done && i === u.of - 1 ? (u.ok ? ' ok' : ' bad') : ''}"></i>`).join('');
  const note = u.done ? (u.ok ? 'zahlt sich aus' : 'enttäuscht') : u.mid ?? (Number.isFinite(u.nextDay) ? `nächste Stufe ${dayLbl(u.nextDay, { year: false })}` : '');
  return `<span class="sb-steps" role="img" aria-label="Stufe ${u.stage} von ${u.of}">${steps}</span> <span>Stufe ${int(u.stage)}/${int(u.of)}: ${esc(u.label)}${note ? ` <small class="muted">(${esc(note)})</small>` : ''}</span>`;
}
const GD_ST = { neu: 'zu Jahresbeginn genannt', bestätigt: 'bestätigt' };
function guideHtml(gd) {
  const ch = gd.change;
  const meta = [gd.year ? `Gewinn je Aktie, Jahr ${int(gd.year)}` : 'Gewinn je Aktie',
    ch ? `<span class="badge-s ${ch.dir === 'up' ? 'up' : 'down'}">${ch.dir === 'up' ? 'angehoben' : 'gesenkt'} ${esc(dayLbl(ch.day, { year: false }))}</span>${Number.isFinite(ch.fromLo) ? ` vorher ${num(ch.fromLo)}–${num(ch.fromHi)} €` : ''}` : gd.status ? esc(GD_ST[gd.status] ?? gd.status) : ''].filter(Boolean).join(' · ');
  return `${num(gd.lo)}–${num(gd.hi)} €<span class="sb-meta">${meta}</span>`;
}

/** Karte (x = Karte aus factCards). opt.head: Kopf mit Logo und Name; opt.cls: zusätzliche Klasse */
export function factCardHtml(x, { head = true, cls = '' } = {}) {
  if (!x) return '';
  const c = x.ceo;
  const tenure = c ? (c.years >= 0.1 ? `seit ${num(c.years, 1)} J.` : 'neu im Amt') : '';
  const ceoMeta = c ? [esc(tenure),
    c.grade ? `<span class="sb-grade ${GRADE_CLS(c.grade.grade)}" title="Vorstandszeugnis Saison ${int(c.grade.season ?? 0)}${c.grade.own ? '' : ` (Vorgänger ${esc(c.grade.ceo ?? '')})`}">Note ${int(c.grade.grade)}${c.grade.own ? '' : '*'}</span>` : '',
    c.cred ? `<span class="${CRED_CLS[c.cred.label] ?? ''}" title="Glaubwürdigkeit ${int(c.cred.score)} von 100">Glaubwürdigkeit ${esc(c.cred.label)}</span>` : ''].filter(Boolean).join(' · ') : '';
  const ceo = c ? `${esc(c.name)}<span class="sb-meta">${ceoMeta}</span>` : '<span class="muted">–</span>';
  const a = x.activist;
  const rows = [
    ['Vorstand', ceo],
    x.umbau ? ['Umbau', umbauHtml(x.umbau)] : null,
    a ? ['Aktivist', `<b>${esc(a.fund)}</b> ${num(a.stakePct, 1)} % · fordert ${esc(a.demand)}`] : null,
    x.guidance ? ['Prognose', guideHtml(x.guidance)] : null,
  ].filter(Boolean);
  return `<div class="sb-card ${cls}" data-fc="${esc(x.symbol)}">
    ${head ? `<div class="sb-top">${logo(x.symbol, { size: 26, name: x.name })}<div class="sb-top-t"><b>${esc(x.name)}</b> <span class="sb-sym">${esc(x.symbol)}</span></div></div>` : ''}
    <div class="sb-chips"><span class="sb-chip ${PH_CLS[x.phase?.key] ?? ''}" title="Lebenszyklus"><small>Phase</small> ${esc(x.phase?.label ?? '–')}</span><span class="sb-chip sb-strat" title="Strategie">${icon('target', { size: 12 })} <small>Strategie</small> ${esc(x.strategy?.label ?? '–')}</span>${x.strategy?.uncertain ? '<span class="sb-chip sb-unc" title="Neuer Vorstand: Unsicherheitsphase">unsicher</span>' : ''}${a ? `<span class="sb-chip sb-act">${icon('megaphone', { size: 12 })} Aktivist</span>` : ''}</div>
    <dl class="sb-kv">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <div class="sb-next"><span class="sb-next-h">Nächste Termine</span>${datesHtml(x.dates)}</div>
  </div>`;
}

/** Karte oben im Firmenporträt */
export function factsTopHtml(x) {
  if (!x) return '';
  return `<section class="prt-sec prt-facts" id="prt-facts" aria-labelledby="prt-facts-h"><h2 id="prt-facts-h">Steckbrief</h2>${factCardHtml(x, { head: false, cls: 'sb-wide' })}</section>`;
}

// ---------------------------------------------------------------- Watchlist: aufklappbare Zeilen
/** Knopf in der Watchlist-Zeile */
export const fcToggleHtml = (sym) => `<button type="button" class="sb-tog icon-btn" data-act="fcToggle" data-sym="${esc(sym)}" aria-expanded="${openRows.has(sym)}" aria-label="Steckbrief ${esc(sym)} ${openRows.has(sym) ? 'zuklappen' : 'aufklappen'}" title="Steckbrief">${icon('info', { size: 16 })}</button>`;
const slot = (sym, inner, cols) => `<tr class="sb-row" data-sb-row="${esc(sym)}"><td colspan="${cols}"><div class="sb-slot" data-sb-slot="${esc(sym)}">${inner}</div></td></tr>`;
const slotInner = (x, sym) => (x === undefined ? '<p class="muted small">Steckbrief wird geladen …</p>' : x ? factCardHtml(x, { head: false }) : `<p class="muted small">Für ${esc(sym)} gibt es keinen Steckbrief (nur börsennotierte Firmen mit Vorstand).</p>`);
/** Zeile unter einer Watchlist-Zeile (nur wenn aufgeklappt) */
export function fcRowHtml(sym, cols) {
  if (!openRows.has(sym)) return '';
  const x = cachedFact(sym);
  if (x === undefined) loadFacts([sym]).then((v) => paintSlot(sym, v[sym]));
  return slot(sym, slotInner(x, sym), cols);
}
function paintSlot(sym, x) { for (const el of document.querySelectorAll(`[data-sb-slot="${CSS.escape(sym)}"]`)) el.innerHTML = slotInner(x, sym); }
/** Watchlist: Karten im Voraus holen (ein Aufruf für alle) */
export const prefetchFacts = (syms) => { if (syms?.length) loadFacts(syms).catch(() => {}); };

function toggleRow(btn) {
  const sym = btn.dataset.sym;
  const tr = btn.closest('tr');
  if (!sym || !tr) return;
  const open = !openRows.has(sym);
  if (open) openRows.add(sym); else openRows.delete(sym);
  btn.setAttribute('aria-expanded', String(open));
  btn.setAttribute('aria-label', `Steckbrief ${sym} ${open ? 'zuklappen' : 'aufklappen'}`);
  const next = tr.nextElementSibling;
  if (next?.dataset.sbRow === sym) next.remove();
  if (open) {
    tr.insertAdjacentHTML('afterend', slot(sym, slotInner(cachedFact(sym), sym), tr.children.length));
    if (cachedFact(sym) === undefined) loadFacts([sym]).then((v) => paintSlot(sym, v[sym]));
  }
}

// ---------------------------------------------------------------- Einblendung an Kürzeln
let pop = null, popSym = null, showT = null, hideT = null, pressT = null, pressed = null, swallow = 0;
const HOVER_MS = 550, PRESS_MS = 480;
function hidePop() { clearTimeout(showT); clearTimeout(hideT); if (pop) pop.hidden = true; popSym = null; }
function place(el, anchor) {
  const r = anchor.getBoundingClientRect();
  const w = Math.min(380, window.innerWidth - 16);
  el.style.width = `${w}px`;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left));
  el.style.left = `${left + window.scrollX}px`;
  const h = el.offsetHeight || 220;
  const below = r.bottom + 8 + h < window.innerHeight || r.top < h + 16;
  el.style.top = `${(below ? r.bottom + 6 : r.top - h - 6) + window.scrollY}px`;
}
async function showPop(anchor, sym) {
  const v = await loadFacts([sym]);
  const x = v[sym];
  if (!x || !anchor.isConnected || !anchor.matches(':hover')) return;
  if (!pop) {
    pop = document.createElement('div');
    pop.className = 'sb-pop';
    pop.setAttribute('role', 'tooltip');
    pop.id = 'fcPop';
    pop.addEventListener('mouseenter', () => clearTimeout(hideT));
    pop.addEventListener('mouseleave', () => { hideT = setTimeout(hidePop, 200); });
    document.body.append(pop);
  }
  pop.innerHTML = factCardHtml(x);
  pop.hidden = false;
  popSym = sym;
  place(pop, anchor);
}
/** Blatt von unten (Handy): dieselbe Karte, dazu „Zur Aktie“ und „Firmenporträt“ */
export async function openFactSheet(sym) {
  const v = await loadFacts([sym]);
  const x = v[sym];
  if (!x) return false;
  const m = openModal(`${factCardHtml(x)}<div class="sb-sheet-act"><button type="button" class="btn small" data-act="sym" data-sym="${esc(sym)}">Zur Aktie</button> <button type="button" class="btn ghost small" data-prt="${esc(sym)}">Firmenporträt</button></div>`, { cls: 'sb-sheet', label: `Steckbrief ${x.name}` });
  m.el.addEventListener('click', (e) => { if (e.target.closest('[data-act="sym"], [data-prt]')) m.close(); });
  return true;
}
const symLink = (t) => t?.closest?.('[data-act="sym"][data-sym], .sym-tag[data-sym]');
const enabled = () => S.cfg?.factCards !== false;

let inited = false;
export function initFacts() {
  if (inited) return;
  inited = true;
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('[data-act="fcToggle"]');
    if (t) { e.preventDefault(); e.stopPropagation(); toggleRow(t); return; }
    // nach langem Druck: der folgende Klick öffnet nicht noch die Aktie
    if (swallow && Date.now() - swallow < 900 && symLink(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); swallow = 0; }
  }, true);
  // Maus: kurz verweilen → Einblendung
  document.addEventListener('mouseover', (e) => {
    if (coarse() || !enabled()) return;
    const a = symLink(e.target);
    if (!a || a.closest('.sb-pop, .sb-sheet')) return;
    clearTimeout(hideT);
    const sym = String(a.dataset.sym).toUpperCase();
    if (popSym === sym && pop && !pop.hidden) return;
    clearTimeout(showT);
    showT = setTimeout(() => showPop(a, sym), HOVER_MS);
  });
  document.addEventListener('mouseout', (e) => {
    const a = symLink(e.target);
    if (!a || (e.relatedTarget && a.contains(e.relatedTarget))) return;
    clearTimeout(showT);
    hideT = setTimeout(hidePop, 250);
  });
  // Touch: lange drücken → Blatt von unten
  document.addEventListener('touchstart', (e) => {
    if (!enabled() || e.touches.length !== 1) return;
    const a = symLink(e.target);
    if (!a) return;
    pressed = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    clearTimeout(pressT);
    pressT = setTimeout(async () => {
      pressT = null;
      swallow = Date.now();
      if (!(await openFactSheet(String(a.dataset.sym).toUpperCase()))) swallow = 0;
    }, PRESS_MS);
  }, { passive: true });
  const cancel = () => { clearTimeout(pressT); pressT = null; };
  document.addEventListener('touchmove', (e) => { if (pressT && pressed && Math.hypot(e.touches[0].clientX - pressed.x, e.touches[0].clientY - pressed.y) > 10) cancel(); }, { passive: true });
  document.addEventListener('touchend', cancel, { passive: true });
  document.addEventListener('touchcancel', cancel, { passive: true });
  document.addEventListener('contextmenu', (e) => { if (symLink(e.target) && coarse()) e.preventDefault(); });
  window.addEventListener('scroll', () => { if (pop && !pop.hidden) hidePop(); }, { passive: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop && !pop.hidden) hidePop(); });
}
