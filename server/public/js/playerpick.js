// Spielerauswahl: gemeinsamer Baustein für alle Felder, in die ein Spielername gehört (Clan-Einladung,
// Battle-Herausforderung, neue Nachricht, Freunde, Spieler finden). Beim Fokussieren erscheinen Vorschläge passend
// zum Zweck, beim Tippen (entprellt) Suchtreffer vom Server (GET /api/players/search).
//
// Einsatz: <input … ${ppAttrs('clan')}> – mehr braucht ein Formular nicht. Der Baustein hängt sich per Ereignis-
// Delegation an das Dokument; Neuzeichnen (patch) der Formulare stört ihn nicht. Barrierefrei nach dem Muster
// „Combobox mit Listbox“: role=combobox, aria-expanded, aria-controls, aria-activedescendant; Pfeiltasten, Enter, Esc.
// Wahl eines Eintrags: Name ins Feld, Ereignis „pp-pick“ (detail: {name, purpose, player}) am Feld.
import { api } from './net.js';
import { loggedIn } from './state.js';
import { esc, int, debounce, kiBadge } from './util.js';
import { avatar } from './avatar.js';

const LIST_ID = 'ppList';
const MIN_Q = 2;
const TTL = { search: 30_000, suggest: 60_000 };
const cache = new Map();   // `${purpose}|${q}` → {ts, data}

/** Attribute für ein Namensfeld: Zweck clan | battle | dm | friend | profile */
export const ppAttrs = (purpose) => `data-pp="${esc(purpose)}" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false" aria-controls="${LIST_ID}" autocomplete="off" autocapitalize="off" spellcheck="false"`;

/** Suche bzw. Vorschläge holen (kurz zwischengespeichert, damit Fokuswechsel keine neuen Anfragen auslösen) */
export async function fetchPlayers(purpose, q = '', { fresh = false } = {}) {
  const key = `${purpose}|${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.ts < (q ? TTL.search : TTL.suggest)) return hit.data;
  const data = await api(`/api/players/search?for=${encodeURIComponent(purpose)}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  cache.set(key, { ts: Date.now(), data });
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return data;
}
/** Zwischenspeicher eines Zwecks verwerfen (z. B. nach einer Einladung) */
export function forgetPlayers(purpose) { for (const k of [...cache.keys()]) if (k.startsWith(`${purpose}|`)) cache.delete(k); }

const SEEN = { online: 'online', heute: 'heute aktiv', 'diese Woche': 'diese Woche aktiv', 'diesen Monat': 'diesen Monat aktiv', 'länger her': 'länger nicht aktiv' };
/** Name mit hervorgehobenem Suchbegriff */
function markName(name, q) {
  const i = q ? name.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return esc(name);
  return `${esc(name.slice(0, i))}<mark>${esc(name.slice(i, i + q.length))}</mark>${esc(name.slice(i + q.length))}`;
}

/** Inhalt einer Spielerzeile (Avatar, Name, Level/Liga, online, Clan-Kürzel, Grund) – auch für Vorschlagskarten */
export function ppRowHtml(p, { q = '', size = 36, chip = true } = {}) {
  const sub = [`Level ${int(p.level)}`, p.rival ? 'Rivale' : esc(p.tier)];
  const why = p.note ?? p.reason;
  if (p.seen && !(p.seen === 'online' && why === 'online')) sub.push(esc(SEEN[p.seen] ?? p.seen));   // „online“ nicht doppelt
  if (!chip) {   // kompakt (Vorschlagskarten): Grund vorn in der zweiten Zeile, „zuletzt aktiv“ entfällt (Punkt am Avatar)
    if (p.seen && sub.length > 2) sub.pop();
    if (why) sub.unshift(`<span class="pp-r">${esc(why)}</span>`);
    return `<span class="pp-av">${avatar(p.name, { size })}${p.online ? '<span class="pp-dot" aria-hidden="true"></span>' : ''}</span>
    <span class="pp-main"><span class="pp-name">${esc(p.name)}${p.clan ? ` <span class="pp-tag">[${esc(p.clan)}]</span>` : ''}</span><span class="pp-sub">${sub.join(' · ')}</span></span>`;
  }
  return `<span class="pp-av">${avatar(p.name, { size })}${p.online ? '<span class="pp-dot" aria-hidden="true"></span>' : ''}</span>
    <span class="pp-main"><span class="pp-name">${markName(p.name, q)}${p.rival ? ` ${kiBadge}` : ''}${p.clan ? ` <span class="pp-tag">[${esc(p.clan)}]</span>` : ''}</span>
    <span class="pp-sub">${sub.join(' · ')}</span></span>
    ${why ? `<span class="pp-why${p.note ? ' warn' : ''}">${esc(why)}</span>` : ''}`;
}

// ---------------------------------------------------------------- Fehler am Feld
/** Fehlermeldung direkt unter dem Feld (aria-invalid, aria-describedby); verschwindet beim nächsten Tippen */
export function fieldError(input, msg) {
  if (!input) return false;
  const id = `${input.id || 'pp'}-err`;
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('p');
    el.id = id;
    el.className = 'field-err';
    el.setAttribute('role', 'alert');
    el.dataset.inj = '1';   // morph() lässt eingesetzte Knoten stehen
    const form = input.closest('.inline-form');
    if (form) form.appendChild(el);   // in der Zeile umbrechen, Raster drumherum bleibt
    else (input.closest('.field') ?? input).insertAdjacentElement('afterend', el);
  }
  el.textContent = msg;
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', id);
  return true;
}
export function clearFieldError(input) {
  if (!input?.hasAttribute('aria-invalid')) return;
  document.getElementById(`${input.id || 'pp'}-err`)?.remove();
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-describedby');
}

// ---------------------------------------------------------------- Aufklappliste
const st = { id: null, input: null, purpose: '', items: [], active: -1, q: '', seq: 0, open: false, mode: '' };
let pop = null;

function ensurePop() {
  if (pop) return pop;
  pop = document.createElement('div');
  pop.className = 'pp-pop';
  pop.hidden = true;
  pop.innerHTML = `<div class="pp-head" id="ppHead"></div><ul class="pp-list" id="${LIST_ID}" role="listbox" aria-labelledby="ppHead"></ul><span class="sr" aria-live="polite" id="ppLive"></span>`;
  // Klick in die Liste: Fokus bleibt im Feld (Tastatur am Handy bleibt offen)
  pop.addEventListener('pointerdown', (e) => e.preventDefault());
  pop.addEventListener('click', (e) => {
    const li = e.target.closest('[data-i]');
    if (li) pick(Number(li.dataset.i));
  });
  document.body.appendChild(pop);
  return pop;
}

/** Das aktuelle Feld – nach dem Neuzeichnen eines Formulars per id wiederfinden */
function cur() {
  if (st.input?.isConnected) return st.input;
  const el = st.id ? document.getElementById(st.id) : null;
  if (el?.matches('[data-pp]')) { st.input = el; return el; }
  return null;
}

function place() {
  const inp = cur();
  if (!inp || !st.open) return;
  const r = inp.getBoundingClientRect();
  if (!r.width) { close(); return; }
  const vh = window.visualViewport?.height ?? window.innerHeight, vw = document.documentElement.clientWidth;
  const below = vh - r.bottom - 8, above = r.top - 8;
  const up = below < 220 && above > below;
  const w = Math.min(vw - 16, Math.max(r.width, 360));
  pop.style.width = `${w}px`;
  pop.style.left = `${Math.max(8, Math.min(r.left, vw - w - 8))}px`;
  pop.style.maxHeight = `${Math.max(140, Math.min(380, up ? above : below))}px`;
  if (up) { pop.style.top = ''; pop.style.bottom = `${window.innerHeight - r.top + 4}px`; } else { pop.style.bottom = ''; pop.style.top = `${r.bottom + 4}px`; }
  pop.classList.toggle('up', up);
}

function setExpanded(v) {
  const inp = cur();
  if (!inp) return;
  inp.setAttribute('aria-expanded', v ? 'true' : 'false');
  if (!v || st.active < 0) inp.removeAttribute('aria-activedescendant');
}

function render(head) {
  ensurePop();
  const list = pop.querySelector('.pp-list');
  pop.querySelector('.pp-head').textContent = head;
  list.innerHTML = st.items.map((p, i) => `<li role="option" id="ppO${i}" class="pp-opt${p.ok ? '' : ' off'}" data-i="${i}" aria-selected="false"${p.ok ? '' : ' aria-disabled="true"'}>${ppRowHtml(p, { q: st.mode === 'search' ? st.q : '' })}</li>`).join('');
  st.active = -1;
  pop.hidden = false;
  st.open = true;
  setExpanded(true);
  place();
}

function close() {
  if (!pop || !st.open) return;
  st.open = false;
  pop.hidden = true;
  st.active = -1;
  setExpanded(false);
}

function move(d) {
  if (!st.items.length) return;
  let i = st.active;
  for (let k = 0; k < st.items.length; k++) {   // nicht wählbare überspringen
    i = (i + d + st.items.length) % st.items.length;
    if (st.items[i].ok) break;
  }
  setActive(i);
}
function setActive(i) {
  st.active = i;
  const inp = cur();
  for (const li of pop.querySelectorAll('.pp-opt')) {
    const on = Number(li.dataset.i) === i;
    li.setAttribute('aria-selected', on ? 'true' : 'false');
    li.classList.toggle('act', on);
    if (on) li.scrollIntoView({ block: 'nearest' });
  }
  if (inp) { if (i >= 0) inp.setAttribute('aria-activedescendant', `ppO${i}`); else inp.removeAttribute('aria-activedescendant'); }
}

function pick(i) {
  const p = st.items[i], inp = cur();
  if (!p || !inp) return;
  if (!p.ok) { pop.querySelector('#ppLive').textContent = `${p.name}: ${p.note}`; return; }
  inp.value = p.name;
  clearFieldError(inp);
  close();
  inp.dispatchEvent(new CustomEvent('pp-pick', { bubbles: true, detail: { name: p.name, purpose: st.purpose, player: p } }));
}

async function load(inp, { now = false } = {}) {
  if (!loggedIn()) return;
  const q = inp.value.trim();
  const seq = ++st.seq;
  st.input = inp; st.id = inp.id || null; st.purpose = inp.dataset.pp; st.q = q;
  if (q.length > 0 && q.length < MIN_Q) {
    // ein Zeichen: vorhandene Vorschläge vor Ort filtern, Suche erst ab zwei Zeichen
    const sug = cache.get(`${st.purpose}|`)?.data?.players ?? [];
    st.items = sug.filter((p) => p.name.toLowerCase().startsWith(q.toLowerCase()));
    st.mode = 'search';
    render(`Ab ${MIN_Q} Zeichen wird gesucht`);
    return;
  }
  if (!now && !cache.has(`${st.purpose}|${q.toLowerCase()}`)) { st.items = st.open ? st.items : []; if (!st.open) render('Lade …'); }
  try {
    const d = await fetchPlayers(st.purpose, q);
    if (seq !== st.seq || cur() !== inp || document.activeElement !== inp) return;
    st.items = d.players ?? [];
    st.mode = d.mode;
    const head = d.mode === 'suggest' ? (st.items.length ? 'Vorschläge' : 'Keine Vorschläge – tippe einen Namen') : st.items.length ? `Treffer für „${q}“` : `Kein Spieler mit „${q}“ gefunden`;
    render(head);
    pop.querySelector('#ppLive').textContent = st.items.length ? `${st.items.length} ${d.mode === 'suggest' ? 'Vorschläge' : 'Treffer'}, mit Pfeiltasten auswählen` : head;
  } catch (e) {
    if (seq !== st.seq) return;
    st.items = [];
    render(e.message);
  }
}
const loadSoon = debounce((inp) => { if (document.activeElement === inp) load(inp, { now: true }); }, 220);

let ready = false;
export function initPlayerPick() {
  if (ready) return;
  ready = true;
  document.addEventListener('focusin', (e) => {
    const inp = e.target.closest?.('input[data-pp]');
    if (!inp) return;
    if (inp === st.input && st.open) return;
    load(inp);
  });
  document.addEventListener('focusout', (e) => {
    if (!e.target.matches?.('input[data-pp]')) return;
    setTimeout(() => { const inp = cur(); if (!inp || document.activeElement !== inp) close(); }, 120);
  });
  document.addEventListener('input', (e) => {
    const inp = e.target;
    if (!inp.matches?.('input[data-pp]')) return;
    clearFieldError(inp);
    loadSoon(inp);
  });
  // Tasten im Erfassungsschritt: Esc schließt erst die Liste, nicht gleich den umgebenden Dialog
  document.addEventListener('keydown', (e) => {
    const inp = e.target;
    if (!inp.matches?.('input[data-pp]')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!st.open) { load(inp); return; }
      move(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter') {
      if (st.open && st.active >= 0) { e.preventDefault(); pick(st.active); } else close();
    } else if (e.key === 'Escape') {
      if (st.open) { e.preventDefault(); e.stopPropagation(); close(); }
    } else if (e.key === 'Tab') close();
  }, true);
  const replace = () => { if (st.open) { if (!cur()) close(); else place(); } };
  window.addEventListener('resize', replace);
  window.addEventListener('scroll', replace, true);
  window.visualViewport?.addEventListener('resize', replace);
}
